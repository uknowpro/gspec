import { recolorSpritePixels } from './sprites.mjs';

const recolored = new WeakMap();

export function spritePicture(image, frame) {
  const { x, y, width, height, palette } = frame;
  if (!palette || !Object.keys(palette).length) return { image, x, y };
  if (!recolored.has(image)) recolored.set(image, new Map());
  const cache = recolored.get(image);
  const key = JSON.stringify([x, y, width, height, palette]);
  let canvas = cache.get(key);
  if (!canvas) {
    canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, x, y, width, height, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    recolorSpritePixels(pixels.data, palette);
    context.putImageData(pixels, 0, 0);
    if (width * height <= 262144) {
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      cache.set(key, canvas);
    }
  }
  return { image: canvas, x: 0, y: 0 };
}
