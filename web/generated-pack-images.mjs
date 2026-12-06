import { generatedSpriteName } from '../runtime/pack-images.mjs';
import { packImageRenderer, packPNGReferences } from '../runtime/pack.mjs';
import { normalizeSprite } from '../runtime/sprites.mjs';
import { asPNG, rgbaPNG } from './export-assets.mjs';

export async function loadPackImages(pack) {
  const sources = new Map();
  let totalPixels = 0;
  for (const path of packPNGReferences(pack)) {
    try {
      let response = await fetch('/api/project/image?path=' + encodeURIComponent(path));
      if (response.status === 404 && /^sprite-samples\/[\w.-]+\.png$/i.test(path)) response = await fetch('/' + path);
      if (!response.ok) throw new Error('Could not read PNG layer: ' + path + '.');
      const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' });
      try {
        const { width, height } = bitmap;
        if (width * height + totalPixels > 16_777_216) throw new RangeError('PNG layers exceed the pack pixel budget: ' + path + '.');
        totalPixels += width * height;
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(bitmap, 0, 0);
        sources.set(path, { width, height, pixels: context.getImageData(0, 0, width, height).data });
      } finally { bitmap.close(); }
    } catch (error) { sources.set(path, new Error('PNG layer ' + path + ' · ' + error.message)); }
  }
  return sources;
}

export function packBrowserImages(pack, settings, sources) {
  const render = packImageRenderer(pack, settings, sources);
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
    png(path) {
      const source = sources.get(path);
      if (source instanceof Error) throw source;
      if (!source) throw new RangeError('Missing pack PNG: ' + path);
      return source;
    },
    raster(name, time) {
      const { metadata, pixels } = image(name, time);
      return { width: metadata.width, height: metadata.height, pixels };
    },
    sprites(paths, imported) {
      const assets = new Map(imported);
      for (const path of paths) {
        const name = generatedSpriteName(path);
        if (!name) continue;
        const { canvas, metadata, bytes } = image(name);
        const { width, height, pivot, anchors } = metadata;
        const clip = normalizeSprite({ name: metadata.name, version: 1, playback: 'hold', pages: [{ width, height }], frames: [
          { page: 0, x: 0, y: 0, width, height, duration: 1000, ...(pivot && { pivot: [pivot.x, pivot.y] }), ...(anchors && { anchors }) },
        ] });
        assets.set(path, { clip, images: [canvas], bytes, extent: Math.max(width, height) });
      }
      return assets;
    },
  };
}
