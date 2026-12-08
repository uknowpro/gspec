import { SpecError } from './spec.mjs';

export const environmentFields = ['width', 'height', 'duration', 'seed', 'lightStrength', 'shadowStrength'];
export const environmentBlocks = {
  phase: ['at', 'zenith', 'horizon', 'ambient', 'weather'],
  layer: ['kind', 'depth', 'density', 'distance', 'repeat', 'size', 'y', 'color', 'sprite'],
  prop: ['kind', 'at', 'size', 'depth', 'loop', 'color', 'sprite', 'visual', 'sound', 'light', 'socket'],
  light: ['at', 'size', 'kind', 'color', 'falloff', 'blocker'],
};
const name = /^[a-z][\w-]{0,63}$/i;

function rgba(value, fallback, line) {
  const raw = value ?? fallback;
  if (!/^#[\da-f]{6}$/i.test(raw)) throw new SpecError(line, 'Use a six-digit hex color.');
  return raw.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16));
}

function enumeration(value, fallback, options, line) {
  const selected = value ?? fallback;
  if (!options.includes(selected)) throw new SpecError(line, 'Choose ' + options.join(', ') + '.');
  return selected;
}

function point(value, fallback, width, height, line) {
  if (value === undefined) return fallback;
  const coords = value.split(',').map(Number);
  if (!/^-?\d+,-?\d+$/.test(value) || coords.length !== 2 || Math.abs(coords[0]) > width || Math.abs(coords[1]) > height) {
    throw new SpecError(line, 'Use an integer x,y pair in pixels.');
  }
  return coords;
}

function reference(value, kinds, assets, line, key) {
  if (value !== undefined && !kinds.includes(assets.get(value)?.kind)) throw new SpecError(line, 'Choose a valid ' + key + ' asset.');
  return value;
}

export function readEnvironment(block, assets, split, settings, namedBlocks, number) {
  const [fields, children] = split(block.body);
  const config = settings(fields, environmentFields);
  const width = number(config.width ?? '360px', 'px', 64, 1536, block.line);
  const height = number(config.height ?? '200px', 'px', 64, 768, block.line);
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw new SpecError(block.line, 'Use whole-pixel environment dimensions.');
  const duration = number(config.duration ?? '6000ms', 'ms', 500, 120000, block.line);
  const seed = number(config.seed ?? '1', '', 0, 4294967295, block.line);
  if (!Number.isInteger(seed)) throw new SpecError(block.line, 'Use a whole-number environment seed.');
  const lightStrength = number(config.lightStrength ?? '100%', '%', 0, 100, block.line) / 100;
  const shadowStrength = number(config.shadowStrength ?? '82%', '%', 0, 100, block.line) / 100;
  const entries = { phase: [], layer: [], prop: [], light: [] };
  const names = new Set();
  for (const part of namedBlocks(children)) {
    const { type, line } = part;
    if (!Object.hasOwn(entries, type) || !name.test(part.name) || names.has(part.name) || names.size >= 48)
      throw new SpecError(line, 'Use up to 48 unique phase, layer, prop, and light names.');
    names.add(part.name);
    const f = settings(part.body, environmentBlocks[type]);
    const item = { name: part.name };
    const num = (key, fallback, unit, min, max) => number(f[key] ?? fallback, unit, min, max, line);
    const rgb = (key, fallback) => rgba(f[key], fallback, line);
    const choice = (key, fallback, options) => enumeration(f[key], fallback, options, line);
    if (type === 'phase') {
      Object.assign(item, { at: num('at', '0ms', 'ms', 0, duration - 1), zenith: rgb('zenith', '#1C2D58'),
        horizon: rgb('horizon', '#A3BDD2'), ambient: rgb('ambient', '#E9EDF5'), weather: choice('weather', 'clear', ['clear', 'fog', 'rain', 'snow']) });
    } else if (type === 'layer') {
      Object.defineProperty(item, 'line', { value: line });
      const sprite = reference(f.sprite, ['sprite', 'texture'], assets, line, 'layer image');
      const kind = choice('kind', sprite ? 'image' : 'ridge', ['ridge', 'stars', 'fog', 'cloud', 'image']);
      if (Boolean(sprite) !== (kind === 'image')) throw new SpecError(line, 'An image layer needs a sprite or texture.');
      Object.assign(item, { kind, sprite, depth: num('depth', '35%', '%', 0, 100) / 100,
        density: num('density', '70%', '%', 0, 100) / 100, distance: num('distance', '40%', '%', 0, 100) / 100,
        size: Math.round(num('size', '128px', 'px', 16, 512)), y: num('y', '50%', '%', 0, 100) / 100,
        repeat: choice('repeat', 'tile', ['tile', 'fixed']), color: rgb('color', '#627899') });
    } else if (type === 'prop') {
      const sprite = reference(f.sprite, ['sprite', 'texture'], assets, line, 'prop image');
      const kind = choice('kind', sprite ? 'image' : 'torch', ['torch', 'crystal', 'sign', 'window', 'fan', 'image']);
      if (Boolean(sprite) !== (kind === 'image')) throw new SpecError(line, 'An image prop needs a sprite or texture.');
      if (f.light !== undefined && !name.test(f.light)) throw new SpecError(line, 'Use a named light on the prop.');
      if ([f.visual, f.sound].some((asset) => asset && !assets.get(asset)?.effect?.timeline)) throw new SpecError(line, 'Use timed assets at prop sockets.');
      Object.assign(item, { kind, sprite, at: point(f.at, [width / 2, height / 2], 8192, 1024, line),
        socket: point(f.socket, [0, 0], 256, 256, line), size: num('size', '24px', 'px', 4, 256),
        depth: num('depth', '100%', '%', 0, 100) / 100, loop: num('loop', '900ms', 'ms', 80, 12000), color: rgb('color', '#FFD697'),
        visual: reference(f.visual, ['effect', 'motion'], assets, line, 'visual'), sound: reference(f.sound, ['sound'], assets, line, 'sound'), light: f.light });
    } else {
      Object.assign(item, { at: point(f.at, [width / 2, height / 2], 8192, 1024, line),
        size: Math.round(num('size', '64px', 'px', 8, 256)), kind: choice('kind', 'radial', ['radial', 'beam', 'grid']),
        color: rgb('color', '#FFD882'), falloff: num('falloff', '50%', '%', 0, 100) / 100,
        blocker: reference(f.blocker, ['sprite', 'texture', 'mask'], assets, line, 'shadow blocker') });
    }
    entries[type].push(item);
  }
  entries.phase.sort((a, b) => a.at - b.at);
  if (entries.phase[0]?.at !== 0 || new Set(entries.phase.map(({ at }) => at)).size !== entries.phase.length)
    throw new SpecError(block.line, 'Start with a phase at 0ms and use unique phase times.');
  if (!entries.layer.length) throw new SpecError(block.line, 'An environment needs at least one layer.');
  if (entries.prop.some(({ light }) => light && !entries.light.some((item) => item.name === light)))
    throw new SpecError(block.line, 'Choose a light defined in this environment.');
  return { name: block.name, width, height, duration, seed, lightStrength, shadowStrength,
    phases: entries.phase, layers: entries.layer, props: entries.prop, lights: entries.light };
}

export function environmentResources(environment) {
  return {
    static: new Set([...environment.layers.map(({ sprite }) => sprite), ...environment.props.map(({ sprite }) => sprite),
      ...environment.lights.map(({ blocker }) => blocker)].filter(Boolean)),
    timed: new Set(environment.props.flatMap(({ visual, sound }) => [visual, sound]).filter(Boolean)),
  };
}

export const modulo = (value, length) => (value % length + length) % length;
export function phaseAt(env, time) {
  const position = modulo(time, env.duration);
  const index = env.phases.findLastIndex(({ at }) => at <= position);
  const left = env.phases[index], right = env.phases[index + 1] ?? env.phases[0];
  const weight = (position - left.at) / ((env.phases[index + 1]?.at ?? env.duration) - left.at);
  const colors = Object.fromEntries(['zenith', 'horizon', 'ambient'].map((key) =>
    [key, left[key].map((value, i) => Math.round(value + (right[key][i] - value) * weight))]));
  return { name: left.name, weather: left.weather, ...colors };
}

export function lightMaps(light, raster) {
  const { size, falloff } = light;
  const cookie = new Uint8ClampedArray(size * size * 4), shadow = new Uint8ClampedArray(cookie.length);
  const source = light.blocker && raster(light.blocker);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) * 2 / size - 1, v = (y + .5) * 2 / size - 1;
    const radial = Math.max(0, 1 - Math.hypot(u, v));
    const sector = light.kind === 'beam' ? Math.max(0, 1 - Math.abs(u) / Math.max(.04, (.25 + (v + 1) * .42)))
      : light.kind === 'grid' && (x % 9 < 2 || y % 9 < 2) ? .12 : 1;
    const distance = 1 + (v + 1) * .38;
    const blockerX = u / distance, blockerY = (v + .25) / distance;
    const px = Math.floor((blockerX + .5) * (source?.width ?? 0));
    const py = Math.floor((blockerY + .5) * (source?.height ?? 0));
    const sourceAlpha = source && px >= 0 && px < source.width && py >= 0 && py < source.height
      ? source.pixels[(py * source.width + px) * 4 + 3] : 0;
    const blocked = source ? sourceAlpha >= 128 : Math.abs(u) < .08 + Math.max(0, v) * .19 && v > -.32;
    const index = (y * size + x) * 4;
    cookie.set([...light.color, 255 * radial ** (.65 + falloff * 2.3) * sector], index);
    shadow.set([255, 255, 255, blocked ? 255 : 0], index);
  }
  return { width: size, height: size, cookie, shadow };
}
