import { SpecError } from './spec.mjs';
import { paletteRemap } from './pack-palettes.mjs';

const colorFields = { tint: '#FFFFFF', outlineColor: '#0D2135', edgeColor: '#F4BD6C', flashColor: '#FFFFFF', emissionColor: '#7EECD4' };
const settings = {
  outlineWidth: ['px', 0, 12, 0], outlineFeather: ['px', 0, 6, 0], paletteTolerance: ['%', 0, 50, 0],
  brightness: ['%', -100, 300, 0], hue: ['deg', -360, 360, 0], saturation: ['%', -100, 100, 0],
  dissolve: ['%', 0, 100, 0], dissolveAngle: ['deg', -360, 360, 0], edgeWidth: ['%', 0, 50, 4], edgeGlow: ['%', 0, 300, 95],
  flash: ['%', 0, 100, 0], blink: ['Hz', 0, 30, 0], shine: ['%', 0, 100, 0],
  scrollX: ['px/s', -500, 500, 0], scrollY: ['px/s', -500, 500, 0], wave: ['px', 0, 22, 0], waveRate: ['Hz', 0, 20, 1],
  depth: ['%', 0, 100, 0], emissionGain: ['%', 0, 400, 0], refraction: ['px', 0, 30, 0],
  wavePhase: ['deg', -720, 720, 0], glowPhase: ['deg', -720, 720, 0], dissolvePhase: ['deg', -720, 720, 0],
  glowRate: ['Hz', 0, 20, 0], refractionFeather: ['px', 0, 24, 0], refractionPasses: ['', 1, 4, 1],
  lightAngle: ['deg', -720, 720, -55.375], spriteAngle: ['deg', -720, 720, 0],
  edgeRepair: ['%', 0, 100, 0],
};
export const materialImageSlots = ['sprite', 'normalMap', 'emissionMap', 'noise', 'backdrop', 'effectMask', 'distortionMap'];
const assetFields = [...materialImageSlots, 'paletteFrom', 'paletteTo'];
export const spriteMaterialFields = [...assetFields, ...Object.keys(colorFields), ...Object.keys(settings),
  'outlinePosition', 'wrap', 'glowBlend', 'waveRegion', 'glowRegion', 'dissolveRegion'];

export function readSpriteMaterial(name, fields, assets, number, line) {
  const material = { name };
  for (const key of assetFields) if (fields[key]) material[key] = fields[key];
  if (assets.get(material.sprite)?.kind !== 'sprite') throw new SpecError(line, 'Choose a sprite for this material.');
  if (material.normalMap && assets.get(material.normalMap)?.image?.mode !== 'normal') throw new SpecError(line, 'Choose a normal mask for normalMap.');
  for (const slot of ['emissionMap', 'noise', 'backdrop', 'effectMask', 'distortionMap']) if (material[slot] && !['texture', 'sprite', 'mask'].includes(assets.get(material[slot])?.kind))
    throw new SpecError(line, `Choose an image for ${slot}.`);
  for (const [key, fallback] of Object.entries(colorFields)) {
    const value = fields[key] ?? fallback;
    if (!/^#[0-9a-f]{6}$/i.test(value)) throw new SpecError(line, `Choose a six-digit color for ${key}.`);
    material[key] = value;
  }
  for (const [key, [unit, minimum, maximum, fallback]] of Object.entries(settings))
    material[key] = fields[key] === undefined ? fallback : number(fields[key], unit, minimum, maximum, line);
  material.outlinePosition = fields.outlinePosition ?? 'outside';
  material.wrap = fields.wrap ?? 'clamp';
  material.glowBlend = fields.glowBlend ?? 'add';
  if (!['add', 'screen'].includes(material.glowBlend) || !Number.isInteger(material.refractionPasses)) {
    throw new SpecError(line, 'Choose add or screen glow and one to four refraction passes.');
  }
  for (const key of ['waveRegion', 'glowRegion', 'dissolveRegion']) {
    material[key] = fields[key] ?? 'all';
    if (!['all', 'interior', 'edge', 'padding'].includes(material[key])) throw new SpecError(line, 'Choose all, interior, edge, or padding for ' + key + '.');
  }
  if (!['inside', 'outside', 'both'].includes(material.outlinePosition) || !['clamp', 'repeat'].includes(material.wrap))
    throw new SpecError(line, 'Use inside, outside, or both outlines and clamp or repeat sampling.');
  if (material.paletteFrom || material.paletteTo) {
    const from = assets.get(material.paletteFrom)?.palette, to = assets.get(material.paletteTo)?.palette;
    if (!from || !to) throw new SpecError(line, 'Choose the source and target palettes together.');
    try { material.palette = [...paletteRemap(from, to)].map(([from, to]) => ({ from, to })); }
    catch (error) { throw new SpecError(line, error.message); }
  }
  return material;
}

export function materialResources(material) {
  return new Set(materialImageSlots.map((key) => material[key]).filter(Boolean));
}

export function materialSupport(material) {
  const names = [];
  if (material.outlineWidth) names.push('outline');
  if (material.palette?.length || material.hue || material.brightness || material.saturation) names.push('color');
  if (material.dissolve || material.noise) names.push('dissolve');
  if (material.flash || material.blink || material.shine) names.push('feedback');
  if (material.wave || material.scrollX || material.scrollY) names.push('uv');
  if (material.normalMap) names.push('normal');
  if (material.emissionMap) names.push('emission');
  if (material.refraction) names.push('background');
  return { shader: names, background: material.refraction > 0 ? { browser: Boolean(material.backdrop), unity: 'opaque-texture', godot: 'screen-texture' } : undefined,
    profiles: [
      { target: 'unity-urp', label: 'Unity URP Forward', mode: 'shader', features: names,
        ...(material.refraction > 0 && { backgroundSource: 'Base camera Opaque Texture' }) },
      { target: 'unity-flat', label: 'Unity URP 2D / Built-in', mode: 'baked', features: names.filter((name) => name !== 'background'), blend: 'normal' },
      { target: 'godot-4', label: 'Godot 4', mode: 'shader', features: names,
        ...(material.refraction > 0 && { backgroundSource: 'Screen texture. Use BackBufferCopy between separate screen readers.' }) },
      { target: 'png', label: 'PNG', mode: 'baked', features: names.filter((name) => name !== 'background'), blend: 'normal',
        ...(material.refraction > 0 && { backgroundSource: 'Transparent fallback plus optional backdrop bake.' }) },
    ],
  };
}

const saturationUnit = (value) => Math.min(1, Math.max(0, value));
const tau = 2 * Math.PI;
const octagon = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707]];
const rgb = (integer) => [(integer >>> 16 & 255) / 255, (integer >>> 8 & 255) / 255, (integer & 255) / 255];
const hex = (value) => rgb(Number.parseInt(value.slice(1), 16));

function sampleIndex(image, u, v, repeat = false) {
  if (repeat) { u -= Math.floor(u); v -= Math.floor(v); }
  else if (u < 0 || v < 0 || u >= 1 || v >= 1) return -4;
  return (Math.floor(v * image.height) * image.width + Math.floor(u * image.width)) * 4;
}

export function materialOutlineThickness(pixels, displayedWidth) {
  if (!Number.isFinite(displayedWidth) || displayedWidth <= 0) return 0;
  let total = 0, weight = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    if (!alpha) continue;
    total += alpha * (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722);
    weight += alpha * 255;
  }
  if (!weight) return 0;
  const luminance = total / weight;
  const contrast = Math.min(Math.abs(luminance - 0.08), Math.abs(0.92 - luminance));
  return Math.max(1, Math.min(6, Math.ceil(displayedWidth / (contrast < 0.2 ? 32 : 54))));
}

function rgbAt(image, i) {
  return [(image.pixels[i] ?? 0) / 255, (image.pixels[i + 1] ?? 0) / 255, (image.pixels[i + 2] ?? 0) / 255];
}

const alphaAtUV = (image, u, v, repeat) => (image.pixels[sampleIndex(image, u, v, repeat) + 3] ?? 0) / 255;

export function paintSpriteMaterial(material, getImage, { time = 0, dissolve = material.dissolve, background = Boolean(material.backdrop) } = {}) {
  const source = getImage(material.sprite);
  const { width, height } = source;
  const normal = material.normalMap && getImage(material.normalMap);
  const emission = material.emissionMap && getImage(material.emissionMap);
  const noise = material.noise && getImage(material.noise);
  const mask = material.effectMask && getImage(material.effectMask);
  const distortion = material.distortionMap && getImage(material.distortionMap);
  const backdrop = background && material.backdrop && getImage(material.backdrop);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const tint = hex(material.tint), outline = hex(material.outlineColor), edge = hex(material.edgeColor), flash = hex(material.flashColor);
  const highlight = hex(material.emissionColor), radius = material.outlineWidth, depth = material.depth / 100;
  const map = (material.palette ?? []).map(({ from, to }) => [rgb(from), rgb(to)]);
  const repeat = material.wrap === 'repeat';
  const shadow = material.outlinePosition !== 'outside';
  const outer = material.outlinePosition !== 'inside';
  const t = time / 1000, brightness = 1 + material.brightness / 100, saturation = 1 + material.saturation / 100;
  const threshold = dissolve / 100, edgeWidth = material.edgeWidth / 100;
  const wavePhase = t * material.waveRate * tau + (material.wavePhase ?? 0) * Math.PI / 180;
  const glowPhase = (material.glowPhase ?? 0) * Math.PI / 180 + t * (material.glowRate ?? 0) * tau;
  const dissolveShift = (material.dissolvePhase ?? 0) / 360;
  const spin = material.dissolveAngle * Math.PI / 180;
  const cosine = Math.cos(spin), sine = Math.sin(spin);
  const hue = material.hue * Math.PI / 180;
  const hueCos = (1 - Math.cos(hue)) / 3, hueSin = Math.sin(hue) / Math.sqrt(3);
  const flashAmount = material.flash / 100 * (material.blink ? Number(Math.sin(t * material.blink * tau) >= 0) : 1);
  const light = ((material.lightAngle ?? -55.375) - (material.spriteAngle ?? 0)) * Math.PI / 180;
  const lit = [Math.cos(light) * Math.hypot(0.29, 0.42), Math.sin(light) * Math.hypot(0.29, 0.42)];
  const usedRegions = [material.waveRegion, material.glowRegion, material.dissolveRegion].some((region) => region && region !== 'all');
  const atRegion = (region, u, v) => {
    if (!usedRegions || !region || region === 'all') return 1;
    let low = alphaAtUV(source, u, v, repeat), high = low;
    for (const [dx, dy] of octagon) {
      const near = alphaAtUV(source, u + dx / width, v + dy / height, repeat);
      low = Math.min(low, near);
      high = Math.max(high, near);
    }
    return region === 'interior' ? low : region === 'edge' ? high - low : 1 - high;
  };
  const maskAt = (image, u, v) => image ? alphaAtUV(image, u, v, false) : 1;
  const noiseField = (u, v) => {
    const diagonal = (u - 0.5) * cosine + (v - 0.5) * sine;
    const base = noise ? (noise.pixels[sampleIndex(noise, u + dissolveShift, v, true)] ?? 0) / 255
      : 0.5 + Math.sin((u + dissolveShift) * 37 + Math.cos(v * 21)) * Math.cos(v * 41 + u * 11) * 0.5;
    return saturationUnit(0.45 * base + 0.55 * (0.5 + diagonal));
  };
  function alphaAt(u, v) {
    const cut = threshold > 0 ? threshold * maskAt(mask, u, v) * atRegion(material.dissolveRegion, u, v) : 0;
    if (cut > 0 && (cut >= 1 || noiseField(u, v) < cut)) return 0;
    return alphaAtUV(source, u, v, repeat);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u0 = (x + 0.5) / width, v0 = (y + 0.5) / height;
    const ripple = Math.sin(v0 * tau * 3 + wavePhase);
    const displacement = material.wave * maskAt(mask, u0, v0) * atRegion(material.waveRegion, u0, v0);
    const u = u0 + (material.scrollX * t + ripple * displacement) / width;
    const v = v0 + (material.scrollY * t + Math.cos(u0 * tau * 2 + wavePhase) * displacement * 0.30) / height;
    const index = sampleIndex(source, u, v, repeat);
    let [r, g, b] = index >= 0 ? rgbAt(source, index) : [0, 0, 0];
    let alpha = alphaAt(u, v);
    if (material.edgeRepair && alpha > 0 && alpha < 0.62) {
      let best = index, coverage = alphaAtUV(source, u, v, repeat);
      for (const [dx, dy] of octagon) {
        const neighbour = sampleIndex(source, u + dx / width, v + dy / height, repeat);
        const opacity = (source.pixels[neighbour + 3] ?? 0) / 255;
        if (opacity > coverage) { best = neighbour; coverage = opacity; }
      }
      const repair = material.edgeRepair / 100 * (1 - alpha);
      [r, g, b] = rgbAt(source, best).map((value, k) => [r, g, b][k] * (1 - repair) + value * repair);
    }
    const mapped = map.find(([from]) => Math.max(Math.abs(r - from[0]), Math.abs(g - from[1]), Math.abs(b - from[2])) <= material.paletteTolerance / 100 + 0.001);
    if (mapped) [r, g, b] = mapped[1];
    const luminance = r * 0.21 + g * 0.72 + b * 0.07;
    [r, g, b] = [r, g, b].map((channel) => luminance + (channel - luminance) * saturation);
    [r, g, b] = [r * (1 - 2 * hueCos) + g * (hueCos - hueSin) + b * (hueCos + hueSin),
      g * (1 - 2 * hueCos) + b * (hueCos - hueSin) + r * (hueCos + hueSin), b * (1 - 2 * hueCos) + r * (hueCos - hueSin) + g * (hueCos + hueSin)];
    let lighting = 1;
    if (normal && depth) {
      const ni = sampleIndex(normal, u, v, repeat);
      const nx = (normal.pixels[ni] ?? 128) / 127.5 - 1, ny = (normal.pixels[ni + 1] ?? 128) / 127.5 - 1;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const [lx, ly] = material.lightAngle === -55.375 && !material.spriteAngle ? [0.29, -0.42] : lit;
      lighting = 1 - depth * (1 - saturationUnit(0.57 + nx * lx + ny * ly + nz * 0.25));
    }
    const pulse = Math.max(0, 1 - Math.abs(((u + v + t * 1.75) % 2 + 2) % 2 - 1) * 11) * material.shine / 100;
    const glowMask = maskAt(mask, u, v) * atRegion(material.glowRegion, u, v);
    const emissive = emission ? alphaAtUV(emission, u, v, repeat) : material.effectMask ? 1 : 0;
    const intensity = emissive * glowMask * (material.glowRate ? 0.5 + Math.cos(glowPhase) * 0.5 : 1) * material.emissionGain / 100;
    const cut = threshold > 0 ? threshold * maskAt(mask, u, v) * atRegion(material.dissolveRegion, u, v) : 0;
    const distance = cut > 0 ? noiseField(u, v) - cut : Infinity;
    const burn = distance >= 0 && distance < edgeWidth ? (1 - distance / edgeWidth) * material.edgeGlow / 100 : 0;
    let color = [r, g, b].map((channel, k) => {
      const base = channel * brightness * lighting * tint[k] * (1 - flashAmount) + flash[k] * flashAmount + pulse;
      const light = highlight[k] * intensity + edge[k] * burn;
      return material.glowBlend === 'screen' ? saturationUnit(base) + (1 - saturationUnit(base)) * saturationUnit(light) : base + light;
    });
    if (radius) {
      let maximum = 0, minimum = 1;
      for (const [dx, dy] of octagon) {
        const near = alphaAt(u + dx * radius / width, v + dy * radius / height);
        const inner = material.outlineFeather ? alphaAt(u + dx * Math.max(0, radius - material.outlineFeather) / width,
          v + dy * Math.max(0, radius - material.outlineFeather) / height) : near;
        const softened = near * 0.55 + inner * 0.45;
        maximum = Math.max(maximum, softened);
        minimum = Math.min(minimum, softened);
      }
      const stroke = Math.max(0, (shadow ? alpha - minimum : 0) + (outer ? maximum - alpha : 0));
      const opacity = Math.max(alpha, stroke);
      if (stroke && opacity) color = color.map((channel, k) => channel * (1 - stroke / opacity) + outline[k] * stroke / opacity);
      alpha = opacity;
    }
    if (backdrop && material.refraction) {
      const feather = material.refractionFeather ?? 0;
      const edge = feather ? saturationUnit(Math.min(x, y, width - 1 - x, height - 1 - y) / feather) : 1;
      const weight = alpha * maskAt(distortion, u0, v0) * edge * edge * (3 - 2 * edge);
      let bx = u0, by = v0;
      for (let pass = 0; pass < (material.refractionPasses ?? 1); pass++) {
        const dx = Math.sin(by * tau * 3 + wavePhase) * material.refraction * weight / width;
        const dy = Math.cos(bx * tau * 2 + wavePhase) * material.refraction * weight / height;
        bx += dx; by += dy;
      }
      const bg = sampleIndex(backdrop, saturationUnit(bx) * 0.999999, saturationUnit(by) * 0.999999);
      const coverage = alpha * 0.72;
      color = color.map((channel, k) => channel * coverage + backdrop.pixels[bg + k] / 255 * (1 - coverage));
      alpha = 1;
    }
    const offset = (y * width + x) * 4;
    if (alpha) pixels.set(color.map((channel) => channel * 255).concat(alpha * 255), offset);
  }
  return { width, height, pixels };
}
