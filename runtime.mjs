import { planTimeline } from './timeline.mjs';
import { sceneFromGameEvent } from './game-event.mjs';

const withoutSourceLine = ({ line, ...item }) => item;

export function serializeRuntime(effect, { variant = 'base', inputs = {}, scene = {}, spriteClips } = {}) {
  return {
    version: 2, name: effect.name, timeline: effect.timeline, inputs: effect.inputs,
    cues: effect.cues.map(withoutSourceLine), keyframes: (effect.keyframes ?? []).map(withoutSourceLine),
    impacts: (effect.impacts ?? []).map(withoutSourceLine), variants: (effect.variants ?? []).map(withoutSourceLine),
    selection: { variant, inputs, scene },
    ...(spriteClips && Object.keys(spriteClips).length > 0 && { spriteClips }),
  };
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
  if (Number.isFinite(event?.strength ?? scene?.strength) && !Object.hasOwn(inputs, 'strength')) delete values.strength;
  return planTimeline({ ...payload, inputs: payload.inputs ?? {} }, context, values, { variant, spriteClips: payload.spriteClips });
}
