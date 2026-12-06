import { generatedSpriteName } from '../runtime/pack-images.mjs';
import { packImageRenderer } from '../runtime/pack.mjs';
import { normalizeSprite } from '../runtime/sprites.mjs';
import { asPNG, rgbaPNG } from './export-assets.mjs';

export function packBrowserImages(pack, settings) {
  const render = packImageRenderer(pack, settings);
  const images = new Map();
  function image(name, time = 0) {
    if (images.get(name)?.time !== time) {
      const { width, height, pixels, metadata, auxiliary } = render(name, time);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
      let png;
      images.set(name, { canvas, metadata, pixels, time, auxiliary, bytes: () => png ??= metadata.mode === 'channels' || metadata.kind === 'mask'
        ? rgbaPNG(width, height, pixels) : asPNG(canvas).then((bytes) => new Uint8Array(bytes)) });
    }
    return images.get(name);
  }
  return {
    image,
    sprites(paths, imported) {
      const assets = new Map(imported);
      for (const path of paths) {
        const name = generatedSpriteName(path);
        if (!name) continue;
        const { canvas, metadata, bytes } = image(name);
        const { width, height, pivot } = metadata;
        const clip = normalizeSprite({ name: metadata.name, version: 1, playback: 'hold', pages: [{ width, height }], frames: [
          { page: 0, x: 0, y: 0, width, height, duration: 1000, ...(pivot && { pivot: [pivot.x, pivot.y] }) },
        ] });
        assets.set(path, { clip, images: [canvas], bytes });
      }
      return assets;
    },
  };
}
