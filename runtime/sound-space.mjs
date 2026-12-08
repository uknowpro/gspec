import { sweepRectangle } from './geometry.mjs';
import { curveAt } from './parameters.mjs';
import { stormRange } from './sound-effort.mjs';

export const soundRooms = ['dry', 'room', 'cave', 'outdoor'];

const reflections = {
  room: [[0.024, 0.44], [0.041, 0.31], [0.073, 0.19], [0.121, 0.09]],
  cave: [[0.057, 0.41], [0.104, 0.34], [0.171, 0.23], [0.245, 0.13], [0.337, 0.08]],
  outdoor: [[0.068, 0.19], [0.131, 0.09]],
};

const clampUnit = (value) => Math.max(0, Math.min(1, value));
const lookupCurve = (curve, input, fallback) => curve ? clampUnit(curveAt(curve, input)) : fallback;

export function soundPlacement(cue, scene, listener, source) {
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
    const blocking = (scene.audioObstacles ?? []).filter((obstacle) => sweepRectangle(listener, source, obstacle));
    const passed = blocking.reduce((level, { openness = 0, transmission = 0 }) => level * (openness + (1 - openness) * transmission), 1);
    obstruction = (1 - passed) * cue.occlusion / 100;
  }
  const room = cue.audioSpace === 'scene' ? scene.audioSpace ?? 'dry' : cue.audioSpace;
  const scenePan = distance ? dx / distance * (cue.spatialPan ?? 0) * width : 0;
  const pan = Math.max(-100, Math.min(100, (cue.pan ?? 0) + scenePan));
  return {
    mix, distance, gain: gain * (1 - obstruction * 0.78), width, pan, obstruction,
    ...(distanceCutoff !== undefined && { cutoff: distanceCutoff }),
    ...(obstruction && { occludedCutoff: 20000 * ((cue.occlusionCutoff ?? 950) / 20000) ** Math.min(1, obstruction / Math.max(0.01, cue.occlusion / 100)) }),
    ...(reflections[room] && cue.reverbSend > 0 && { room, send: cue.reverbSend / 100 }),
  };
}

export function roomReflections(placement, rate, event) {
  const taps = reflections[placement?.room];
  const room = taps?.map(([seconds, amount], index) => [Math.max(1, Math.round(seconds * rate)), amount * placement.send,
    index % 2 === 0 ? 0.81 : 1.19]) ?? [];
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
