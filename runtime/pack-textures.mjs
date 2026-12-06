import { seededRandom } from './random.mjs';
import { SpecError } from './spec.mjs';

const modes = ['linear', 'radial', 'angular', 'noise', 'cells', 'stripes', 'checker', 'dots', 'grid', 'ripples', 'channels'];
const proceduralModes = ['noise', 'cells', 'stripes', 'checker', 'dots', 'grid', 'ripples'];
const channels = ['r', 'g', 'b', 'a'];
const fract = (n) => n - Math.floor(n);
const clamp = (n) => Math.min(1, Math.max(0, n));
const blend = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

function number(raw, minimum, maximum, label, line, unit = '') {
  const pattern = new RegExp('^[-+]?\\d+(?:\\.\\d+)?' + unit + '$');
  const value = pattern.test(raw ?? '') ? Number(unit ? raw.slice(0, -unit.length) : raw) : NaN;
  if (!Number.isFinite(value) || value < minimum || value > maximum) throw new SpecError(line, `${label} must be ${minimum}–${maximum}${unit}.`);
  return value;
}

function flag(raw, fallback, line) {
  if (raw === undefined) return fallback;
  if (raw !== 'true' && raw !== 'false') throw new SpecError(line, 'Repeat options use true or false.');
  return raw === 'true';
}

export function textureOptions(fields, stops, line, integer, color, time) {
  const mode = fields.mode ?? 'radial';
  if (!modes.includes(mode)) throw new SpecError(line, 'Choose texture mode ' + modes.join(', ') + '.');
  const repeatX = flag(fields.repeatX, proceduralModes.includes(mode), line);
  const repeatY = flag(fields.repeatY, proceduralModes.includes(mode), line);
  const loop = fields.loop ? time(fields.loop, line, 100, 10000) : 0;
  const fps = integer(fields.fps ?? '12', 1, 30, 'Texture FPS', line);
  const scrollX = number(fields.scrollX ?? '0', -8, 8, 'Horizontal scroll', line);
  const scrollY = number(fields.scrollY ?? '0', -8, 8, 'Vertical scroll', line);
  const turns = integer(fields.turns ?? '0', -8, 8, 'Texture turns', line);
  const animation = loop > 0 ? { durationMs: loop, fps, scrollX, scrollY, turns } : undefined;
  if ((scrollX || scrollY || turns || fields.fps !== undefined) && !animation) throw new SpecError(line, 'Texture movement needs a loop duration.');
  if (animation && (Math.ceil(loop * fps / 1000) > 120 || !scrollX && !scrollY && !turns)) {
    throw new SpecError(line, 'Use scroll or turns and at most 120 texture frames.');
  }
  if (animation && [scrollX, scrollY].some((value, index) => value && (!Number.isInteger(value) || !(index ? repeatY : repeatX)))) {
    throw new SpecError(line, 'Use whole cycles and enable repeating on each scrolling axis.');
  }
  if (mode === 'channels') {
    if (stops.length || animation || fields.from || fields.to) throw new SpecError(line, 'A packed texture uses source channels with no gradient or scroll.');
    const sources = Object.fromEntries(channels.filter((key) => fields[key] !== undefined).map((key) => {
      const value = fields[key];
      if (value === '0' || value === '1') return [key, Number(value)];
      const sample = /^([a-z][\w-]*)\.([rgba])$/i.exec(value);
      if (!sample) throw new SpecError(line, 'Use texture.r, texture.g, texture.b, texture.a, 0, or 1 for a channel.');
      return [key, { name: sample[1], channel: channels.indexOf(sample[2].toLowerCase()) }];
    }));
    if (!Object.keys(sources).length) throw new SpecError(line, 'Set at least one packed channel.');
    return { mode, repeatX, repeatY, sources };
  }
  if (channels.some((key) => fields[key] !== undefined)) throw new SpecError(line, 'Channel inputs require mode = channels.');
  if (new Set(stops.map(({ name }) => name)).size !== stops.length) throw new SpecError(line, 'Texture stop names must be unique.');
  const gradient = stops.length ? stops.map((stop) => ({
    at: number(stop.fields.at, 0, 100, 'Color stop', stop.line, '%') / 100,
    color: color(stop.fields.color ?? '', stop.line),
  })).sort((a, b) => a.at - b.at) : [
    { at: 0, color: color(fields.from ?? '#FFFFFF', line) },
    { at: 1, color: color(fields.to ?? '#FFFFFF00', line) },
  ];
  if (gradient.length < 2 || gradient.length > 16 || new Set(gradient.map(({ at }) => at)).size !== gradient.length ||
    stops.length && (fields.from || fields.to)) throw new SpecError(line, 'Specify 2–16 distinct color stops or use from and to.');
  if ((fields.seed !== undefined || fields.detail !== undefined || fields.roughness !== undefined || fields.warp !== undefined) && !['noise', 'cells'].includes(mode)) {
    throw new SpecError(line, 'Noise controls apply to noise or cellular textures.');
  }
  return { mode, repeatX, repeatY, animation, gradient, angle: number(fields.angle ?? '90deg', -360, 360, 'Angle', line, 'deg'),
    cells: integer(fields.cells ?? '6', 2, 64, 'Texture frequency', line), seed: integer(fields.seed ?? '1', 0, 4294967295, 'Seed', line),
    detail: integer(fields.detail ?? '1', 1, 5, 'Noise octaves', line), roughness: number(fields.roughness ?? '50%', 0, 100, 'Roughness', line, '%') / 100,
    warp: number(fields.warp ?? '0%', 0, 100, 'Warp', line, '%') / 100,
    thickness: number(fields.thickness ?? '25%', 1, 99, 'Pattern thickness', line, '%') / 100 };
}

function valueNoise(cells, seed, repeatX, repeatY) {
  const random = seededRandom(seed);
  const width = cells + (repeatX ? 0 : 1), height = cells + (repeatY ? 0 : 1);
  const grid = Array.from({ length: width * height }, random);
  const at = (x, y) => grid[(repeatY ? y % cells : Math.min(cells, y)) * width + (repeatX ? x % cells : Math.min(cells, x))];
  return (u, v) => {
    const sx = u * cells, sy = v * cells;
    const x = Math.floor(sx), y = Math.floor(sy);
    const fx = smooth(sx - x), fy = smooth(sy - y);
    return blend(blend(at(x, y), at(x + 1, y), fx), blend(at(x, y + 1), at(x + 1, y + 1), fx), fy);
  };
}

function cellNoise(cells, seed, repeatX, repeatY) {
  const random = seededRandom(seed);
  const features = Array.from({ length: cells * cells }, () => [random(), random()]);
  return (u, v) => {
    const px = u * cells, py = v * cells;
    const cx = Math.min(cells - 1, Math.floor(px)), cy = Math.min(cells - 1, Math.floor(py));
    let first = Infinity, second = Infinity;
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      if ((!repeatX && (x < 0 || x >= cells)) || (!repeatY && (y < 0 || y >= cells))) continue;
      const [fx, fy] = features[((y + cells) % cells) * cells + (x + cells) % cells];
      const distance = Math.hypot(x + fx - px, y + fy - py);
      if (distance < first) [first, second] = [distance, first];
      else if (distance < second) second = distance;
    }
    return clamp((second - first) * 1.8);
  };
}

function noiseField(image) {
  const { mode, cells, seed, detail, roughness, repeatX, repeatY, warp } = image;
  const make = mode === 'cells' ? cellNoise : valueNoise;
  const octaves = Array.from({ length: detail }, (_, index) => ({
    sample: make(Math.min(96, cells * 2 ** index), (seed + index * 9719) >>> 0, repeatX, repeatY), weight: roughness ** index,
  }));
  const warpX = warp ? valueNoise(cells, seed ^ 0x6a09e667, repeatX, repeatY) : null;
  const warpY = warp ? valueNoise(cells, seed ^ 0x3c6ef372, repeatX, repeatY) : null;
  const total = octaves.reduce((sum, octave) => sum + octave.weight, 0);
  return (u, v) => {
    const x = warpX ? u + (warpX(u, v) - 0.5) * warp : u;
    const y = warpY ? v + (warpY(u, v) - 0.5) * warp : v;
    return octaves.reduce((sum, octave) => sum + octave.sample(repeatX ? fract(x) : clamp(x), repeatY ? fract(y) : clamp(y)) * octave.weight, 0) / total;
  };
}

function field(image) {
  const { mode, cells, angle, thickness, repeatX, repeatY } = image;
  if (mode === 'noise' || mode === 'cells') return noiseField(image);
  const theta = angle * Math.PI / 180;
  const cos = Math.cos(theta), sin = Math.sin(theta);
  const projected = (x, y) => 0.5 + ((x - 0.5) * cos + (y - 0.5) * sin) / (Math.abs(cos) + Math.abs(sin));
  const patterns = {
    linear: (u, v) => projected(u, v),
    radial: (u, v) => Math.hypot(2 * u - 1, 2 * v - 1),
    angular: (u, v) => fract(Math.atan2(v - 0.5, u - 0.5) / (2 * Math.PI) - angle / 360),
    stripes: (u, v) => fract(projected(u, v) * cells) < thickness ? 1 : 0,
    checker: (u, v) => (Math.floor(u * cells) + Math.floor(v * cells)) % 2,
    dots: (u, v) => Math.hypot(fract(u * cells) - 0.5, fract(v * cells) - 0.5) < thickness * 0.5 ? 1 : 0,
    grid: (u, v) => Math.min(fract(u * cells), fract(v * cells)) < thickness ? 1 : 0,
    ripples: (u, v) => (1 - Math.cos(Math.hypot(2 * u - 1, 2 * v - 1) * cells * 2 * Math.PI)) / 2,
  };
  return (u, v) => patterns[mode](repeatX ? fract(u) : u, repeatY ? fract(v) : v);
}

function drawChannels(image, pixels, readTexture) {
  const sources = channels.map((key) => image.sources[key] ?? (key === 'a' ? 1 : 0));
  const textures = sources.map((source) => typeof source === 'number' ? null : readTexture(source.name));
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    const index = (y * image.width + x) * 4;
    for (let channel = 0; channel < 4; channel++) {
      const texture = textures[channel];
      const source = sources[channel];
      const offset = texture && (Math.floor(y * texture.height / image.height) * texture.width + Math.floor(x * texture.width / image.width)) * 4;
      pixels[index + channel] = texture ? texture.pixels[offset + source.channel] : source * 255;
    }
  }
}

export function drawTexture(image, pixels, lookupColor, readTexture, time) {
  if (image.mode === 'channels') { drawChannels(image, pixels, readTexture); return; }
  const { width, height, animation } = image;
  const paint = field(image);
  const gradient = image.gradient.map(({ at, color }) => ({ at, color: lookupColor(color) }));
  const progress = animation ? fract(time / animation.durationMs) : 0;
  const dx = progress * (animation?.scrollX ?? 0), dy = progress * (animation?.scrollY ?? 0);
  const turn = 2 * Math.PI * progress * (animation?.turns ?? 0);
  const cosine = Math.cos(turn), sine = Math.sin(turn);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let u = width > 1 ? x / (width - 1) : 0.5, v = height > 1 ? y / (height - 1) : 0.5;
    if (turn) {
      const sx = u - 0.5, sy = v - 0.5;
      u = 0.5 + sx * cosine - sy * sine;
      v = 0.5 + sx * sine + sy * cosine;
    }
    u += dx;
    v += dy;
    const ratio = clamp(paint(image.repeatX ? fract(u) : clamp(u), image.repeatY ? fract(v) : clamp(v)));
    const upper = gradient.findIndex(({ at }) => at >= ratio);
    const above = upper < 0 ? gradient.at(-1) : gradient[upper];
    const below = upper <= 0 ? above : gradient[upper - 1];
    const t = above.at === below.at ? 0 : (ratio - below.at) / (above.at - below.at);
    const index = (y * width + x) * 4;
    for (let channel = 0; channel < 4; channel++) pixels[index + channel] = blend(below.color[channel], above.color[channel], t);
  }
}
