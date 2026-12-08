import { sweepRectangle } from './geometry.mjs';
import { curveAt } from './parameters.mjs';
import { stormRange } from './sound-effort.mjs';
import { hostAnchorAt } from './anchor-track.mjs';

export const soundRooms = ['dry', 'room', 'cave', 'outdoor'];

const reflections = {
  room: [[0.024, 0.44], [0.041, 0.31], [0.073, 0.19], [0.121, 0.09]],
  cave: [[0.057, 0.41], [0.104, 0.34], [0.171, 0.23], [0.245, 0.13], [0.337, 0.08]],
  outdoor: [[0.068, 0.19], [0.131, 0.09]],
};

const clampUnit = (value) => Math.max(0, Math.min(1, value));
const lookupCurve = (curve, input, fallback) => curve ? clampUnit(curveAt(curve, input)) : fallback;
const blockedCutoff = (cue, amount) => 20000 * ((cue.occlusionCutoff ?? 950) / 20000) ** Math.min(1, amount / Math.max(0.01, cue.occlusion / 100));

function atTrack(keys, at) {
  let index = keys.findIndex((point) => point.at >= at);
  if (index === -1) index = keys.length - 1;
  const right = keys[index], left = keys[Math.max(0, index - 1)];
  return [left, right, right.at === left.at ? 0 : clampUnit((at - left.at) / (right.at - left.at))];
}

function interpolate(left, right, blend, fields) {
  return Object.fromEntries(fields.map((field) => [field, left[field] + (right[field] - left[field]) * blend]));
}

function obstacleAt(obstacle, time) {
  if (!obstacle.track?.length) return obstacle;
  const [from, to, mix] = atTrack(obstacle.track, time);
  const defaults = { openness: 0, transmission: 0, ...obstacle };
  return interpolate({ ...defaults, ...from }, { ...defaults, ...to }, mix, ['x', 'y', 'width', 'height', 'openness', 'transmission']);
}

export function soundPlacement(cue, scene, listener, source, time = 0) {
  const dx = source.x - listener.x, dy = source.y - listener.y;
  const distance = Math.hypot(dx, dy);
  const [near, far] = cue.audioDistance ?? [0, 1];
  const mix = cue.audioDistance ? clampUnit((distance - near) / (far - near)) : 0;
  const distantGain = (cue.farGain ?? 100) / 100;
  const gain = lookupCurve(cue.distanceGainCurve, mix, 1 - mix * (1 - distantGain));
  const width = lookupCurve(cue.distanceWidthCurve, mix, 1 - mix * (1 - (cue.farWidth ?? 100) / 100));
  const cutoff = cue.cutoff ?? 1800;
  const distanceCutoff = cue.farCutoff == null ? undefined : cutoff + (cue.farCutoff - cutoff) * lookupCurve(cue.distanceCutoffCurve, mix, mix);
  let obstruction = 0;
  if (cue.occlusion) {
    const blocking = (scene.audioObstacles ?? []).map((obstacle) => obstacleAt(obstacle, time))
      .filter((obstacle) => sweepRectangle(listener, source, obstacle));
    const passed = blocking.reduce((level, { openness = 0, transmission = 0 }) => level * (openness + (1 - openness) * transmission), 1);
    obstruction = (1 - passed) * cue.occlusion / 100;
  }
  const room = cue.audioSpace === 'scene' ? scene.audioSpace ?? 'dry' : cue.audioSpace;
  const scenePan = distance ? dx / distance * (cue.spatialPan ?? 0) * width : 0;
  const pan = Math.max(-100, Math.min(100, (cue.pan ?? 0) + scenePan));
  return {
    mix, distance, gain: gain * (1 - obstruction * 0.78), width, pan, obstruction,
    ...(distanceCutoff !== undefined && { cutoff: distanceCutoff }),
    ...(obstruction && { occludedCutoff: blockedCutoff(cue, obstruction) }),
    ...(reflections[room] && cue.reverbSend > 0 && { room, send: cue.reverbSend / 100,
      ...(cue.roomEarly != null && { early: cue.roomEarly }), ...(cue.roomLate != null && { late: cue.roomLate }) }),
  };
}

export function soundPath(cue, scene, listener, pointAt, start, duration) {
  const step = Math.max(20, duration / 128);
  const settling = 1 - Math.exp(-step / 55);
  let obstruction;
  return Array.from({ length: Math.ceil(duration / step) + 1 }, (_, i) => {
    const age = Math.min(duration, i * step);
    const time = start + age;
    const entry = soundPlacement(cue, scene, hostAnchorAt(scene, 'listener', time) ?? listener, pointAt(time), time);
    obstruction = obstruction === undefined ? entry.obstruction : obstruction + (entry.obstruction - obstruction) * settling;
    const gain = entry.gain * (1 - obstruction * .78) / (1 - entry.obstruction * .78);
    const cutoff = Math.min(entry.cutoff ?? 20000, obstruction ? blockedCutoff(cue, obstruction) : 20000);
    return { at: age, gain, width: entry.width, pan: entry.pan, cutoff };
  });
}

export function roomReflections(placement, rate, event) {
  const taps = reflections[placement?.room];
  const room = taps?.map(([seconds, amount], index) => [Math.max(1, Math.round(seconds * rate)), amount * placement.send * (placement.early ?? 100) / 100,
    index % 2 === 0 ? 0.81 : 1.19]).filter(([, level]) => level) ?? [];
  if (taps && placement.late > 0) {
    const late = placement.late / 100 * placement.send;
    const end = placement.room === 'cave' ? 1.38 : placement.room === 'room' ? 0.69 : 0.47;
    for (let i = 0; i < 8; i++) {
      const time = taps.at(-1)[0] + end * ((i + 1) / 8) ** 1.28;
      room.push([Math.round(time * rate), late * 0.15 * Math.exp(-i * .32), i % 2 ? 0.63 : 1.38, 1350 - i * 95]);
    }
  }
  if (event?.audio === 'storm' && event.stormReflections > 0) {
    const range = stormRange(event);
    const spread = 1 + 1.6 * range;
    const gain = event.stormReflections / 100;
    for (const [seconds, level, pan] of [[0.075, 0.23, 0.67], [0.152, 0.20, 1.24], [0.267, 0.12, 0.87], [0.385, 0.08, 1.34]]) {
      room.push([Math.max(1, Math.round(rate * seconds * spread)), gain * level * (0.6 + 0.4 * range), pan, 1200 - 690 * range, true]);
    }
  }
  return room.length ? room.sort(([a], [b]) => a - b) : undefined;
}
