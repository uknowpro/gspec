import { alphaBounds, packAtlas, rgbaPNG } from './export-assets.mjs';

const encoder = new TextEncoder();

export async function buildSpriteAtlas(spec, images) {
  const { name, cells, padding, trim, alphaThreshold, deduplicate, limit } = spec;
  const unique = [], frames = [], warnings = [];
  const regions = new Map();
  for (const cell of cells) {
    const { pixels, metadata } = images.image(cell.sprite);
    const { width, height, pivot, anchors, border } = metadata;
    const sliced = Object.values(border).some(Boolean);
    const bounds = trim && !sliced ? alphaBounds(pixels, width, height, alphaThreshold)
      : { width, height, offsetX: 0, offsetY: 0 };
    const bytes = new Uint8ClampedArray(bounds.width * bounds.height * 4);
    const stride = bounds.width * 4;
    let trimmedPixels = 0;
    for (let y = 0; y < bounds.height; y++) {
      const start = ((bounds.offsetY + y) * width + bounds.offsetX) * 4;
      bytes.set(pixels.subarray(start, start + stride), y * stride);
    }
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] > 0 && pixels[i] <= alphaThreshold) trimmedPixels++;
    }
    if (trim && !sliced && alphaThreshold) for (let i = 3; i < bytes.length; i += 4) {
      if (bytes[i] <= alphaThreshold) bytes.fill(0, i - 3, i + 1);
    }
    if (trim && !sliced && trimmedPixels) warnings.push({ cell: cell.name, code: 'soft-alpha-threshold', pixels: trimmedPixels });
    if (trim && sliced) warnings.push({ cell: cell.name, code: 'preserved-nine-slice' });
    let key = cell.name;
    if (deduplicate) {
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      key = bounds.width + 'x' + bounds.height + ':' + [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    }
    let region = regions.get(key);
    if (!region) {
      region = { ...bounds, pixels: bytes, name: cell.name };
      unique.push(region);
      regions.set(key, region);
    }
    frames.push({ ...cell, ...bounds, sourceWidth: width, sourceHeight: height, pivot, anchors, border, region });
  }
  if (!padding && unique.length > 1) warnings.push({ code: 'no-padding' });
  const packed = packAtlas(name, unique, padding, limit);
  const pixelCount = packed.reduce((sum, page) => sum + page.width * page.height, 0);
  if (pixelCount > 16_777_216) throw new RangeError('Sprite atlas exceeds the pack pixel budget.');
  const pages = packed.map(({ file, width, height, frames: members }) => {
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (const region of members) {
      for (let row = -padding; row < region.height + padding; row++) {
        const y = Math.max(0, Math.min(region.height - 1, row));
        for (let col = -padding; col < region.width + padding; col++) {
          const x = Math.max(0, Math.min(region.width - 1, col));
          const src = (y * region.width + x) * 4, dst = ((region.y + row) * width + region.x + col) * 4;
          for (let channel = 0; channel < 4; channel++) pixels[dst + channel] = region.pixels[src + channel];
        }
      }
    }
    return { file, width, height, pixels };
  });
  const manifest = { kind: 'gspec-sprite-atlas', version: 1, name, padding, trim, alphaThreshold,
    pages: pages.map(({ file, width, height }) => ({ file, width, height })), warnings,
    frames: frames.map(({ region, ...frame }) => ({ ...frame, file: region.file, x: region.x, y: region.y,
      ...(region.name !== frame.name && { sharedWith: region.name }) })) };
  return { manifest, pages };
}

export async function spriteAtlasFiles(atlas) {
  return [
    ...await Promise.all(atlas.pages.map(async ({ file, width, height, pixels }) => ({ name: file, bytes: await rgbaPNG(width, height, pixels) }))),
    { name: atlas.manifest.name + '.atlas.json', bytes: encoder.encode(JSON.stringify(atlas.manifest, null, 2)) },
  ];
}
