import { planTimeline, segmentActive } from './timeline.mjs';
import { gameParameters, sceneFromGameEvent } from './game-event.mjs';
import { clockElapsed, wallDuration } from './clocks.mjs';

const withoutSourceLine = ({ line, ...item }) => item;

export function serializeRuntime(effect, { variant = 'base', inputs = {}, scene = {}, spriteClips, spriteFiles, audioFiles } = {}) {
  return {
    version: 2, name: effect.name, timeline: effect.timeline, inputs: effect.inputs,
    cues: effect.cues.map(withoutSourceLine), keyframes: (effect.keyframes ?? []).map(withoutSourceLine),
    impacts: (effect.impacts ?? []).map(withoutSourceLine), variants: (effect.variants ?? []).map(withoutSourceLine),
    selection: { variant, inputs, scene },
    ...(effect.markers?.length && { markers: effect.markers.map(withoutSourceLine) }),
    ...(effect.motions?.length && { motions: effect.motions.map(withoutSourceLine), poses: effect.poses.map(withoutSourceLine) }),
    ...(effect.joints?.length && { joints: effect.joints.map(withoutSourceLine) }),
    ...(effect.zones?.length && { zones: effect.zones.map(withoutSourceLine) }),
    ...(effect.clocks?.length && { clocks: effect.clocks.map(withoutSourceLine) }),
    ...(effect.buses?.length && { buses: effect.buses.map(withoutSourceLine) }),
    ...(effect.cameraKeys?.length && { cameraKeys: effect.cameraKeys.map(withoutSourceLine) }),
    ...(effect.segments?.length && { segments: effect.segments.map(withoutSourceLine) }),
    ...(effect.machine && { machine: effect.machine, states: effect.states.map(withoutSourceLine), transitions: effect.transitions.map(withoutSourceLine) }),
    ...(spriteClips && Object.keys(spriteClips).length > 0 && { spriteClips }),
    ...(spriteFiles && Object.keys(spriteFiles).length > 0 && { spriteFiles }),
    ...(audioFiles && Object.keys(audioFiles).length > 0 && { audioFiles }),
  };
}

export function runtimeMarkers(plan, clips = {}) {
  const clock = plan.clocks?.visual;
  const spriteMarkers = plan.events.flatMap((event) => (clips[event.sprite]?.markers ?? []).flatMap(({ name, time }) => {
    if (time >= event.activeFor) return [];
    const limit = Math.min(event.visualDuration ?? Infinity, plan.duration - event.time);
    if (clockElapsed(clock, event.time, event.time + limit) <= time) return [];
    const scheduled = clock ? wallDuration(clock, event.time, time, limit) : time;
    if (!segmentActive(event, scheduled)) return [];
    return [{ name, cue: event.name, event: event.id, timeMs: Math.round((event.time + scheduled) * 1e6) / 1e6 }];
  }));
  return [...(plan.markers ?? []), ...spriteMarkers].sort((a, b) => a.timeMs - b.timeMs);
}

export function planRuntime(payload, { scene, event, inputs = {}, variant = payload.selection?.variant ?? 'base' } = {}) {
  if (![1, 2].includes(payload.version) || !payload.timeline || !Array.isArray(payload.cues)) {
    throw new TypeError('Unsupported GSpec runtime payload.');
  }
  if (variant !== 'base' && !payload.variants?.some(({ name }) => name === variant)) {
    throw new RangeError(`Unknown GSpec variant: ${variant}`);
  }
  const values = { ...payload.selection?.inputs, ...inputs };
  const context = sceneFromGameEvent(event, scene ?? payload.selection?.scene);
  for (const name of gameParameters) {
    if (Number.isFinite(event?.[name] ?? scene?.[name]) && !Object.hasOwn(inputs, name)) delete values[name];
  }
  return planTimeline({ ...payload, inputs: payload.inputs ?? {} }, context, values, { variant, spriteClips: payload.spriteClips });
}
