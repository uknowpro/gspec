import { planTimeline } from './timeline.mjs';
import { gameParameters, sceneFromGameEvent } from './game-event.mjs';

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
    ...(spriteClips && Object.keys(spriteClips).length > 0 && { spriteClips }),
    ...(spriteFiles && Object.keys(spriteFiles).length > 0 && { spriteFiles }),
    ...(audioFiles && Object.keys(audioFiles).length > 0 && { audioFiles }),
  };
}

export function runtimeMarkers(plan, clips = {}) {
  const spriteMarkers = plan.events.flatMap((event) => (clips[event.sprite]?.markers ?? [])
    .filter(({ time }) => time < event.activeFor && event.time + time < plan.duration)
    .map(({ name, time }) => ({ name, cue: event.name, event: event.id, timeMs: event.time + time })));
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
