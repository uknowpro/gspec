import { seededRandom } from './random.mjs';
import { SpecError } from './spec.mjs';
import { reference } from './parameters.mjs';
import { paletteRemap } from './pack-palettes.mjs';

export const imageAssetKinds = new Set(['texture', 'sprite', 'palette']);
export const generatedSpriteName = (path) => /^pack-sprites\/((?:[a-z][\w-]*\/)*[a-z][\w-]{0,63})\.sprite\.json$/i.exec(path ?? '')?.[1];

function integer(value, min, max, label, line) {
  const number = /^-?\d+$/.test(value ?? '') ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < min || number > max) throw new SpecError(line, `${label} must be ${min}–${max}.`);
  return number;
}

function color(value, inputs, line) {
  if (/^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(value)) return value;
  const [, name, slot] = reference.exec(value) ?? [];
  const input = inputs[name];
  if (slot ? input?.type === 'palette' && Object.hasOwn(input.default, slot) : input?.type === 'color') return value;
  throw new SpecError(line, 'Use a hex color, shared color input, or named palette color.');
}

function tuple(value, length, label, line) {
  const fields = value.split(',');
  if (fields.length !== length) throw new SpecError(line, `${label} needs ${length} comma-separated values.`);
  return fields.map((field) => integer(field.trim(), 0, 512, label, line));
}

export function readPackImage(block, fields, layers, inputs) {
  const { type, line } = block;
  const width = integer(fields.width, 1, 512, 'Width', line);
  const height = integer(fields.height, 1, 512, 'Height', line);
  if (type === 'texture') {
    const mode = fields.mode ?? 'radial';
    if (!['linear', 'radial', 'noise'].includes(mode)) throw new SpecError(line, 'Texture mode must be linear, radial, or noise.');
    if (mode !== 'noise' && (fields.seed !== undefined || fields.cells !== undefined)) throw new SpecError(line, 'Seed and cells apply to noise textures.');
    const from = color(fields.from ?? '#FFFFFF', inputs, line);
    const to = color(fields.to ?? '#FFFFFF00', inputs, line);
    const seed = integer(fields.seed ?? '1', 0, 4294967295, 'Seed', line);
    const cells = integer(fields.cells ?? '6', 2, 32, 'Noise cells', line);
    return { width, height, mode, from, to, seed, cells };
  }
  const [x, y] = fields.pivot ? tuple(fields.pivot, 2, 'Pivot', line) : [width / 2, height / 2];
  if (x > width || y > height) throw new SpecError(line, 'Pivot must be inside the sprite.');
  const [left, top, right, bottom] = fields.border ? tuple(fields.border, 4, 'Border', line) : [0, 0, 0, 0];
  if (left + right >= width || top + bottom >= height) throw new SpecError(line, 'Nine-slice borders must leave a nonempty center.');
  if (!layers.length || layers.length > 24 || new Set(layers.map(({ name }) => name)).size !== layers.length) {
    throw new SpecError(line, 'A sprite needs 1–24 uniquely named layers.');
  }
  const shapes = layers.map(({ fields: layer, line }) => {
    const shape = layer.shape ?? 'rect';
    if (!['rect', 'ellipse', 'polygon'].includes(shape)) throw new SpecError(line, 'Use rect, ellipse, or polygon for the layer shape.');
    const fill = color(layer.fill ?? '#FFFFFF', inputs, line);
    const texture = layer.texture;
    const { mapFrom, mapTo } = layer;
    if ((mapFrom || mapTo) && (!texture || inputs[mapFrom]?.type !== 'palette' || inputs[mapTo]?.type !== 'palette')) {
      throw new SpecError(line, 'Palette remapping needs a texture and both source and target palette inputs.');
    }
    const mapping = mapFrom ? { from: mapFrom, to: mapTo } : undefined;
    if (shape === 'polygon') {
      if (['x', 'y', 'width', 'height', 'radius'].some((key) => layer[key] !== undefined)) throw new SpecError(line, 'Set polygon geometry with points.');
      const points = layer.points?.trim().split(/\s+/).map((value) => tuple(value, 2, 'Point', line));
      if (!points || points.length < 3 || points.length > 16 || points.some(([x, y]) => x > width || y > height)) {
        throw new SpecError(line, 'Use 3–16 x,y points inside the sprite.');
      }
      const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
      const x = Math.min(...xs), y = Math.min(...ys);
      const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
      if (!w || !h) throw new SpecError(line, 'A polygon needs a nonempty shape.');
      return { shape, points, x, y, width: w, height: h, fill, texture, mapping };
    }
    if (layer.points || (shape !== 'rect' && layer.radius !== undefined)) throw new SpecError(line, 'Points apply to polygons and radius applies to rectangles.');
    const x = integer(layer.x ?? '0', 0, width - 1, 'Layer x', line);
    const y = integer(layer.y ?? '0', 0, height - 1, 'Layer y', line);
    const w = integer(layer.width ?? String(width - x), 1, width - x, 'Layer width', line);
    const h = integer(layer.height ?? String(height - y), 1, height - y, 'Layer height', line);
    const radius = integer(layer.radius ?? '0', 0, Math.floor(Math.min(w, h) / 2), 'Corner radius', line);
    return { shape, x, y, width: w, height: h, radius, fill, texture, mapping };
  });
  return { width, height, pivot: { x, y }, border: { left, top, right, bottom }, layers: shapes };
}

function rgba(value, lookup) {
  const ref = reference.exec(value);
  const hex = ref ? lookup(ref[1], ref[2]).value : value;
  return [1, 3, 5, 7].map((index) => index === 7 && hex.length === 7 ? 255 : Number.parseInt(hex.slice(index, index + 2), 16));
}

const blend = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

function noiseSampler(cells, seed) {
  const random = seededRandom(seed);
  const grid = Array.from({ length: cells * cells }, random);
  const at = (x, y) => grid[y % cells * cells + x % cells];
  return (u, v) => {
    const sx = u * cells, sy = v * cells;
    const x = Math.floor(sx), y = Math.floor(sy);
    const fx = smooth(sx - x), fy = smooth(sy - y);
    return blend(blend(at(x, y), at(x + 1, y), fx), blend(at(x, y + 1), at(x + 1, y + 1), fx), fy);
  };
}

function rasterTexture(image, inputs, pixels) {
  const { width, height, mode, cells, seed } = image;
  const from = rgba(image.from, inputs), to = rgba(image.to, inputs);
  const noise = mode === 'noise' ? noiseSampler(cells, seed) : null;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = width > 1 ? x / (width - 1) : 0.5;
    const v = height > 1 ? y / (height - 1) : 0.5;
    const ratio = noise ? noise(u, v) : mode === 'linear' ? v : Math.min(1, Math.hypot(2 * u - 1, 2 * v - 1));
    const index = (y * width + x) * 4;
    for (let channel = 0; channel < 4; channel++) pixels[index + channel] = blend(from[channel], to[channel], ratio);
  }
}

function inside(layer, x, y) {
  const w = layer.width, h = layer.height;
  if (layer.shape === 'ellipse') return ((x - layer.x) / w * 2 - 1) ** 2 + ((y - layer.y) / h * 2 - 1) ** 2 <= 1;
  if (layer.shape === 'rect') {
    const r = layer.radius;
    return Math.hypot(Math.max(0, Math.abs(x - layer.x - w / 2) - w / 2 + r),
      Math.max(0, Math.abs(y - layer.y - h / 2) - h / 2 + r)) <= r;
  }
  let contained = false;
  const points = layer.points;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j], [bx, by] = points[i];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) contained = !contained;
  }
  return contained;
}

function rasterSprite(image, inputs, pixels, readTexture) {
  for (const layer of image.layers) {
    const fill = rgba(layer.fill, inputs);
    const texture = layer.texture ? readTexture(layer.texture) : null;
    const remap = layer.mapping ? paletteRemap(inputs(layer.mapping.from).value, inputs(layer.mapping.to).value) : null;
    for (let y = 0; y < layer.height; y++) for (let x = 0; x < layer.width; x++) {
      const px = layer.x + x, py = layer.y + y;
      if (!inside(layer, px + 0.5, py + 0.5)) continue;
      const index = (py * image.width + px) * 4;
      const texel = texture ? (Math.floor(y * texture.height / layer.height) * texture.width + Math.floor(x * texture.width / layer.width)) * 4 : 0;
      const alpha = fill[3] / 255 * (texture ? texture.pixels[texel + 3] / 255 : 1);
      const remaining = pixels[index + 3] / 255 * (1 - alpha);
      const sum = alpha + remaining;
      if (!sum) continue;
      const base = texture?.pixels;
      const replacement = remap?.get((base[texel] << 16) + (base[texel + 1] << 8) + base[texel + 2]);
      for (let channel = 0; channel < 3; channel++) {
        const sample = replacement !== undefined ? (replacement >> ((2 - channel) * 8)) & 255 : base?.[texel + channel] ?? 255;
        const value = fill[channel] * sample / 255;
        pixels[index + channel] = (value * alpha + pixels[index + channel] * remaining) / sum;
      }
      pixels[index + 3] = sum * 255;
    }
  }
}

export function rasterizePackImage(image, inputs, readTexture) {
  const { width, height } = image;
  const pixels = new Uint8ClampedArray(width * height * 4);
  if (image.colors) Object.values(image.colors).forEach((value, slot) => pixels.set(rgba(value, inputs), slot * 4));
  else if (image.layers) rasterSprite(image, inputs, pixels, readTexture);
  else rasterTexture(image, inputs, pixels);
  return { width, height, pixels };
}
