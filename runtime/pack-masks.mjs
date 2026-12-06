import { SpecError } from './spec.mjs';

const unit = (value) => Math.min(1, Math.max(0, value));
const colorChannels = ['red', 'green', 'blue', 'alpha'];
const combine = {
  union: Math.max,
  intersect: Math.min,
  subtract: (a, b) => a * (1 - b),
};

export function maskOptions(fields, line, number) {
  const mode = fields.mode ?? 'alpha';
  if (!['alpha', 'distance', 'normal', 'vector'].includes(mode)) {
    throw new SpecError(line, 'Choose alpha, distance, normal, or vector for the mask.');
  }
  return {
    mode,
    expand: number(fields.expand ?? '0px', 'px', -64, 64, line),
    feather: number(fields.feather ?? '0px', 'px', 0, 64, line),
    spread: number(fields.spread ?? '12px', 'px', 1, 128, line),
    strength: number(fields.strength ?? '100%', '%', 0, 800, line) / 100,
  };
}

export function maskLayerOptions(fields, line, number, color) {
  const operation = fields.operation ?? 'union';
  if (!Object.hasOwn(combine, operation)) throw new SpecError(line, 'Choose union, intersect, or subtract.');
  const channel = fields.channel ?? 'alpha';
  if (![...colorChannels, 'luma', 'color'].includes(channel)) throw new SpecError(line, 'Choose alpha, red, green, blue, luma, or color.');
  if (channel !== 'alpha' && !fields.texture) throw new SpecError(line, 'Channel sampling needs a texture.');
  if ((channel === 'color') !== Boolean(fields.select) || fields.tolerance && channel !== 'color') {
    throw new SpecError(line, 'Color sampling needs select and accepts optional tolerance.');
  }
  return {
    operation, channel,
    ...(fields.select && { select: color(fields.select), tolerance: number(fields.tolerance ?? '0%', '%', 0, 100, line) / 100 }),
  };
}

export function matchesColor(red, green, blue, color, tolerance) {
  return Math.max(Math.abs(red - color[0]), Math.abs(green - color[1]), Math.abs(blue - color[2])) <= tolerance * 255;
}

// Squared Euclidean distance to the nearest selected pixel along one line.
function distanceLine(source, result, length, sites, limits) {
  sites[0] = 0;
  limits[0] = -Infinity;
  limits[1] = Infinity;
  let end = 0;
  function crossing(current, site) {
    return (source[current] + current ** 2 - source[site] - site ** 2) / (2 * (current - site));
  }
  for (let current = 1; current < length; current++) {
    let boundary = crossing(current, sites[end]);
    while (boundary <= limits[end]) boundary = crossing(current, sites[--end]);
    sites[++end] = current;
    limits[end] = boundary;
    limits[end + 1] = Infinity;
  }
  let nearest = 0;
  for (let current = 0; current < length; current++) {
    while (limits[nearest + 1] < current) nearest++;
    result[current] = (current - sites[nearest]) ** 2 + source[sites[nearest]];
  }
}

function distances(coverage, width, height, inside) {
  const side = Math.max(width, height);
  const source = new Float64Array(side), result = new Float64Array(side);
  const sites = new Int32Array(side), limits = new Float64Array(side + 1);
  const squared = new Float32Array(coverage.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) source[x] = (coverage[y * width + x] >= 0.5) === inside ? 0 : 1e9;
    distanceLine(source, result, width, sites, limits);
    squared.set(result.subarray(0, width), y * width);
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) source[y] = squared[y * width + x];
    distanceLine(source, result, height, sites, limits);
    for (let y = 0; y < height; y++) squared[y * width + x] = inside ? result[y] : Math.min(result[y], (x + 1) ** 2,
      (width - x) ** 2, (y + 1) ** 2, (height - y) ** 2);
  }
  return squared;
}

function sampleChannel(texture, texel, channel, select, tolerance) {
  if (!texture) return 1;
  const { pixels } = texture;
  if (channel === 'color') return matchesColor(pixels[texel], pixels[texel + 1], pixels[texel + 2], select, tolerance) ? pixels[texel + 3] / 255 : 0;
  if (channel === 'luma') return (pixels[texel] * 0.2126 + pixels[texel + 1] * 0.7152 + pixels[texel + 2] * 0.0722) / 255;
  return pixels[texel + colorChannels.indexOf(channel)] / 255;
}

export function rasterMask(image, pixels, rgba, readTexture, contains) {
  const { width, height, layers, mode, expand, feather, spread, strength } = image;
  const coverage = new Float32Array(width * height);
  for (const layer of layers) {
    const fill = rgba(layer.fill)[3] / 255;
    const texture = layer.texture ? readTexture(layer.texture) : null;
    const select = layer.select ? rgba(layer.select) : undefined;
    const operation = combine[layer.operation];
    const opacity = new Float32Array(coverage.length);
    for (let y = 0; y < layer.height; y++) for (let x = 0; x < layer.width; x++) {
      const px = layer.x + x, py = layer.y + y;
      if (!contains(layer, px + 0.5, py + 0.5)) continue;
      const texel = texture ? (Math.floor(y * texture.height / layer.height) * texture.width + Math.floor(x * texture.width / layer.width)) * 4 : 0;
      opacity[py * width + px] = fill * sampleChannel(texture, texel, layer.channel, select, layer.tolerance);
    }
    for (let index = 0; index < coverage.length; index++) coverage[index] = operation(coverage[index], opacity[index]);
  }
  let signed;
  if (mode === 'distance' || expand || feather) {
    const inner = distances(coverage, width, height, false), outer = distances(coverage, width, height, true);
    signed = Float32Array.from(coverage, (value, index) => {
      const d = value >= 0.5 ? Math.sqrt(inner[index]) - 0.5 : 0.5 - Math.sqrt(outer[index]);
      const boundary = d + expand;
      if (expand || feather) coverage[index] = feather ? unit(0.5 + boundary / feather) : Number(boundary >= 0);
      return boundary;
    });
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = y * width + x;
    if (mode === 'alpha') {
      pixels.set([255, 255, 255, coverage[index] * 255], index * 4);
    } else if (mode === 'distance') {
      const value = unit(0.5 + signed[index] / (2 * spread)) * 255;
      pixels.set([value, value, value, 255], index * 4);
    } else {
      const dx = (coverage[index - Number(x > 0)] - coverage[index + Number(x + 1 < width)]) * strength;
      const dy = (coverage[index + (y + 1 < height ? width : 0)] - coverage[index - (y > 0 ? width : 0)]) * strength;
      const length = mode === 'normal' ? Math.hypot(dx, dy, 1) : Math.max(1, Math.hypot(dx, dy));
      pixels.set([(0.5 + 0.5 * dx / length) * 255, (0.5 + 0.5 * dy / length) * 255,
        mode === 'normal' ? (0.5 + 0.5 / length) * 255 : 128, 255], index * 4);
    }
  }
}
