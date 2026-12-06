import { curveAt } from './parameters.mjs';

function grainOffset(seed, index, length) {
  let hash = seed ^ Math.imul(index + 0x6d2b79f5, 0x85ebca6b);
  hash = Math.imul(hash ^ hash >>> 16, 0x7feb352d);
  hash = Math.imul(hash ^ hash >>> 15, 0x846ca68b);
  return ((hash ^ hash >>> 16) >>> 0) / 4294967296 * length;
}

export function grainTexture(event, source, rate) {
  const { samples } = source ?? {};
  const amount = (event.textureGain ?? 22) / 100;
  const stage = event.textureStage ?? 'tail';
  if (!samples?.length || !amount || event.soundStage && event.soundStage !== 'full' && event.soundStage !== stage) return undefined;
  const grain = Math.max(2, Math.round((event.textureGrain ?? 34) * rate / 1000));
  const hop = Math.round(grain / 2);
  const speed = (source.rate / rate) * 2 ** ((event.textureTune ?? 0) / 12);
  const maximumStart = Math.max(1, samples.length - Math.ceil(grain * speed));
  const window = Float32Array.from({ length: grain }, (_, index) => Math.sin(Math.PI * (index + 0.5) / grain) ** 2);
  let previousGrain = -1, head = 0, tail = 0;
  function value(position) {
    const index = Math.floor(position) % samples.length;
    const fraction = position - Math.floor(position);
    return samples[index] + (samples[(index + 1) % samples.length] - samples[index]) * fraction;
  }
  return (sample, progress) => {
    const index = Math.floor(sample / hop);
    if (index !== previousGrain) {
      head = grainOffset(event.seed, index, maximumStart);
      tail = grainOffset(event.seed, index - 1, maximumStart);
      previousGrain = index;
    }
    const local = sample - index * hop;
    const priorAge = local + hop;
    const active = value(head + local * speed) * window[local];
    const previous = priorAge < grain ? value(tail + priorAge * speed) * window[priorAge] : 0;
    const defaultShape = stage === 'attack' ? (1 - progress) ** 5
      : stage === 'body' ? Math.sin(Math.PI * progress) : progress ** 0.48 * (1 - progress);
    const blend = event.textureCurve ? curveAt(event.textureCurve, progress) : defaultShape;
    return (active + previous) * amount * blend;
  };
}
