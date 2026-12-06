import { runtimeMarkers } from '../runtime/runtime.mjs';
import { drawCueEffects } from '../runtime/visuals.mjs';
import { layoutFrames, zipFiles } from './export-assets.mjs';
import { buildSpriteAtlas, spriteAtlasFiles } from './pack-atlas.mjs';

export async function exportOutfitAtlas(effect, plans, sprites, { width = 360, height = 200, fps = 12, padding = 2 } = {}) {
  if (!plans.length || plans.length > 24) throw new RangeError('Select 1–24 outfits for a shared atlas.');
  const duration = plans[0].plan.duration / 1000;
  const name = effect.name + '--outfits';
  const layout = layoutFrames({ name, width, height, fps, duration, padding, mode: 'atlas' });
  if (layout.frames.length * plans.length > 2048 || layout.frames.length * plans.length * width * height > 32_000_000) {
    throw new RangeError('Reduce the frame rate or resolution of the shared outfit atlas.');
  }
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const inputs = new Map();
  const cells = [];
  const outfits = [];
  const clips = Object.fromEntries([...sprites].map(([path, { clip }]) => [path, clip]));
  for (const { plan, origin, name: outfit } of plans) {
    const entries = [];
    const pivot = [origin.x * width / plan.width, origin.y * height / plan.height];
    for (const [index, { timeMs, durationMs }] of layout.frames.entries()) {
      const cell = outfit + '-' + String(index + 1).padStart(4, '0');
      drawCueEffects(canvas, plan, timeMs, { transparent: true, sprites, shake: 0 });
      cells.push({ name: cell, sprite: cell });
      inputs.set(cell, { pixels: ctx.getImageData(0, 0, width, height).data,
        metadata: { width, height, pivot, anchors: {}, border: {} } });
      entries.push({ cell, timeMs, durationMs });
    }
    outfits.push({ name: outfit, frames: entries, markers: runtimeMarkers(plan, clips) });
  }
  const atlas = await buildSpriteAtlas({ name, cells, padding, trim: true, alphaThreshold: 0, deduplicate: true, limit: 4096 },
    { image: (key) => inputs.get(key) });
  atlas.manifest.usage = 'outfits';
  const files = await spriteAtlasFiles(atlas);
  const manifest = { kind: 'gspec-outfits', version: 1, atlas: name + '.atlas.json', width, height, fps, outfits };
  files.push({ name: name + '.outfits.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
  return { filename: name + '.zip', bytes: zipFiles(files) };
}
