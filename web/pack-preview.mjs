import { mixTimelineChannels } from '../runtime/audio.mjs';
import { mixPackSequence } from '../runtime/pack-audio.mjs';
import { planPackSequence } from '../runtime/pack-runtime.mjs';
import { resolvePackAsset } from '../runtime/pack.mjs';
import { planRuntime, runtimeMarkers, serializeRuntime } from '../runtime/runtime.mjs';
import { drawCueEffects } from '../runtime/visuals.mjs';

export function buildPackPreview(pack, selection, settings, { scene, sprites, audio, masks, preparePayload }) {
  const makePayload = preparePayload ?? (({ effect, kind }) => {
    return serializeRuntime(effect, { scene, spriteClips: Object.fromEntries([...sprites].map(([name, item]) => [name, item.clip])),
      spriteMasks: masks(effect, sprites), channels: kind === 'sound' ? 'audio' : 'both' });
  });
  if (selection.type === 'sequence') {
    const sequence = planPackSequence(pack, selection.name, { scene, ...settings, makePayload });
    return { sequence, duration: sequence.duration, markers: sequence.markers,
      mix: (rate, options) => mixPackSequence(sequence, rate, audio, options) };
  }
  const { asset, inputs, variant } = resolvePackAsset(pack, selection.name, settings);
  if (!asset.effect.timeline) throw new RangeError('Open this legacy effect in the standalone preview.');
  const payload = makePayload(asset);
  const plan = planRuntime(payload, { scene, inputs, variant, event: settings.event });
  return { plan, payload, duration: plan.duration, markers: runtimeMarkers(plan, payload.spriteClips),
    mix: (rate, options) => mixTimelineChannels(plan, rate, audio, options) };
}

export function paintPackPreview(canvas, preview, time, sprites, layer) {
  if (preview.plan) return drawCueEffects(canvas, preview.plan, time, { transparent: true, sprites, shake: false });
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (layer.width !== canvas.width) layer.width = canvas.width;
  if (layer.height !== canvas.height) layer.height = canvas.height;
  for (const { plan, at, end } of preview.sequence.instances) {
    if (time < at || time >= end) continue;
    drawCueEffects(layer, plan, time - at, { transparent: true, sprites, shake: false });
    context.drawImage(layer, 0, 0);
  }
}

export function packMedia(assets) {
  const sprites = new Set();
  const audio = new Set();
  for (const { effect } of assets) {
    const fields = [...(effect.cues ?? []), ...(effect.motions ?? []), ...(effect.variants ?? []).map(({ overrides }) => overrides)];
    for (const { sprite, maskWith, sample, sampleSet, farSample } of fields) {
      for (const path of [sprite, maskWith].filter(Boolean)) sprites.add(path);
      for (const path of [sample, ...sampleSet ?? [], farSample].filter(Boolean)) audio.add(path);
    }
  }
  return { sprites, audio };
}
