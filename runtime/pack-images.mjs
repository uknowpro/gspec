import { SpecError } from './spec.mjs';
import { reference } from './parameters.mjs';
import { paletteRemap } from './pack-palettes.mjs';
import { drawTexture, textureOptions } from './pack-textures.mjs';
import { maskLayerOptions, maskOptions, matchesColor, rasterMask } from './pack-masks.mjs';
import { compositePixel, containsStroke, layerTransform, strokeGeometry, transformLayer } from './pack-sprite-layers.mjs';

export const imageAssetKinds = new Set(['texture', 'sprite', 'palette', 'mask']);
export const generatedSpriteName = (path) => /^pack-sprites\/((?:[a-z][\w-]*\/)*[a-z][\w-]{0,63})\.sprite\.json$/i.exec(path ?? '')?.[1];
const projectPNG = /^(?:[a-z\d][\w.-]*\/)*[a-z\d][\w.-]*\.png$/i;

export function* imageLayers(layers) {
  for (const layer of layers ?? []) {
    if (layer.layers) yield* imageLayers(layer.layers);
    else yield layer;
  }
}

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

export function readPackImage(block, fields, layers, inputs, time, number) {
  const { type, line } = block;
  const width = integer(fields.width, 1, 512, 'Width', line);
  const height = integer(fields.height, 1, 512, 'Height', line);
  if (type === 'texture') {
    return { width, height, ...textureOptions(fields, layers, line, integer, (value, row) => color(value, inputs, row), time) };
  }
  const anchors = Object.create(null);
  let entryCount = 0;
  const readShapes = (entries, depth = 1) => {
    entryCount += entries.length;
    if (entries.length > 32 || entryCount > 64 || depth > 4 || new Set(entries.map(({ name }) => name)).size !== entries.length) {
      throw new SpecError(line, 'Use distinct names, up to 32 entries per group, and at most four levels and 64 total entries.');
    }
    return entries.flatMap(({ type: entry, name, fields: layer, line, children }, index) => {
      if (entry === 'group') {
        const nested = readShapes(children, depth + 1);
        if (!nested.length) throw new SpecError(line, 'Add layers to the group.');
        return [{ transform: layerTransform(layer, line, number), layers: nested }];
      }
      if (entry === 'anchor') {
        const [x, y] = tuple(layer.at ?? '', 2, 'Anchor', line);
        if (x > width || y > height || name.length > 64) throw new SpecError(line, 'Keep anchor points inside the sprite and names within 64 characters.');
        anchors[name] = [x, y];
        return [];
      }
      const shape = layer.shape ?? 'rect';
      if (!['rect', 'ellipse', 'polygon', ...(type === 'sprite' ? ['line', 'curve'] : [])].includes(shape)) {
        throw new SpecError(line, 'Use a supported shape for this image layer.');
      }
      const fill = color(layer.fill ?? '#FFFFFF', inputs, line);
      const texture = layer.texture;
      const { mapFrom, mapTo } = layer;
      if ((mapFrom || mapTo) && (!(texture || layer.png) || inputs[mapFrom]?.type !== 'palette' || inputs[mapTo]?.type !== 'palette')) {
        throw new SpecError(line, 'Palette remapping needs a texture and both source and target palette inputs.');
      }
      let options;
      if (type === 'mask') {
        options = maskLayerOptions(layer, line, number, (value) => color(value, inputs, line));
        if (!index && options.operation !== 'union') throw new SpecError(line, 'Start a mask with a union layer.');
      } else {
        if (layer.png !== undefined && (!projectPNG.test(layer.png) || texture)) throw new SpecError(line, 'Choose one project-relative PNG or generated texture.');
        options = { mapping: mapFrom ? { from: mapFrom, to: mapTo } : undefined, mask: layer.mask, png: layer.png,
          transform: layerTransform(layer, line, number), outline: layer.outline ? number(layer.outline, 'px', 0.5, 24, line) : 0 };
        if (layer.tolerance && !layer.select) throw new SpecError(line, 'Color tolerance needs a selected color.');
        if (layer.select || layer.brightness || layer.hue || layer.saturation) options.adjust = {
          select: layer.select && color(layer.select, inputs, line),
          tolerance: number(layer.tolerance ?? '0%', '%', 0, 100, line) / 100,
          brightness: number(layer.brightness ?? '0%', '%', -100, 100, line) / 100,
          hue: number(layer.hue ?? '0deg', 'deg', -360, 360, line) / 360,
          saturation: number(layer.saturation ?? '0%', '%', -100, 100, line) / 100,
        };
      }
      const isStroke = shape === 'line' || shape === 'curve';
      if (isStroke || shape === 'polygon') {
        if (['x', 'y', 'width', 'height', 'radius'].some((key) => layer[key] !== undefined)) throw new SpecError(line, 'Set this geometry with points.');
        const points = layer.points?.trim().split(/\s+/).map((value) => tuple(value, 2, 'Point', line));
        if (!points || points.length < (shape === 'line' ? 2 : 3) || points.length > 16 || shape === 'curve' && points.length !== 3 ||
            points.some(([x, y]) => x > width || y > height)) {
          throw new SpecError(line, 'Use 2–16 points for a line, three for a quadratic curve, or 3–16 for a polygon.');
        }
        if (isStroke) return [{ shape, fill, texture, ...options, ...strokeGeometry(shape, points,
          number(layer.thickness ?? '1px', 'px', 0.5, 64, line), { width, height }) }];
        if (layer.thickness) throw new SpecError(line, 'Thickness applies to lines and curves.');
        const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
        const x = Math.min(...xs), y = Math.min(...ys);
        const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
        if (!w || !h) throw new SpecError(line, 'A polygon needs a nonempty shape.');
        return [{ shape, points, x, y, width: w, height: h, fill, texture, ...options }];
      }
      if (layer.points || (shape !== 'rect' && layer.radius !== undefined)) throw new SpecError(line, 'Points apply to polygons and radius applies to rectangles.');
      const x = integer(layer.x ?? '0', 0, width - 1, 'Layer x', line);
      const y = integer(layer.y ?? '0', 0, height - 1, 'Layer y', line);
      const w = integer(layer.width ?? String(width - x), 1, width - x, 'Layer width', line);
      const h = integer(layer.height ?? String(height - y), 1, height - y, 'Layer height', line);
      const radius = integer(layer.radius ?? '0', 0, Math.floor(Math.min(w, h) / 2), 'Corner radius', line);
      if (layer.thickness) throw new SpecError(line, 'Thickness applies to lines and curves.');
      return [{ shape, x, y, width: w, height: h, radius, fill, texture, ...options }];
    });
  };
  const shapes = readShapes(layers);
  if (!shapes.length) throw new SpecError(line, 'Add at least one image layer.');
  if (type === 'mask') return { width, height, layers: shapes, mask: true, ...maskOptions(fields, line, number) };
  const [x, y] = fields.pivot ? tuple(fields.pivot, 2, 'Pivot', line) : [width / 2, height / 2];
  if (x > width || y > height) throw new SpecError(line, 'Pivot must be inside the sprite.');
  const [left, top, right, bottom] = fields.border ? tuple(fields.border, 4, 'Border', line) : [0, 0, 0, 0];
  if (left + right >= width || top + bottom >= height) throw new SpecError(line, 'Nine-slice borders must leave a nonempty center.');
  if (fields.silhouette !== undefined && !['true', 'false'].includes(fields.silhouette)) throw new SpecError(line, 'Silhouette uses true or false.');
  return { width, height, pivot: { x, y }, border: { left, top, right, bottom }, layers: shapes,
    emission: fields.emission, silhouette: fields.silhouette === 'true', anchors };
}

function rgba(value, lookup) {
  const ref = reference.exec(value);
  const hex = ref ? lookup(ref[1], ref[2]).value : value;
  return [1, 3, 5, 7].map((index) => index === 7 && hex.length === 7 ? 255 : Number.parseInt(hex.slice(index, index + 2), 16));
}

function inside(layer, x, y) {
  if (layer.segments) return containsStroke(layer, x, y);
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

function adjustColor(rgb, select, { tolerance, brightness, hue, saturation }) {
  if (select && !matchesColor(...rgb, select, tolerance)) return rgb;
  const [r, g, b] = rgb.map((channel) => channel / 255);
  const highest = Math.max(r, g, b), lowest = Math.min(r, g, b);
  const range = highest - lowest;
  const lightness = (highest + lowest) / 2;
  const light = Math.min(1, Math.max(0, lightness + brightness));
  const baseSaturation = range ? range / (1 - Math.abs(2 * lightness - 1)) : 0;
  const sat = Math.min(1, Math.max(0, baseSaturation + saturation));
  const baseHue = !range ? 0 : (highest === r ? (g - b) / range : highest === g ? 2 + (b - r) / range : 4 + (r - g) / range) / 6;
  const h = baseHue + hue;
  const amplitude = sat * Math.min(light, 1 - light);
  return [0, 8, 4].map((channel) => {
    const k = (channel + 12 * (h - Math.floor(h))) % 12;
    return (light - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  });
}

function rasterSprite(image, inputs, pixels, readTexture, readPNG) {
  for (const layer of image.layers) {
    if (!layer.transform.opacity) continue;
    if (layer.layers) {
      const group = new Uint8ClampedArray(pixels.length);
      rasterSprite({ ...image, layers: layer.layers }, inputs, group, readTexture, readPNG);
      const transform = transformLayer({ x: 0, y: 0, width: image.width, height: image.height }, image, layer.transform);
      for (let y = transform.y; y < transform.bottom; y++) for (let x = transform.x; x < transform.right; x++) {
        const [u, v] = transform.read(x, y).map(Math.floor);
        if (u < 0 || v < 0 || u >= image.width || v >= image.height) continue;
        const offset = (v * image.width + u) * 4;
        const alpha = group[offset + 3] * layer.transform.opacity / 255;
        if (alpha) compositePixel(pixels, (y * image.width + x) * 4, (channel) => group[offset + channel], alpha, layer.transform.blend);
      }
      continue;
    }
    const fill = rgba(layer.fill, inputs);
    const texture = layer.texture ? readTexture(layer.texture) : layer.png ? readPNG(layer.png) : null;
    const stencil = layer.mask ? readTexture(layer.mask) : null;
    const selected = layer.adjust?.select ? rgba(layer.adjust.select, inputs) : undefined;
    const remap = layer.mapping ? paletteRemap(inputs(layer.mapping.from).value, inputs(layer.mapping.to).value) : null;
    const transform = transformLayer(layer, image, layer.transform);
    for (let py = transform.y; py < transform.bottom; py++) for (let px = transform.x; px < transform.right; px++) {
      const [u, v] = transform.read(px, py);
      const x = u - layer.x, y = v - layer.y;
      if (x < 0 || x >= layer.width || y < 0 || y >= layer.height || !inside(layer, u, v)) continue;
      if (layer.outline && [[layer.outline, 0], [-layer.outline, 0], [0, layer.outline], [0, -layer.outline]].every(([dx, dy]) =>
        u + dx >= layer.x && u + dx < layer.x + layer.width && v + dy >= layer.y && v + dy < layer.y + layer.height &&
        inside(layer, u + dx, v + dy))) continue;
      const index = (py * image.width + px) * 4;
      const texel = texture ? (Math.floor(Math.floor(y) * texture.height / layer.height) * texture.width + Math.floor(Math.floor(x) * texture.width / layer.width)) * 4 : 0;
      const maskIndex = stencil ? (Math.floor(py * stencil.height / image.height) * stencil.width + Math.floor(px * stencil.width / image.width)) * 4 + 3 : 0;
      const alpha = fill[3] / 255 * (texture ? texture.pixels[texel + 3] / 255 : 1) * (stencil ? stencil.pixels[maskIndex] / 255 : 1) * layer.transform.opacity;
      if (!alpha) continue;
      const base = texture?.pixels;
      const replacement = remap?.get((base[texel] << 16) + (base[texel + 1] << 8) + base[texel + 2]);
      const sampleColor = (channel) => {
        const sample = replacement !== undefined ? (replacement >> ((2 - channel) * 8)) & 255 : base?.[texel + channel] ?? 255;
        return fill[channel] * sample / 255;
      };
      const adjusted = layer.adjust && adjustColor([sampleColor(0), sampleColor(1), sampleColor(2)], selected, layer.adjust);
      compositePixel(pixels, index, adjusted ? (channel) => adjusted[channel] : sampleColor, alpha, layer.transform.blend);
    }
  }
}

export function rasterizePackImage(image, inputs, readTexture, time = 0, readPNG) {
  const { width, height } = image;
  const pixels = new Uint8ClampedArray(width * height * 4);
  if (image.colors) Object.values(image.colors).forEach((value, slot) => pixels.set(rgba(value, inputs), slot * 4));
  else if (image.mask) rasterMask(image, pixels, (value) => rgba(value, inputs), readTexture, inside);
  else if (image.layers) rasterSprite(image, inputs, pixels, readTexture, readPNG);
  else drawTexture(image, pixels, (value) => rgba(value, inputs), readTexture, time);
  const auxiliary = {};
  const emission = image.emission ? readTexture(image.emission) : null;
  if (image.silhouette) auxiliary.silhouette = new Uint8ClampedArray(pixels.length);
  if (emission) auxiliary.emission = new Uint8ClampedArray(pixels.length);
  if (image.silhouette || emission) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 4;
    const alpha = pixels[index + 3];
    auxiliary.silhouette?.set([255, 255, 255, alpha], index);
    if (emission) {
      const sample = (Math.floor(y * emission.height / height) * emission.width + Math.floor(x * emission.width / width)) * 4;
      auxiliary.emission.set([255, 255, 255, alpha * emission.pixels[sample + 3] / 255], index);
    }
  }
  return { width, height, pixels, auxiliary };
}
