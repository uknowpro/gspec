import { SpecError } from './spec.mjs';

export const uiButtonStates = ['normal', 'hover', 'pressed', 'disabled', 'focus'];
const actions = ['motion', 'sound'];
export const uiWidgetFields = {
  button: [...uiButtonStates, ...actions, 'labels'],
  panel: ['sprite', 'labels'],
  gauge: ['track', 'fill', 'shape', 'thickness', 'progress', 'steps'],
  icon: ['sprite', ...actions, 'labels'],
};

function labelsFor(value, line) {
  const entries = value.split('|').map((entry) => {
    const match = /^([a-z]{2,3}(?:-[a-z0-9]{2,8})*):(.+)$/iu.exec(entry.trim());
    if (!match || match[2].length > 96) throw new SpecError(line, 'Use locale:label pairs separated by |.');
    return [match[1].toLowerCase(), match[2].trim()];
  });
  if (entries.length > 16 || entries.some(([, text]) => !text) || new Set(entries.map(([tag]) => tag)).size !== entries.length) {
    throw new SpecError(line, 'Specify up to 16 distinct locales with labels.');
  }
  return Object.fromEntries(entries);
}

export function widgetLabel(widget, locale = '') {
  const labels = widget.labels ?? {};
  const parts = locale.trim().toLowerCase().replaceAll('_', '-').split('-');
  while (parts.length) {
    const tag = parts.join('-');
    if (Object.hasOwn(labels, tag)) return labels[tag];
    parts.pop();
  }
  return Object.hasOwn(labels, 'en') ? labels.en : Object.values(labels)[0];
}

function percent(value, fallback, line) {
  if (value === undefined) return fallback;
  if (!/^\d{1,3}%$/.test(value) || parseInt(value, 10) > 100) throw new SpecError(line, 'Use a percent from 0% through 100%.');
  return parseInt(value, 10);
}

export function readUISkin(block, assets, namedBlocks, settings) {
  const entries = namedBlocks(block.body);
  if (!entries.length || entries.length > 32) throw new SpecError(block.line, 'A UI skin needs 1–32 widgets.');
  const widgets = {};
  for (const entry of entries) {
    const { type, name, line } = entry;
    if (!Object.hasOwn(uiWidgetFields, type) || Object.hasOwn(widgets, name) || name.length > 64) throw new SpecError(line, 'UI needs uniquely named button, panel, gauge, or icon blocks.');
    const value = settings(entry.body, uiWidgetFields[type]);
    const image = (key, required = true) => {
      if (!required && value[key] === undefined) return undefined;
      if (assets.get(value[key])?.kind !== 'sprite') throw new SpecError(line, `Choose a sprite for ${key}.`);
      return value[key];
    };
    const action = {};
    for (const key of actions) if (value[key]) {
      const asset = assets.get(value[key]);
      if (!asset?.effect?.timeline || (key === 'sound' ? asset.kind !== 'sound' : asset.kind !== 'motion'))
        throw new SpecError(line, `Choose a timed ${key} asset.`);
      action[key] = value[key];
    }
    let widget;
    if (type === 'button') {
      const normal = image('normal');
      widget = { states: Object.fromEntries(uiButtonStates.map((state) => [state, image(state, false) ?? normal])), ...action };
    } else if (type === 'gauge') {
      const shape = value.shape ?? 'linear';
      const thickness = value.thickness === undefined ? 6 : Number(value.thickness);
      const progress = percent(value.progress, 64, line);
      const steps = value.steps === undefined ? [25, 50, 75, 100] : value.steps.split(',').map((step) => percent(step, 0, line));
      if (!['linear', 'ring'].includes(shape) || !Number.isInteger(thickness) || thickness < 1 || thickness > 128 ||
        !steps.length || steps.length > 8 || new Set(steps).size !== steps.length) throw new SpecError(line, 'Use linear or ring with a positive thickness and up to eight distinct fill steps.');
      const fill = image('fill');
      const dimensions = assets.get(fill).image;
      if (shape === 'ring' && thickness >= Math.min(dimensions.width, dimensions.height) / 2) throw new SpecError(line, 'Ring thickness must leave a transparent center.');
      widget = { track: image('track'), fill, shape, thickness, progress, steps };
    } else {
      const sprite = image('sprite');
      if (type === 'panel' && !Object.values(assets.get(sprite).image.border ?? {}).some(Boolean))
        throw new SpecError(line, 'Choose a panel sprite with nine-slice borders.');
      widget = { sprite, ...action };
    }
    const labels = value.labels && labelsFor(value.labels, line);
    Object.defineProperty(widgets, name, { enumerable: true, value: { name, kind: type, ...widget, ...(labels && { labels }) } });
  }
  return { name: block.name, widgets };
}

export function skinResources(skin) {
  const images = new Set();
  const timed = new Set();
  for (const { states, sprite, track, fill, motion, sound } of Object.values(skin.widgets)) {
    for (const name of [sprite, track, fill, ...Object.values(states ?? {})].filter(Boolean)) images.add(name);
    for (const name of [motion, sound].filter(Boolean)) timed.add(name);
  }
  return { images, timed };
}

export function slices(width, height, border, destinationWidth, destinationHeight, scale = 1) {
  const axes = ([size, before, after, destination]) => {
    const ratio = before + after ? Math.min(scale, destination / (before + after)) : 1;
    const first = Math.round(before * ratio), last = Math.round(after * ratio);
    return { source: [0, before, size - after, size], target: [0, first, Math.max(first, destination - last), destination] };
  };
  const horizontal = axes([width, border.left, border.right, destinationWidth]);
  const vertical = axes([height, border.top, border.bottom, destinationHeight]);
  const regions = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    const box = (columns, rows) => [columns[x], rows[y], columns[x + 1] - columns[x], rows[y + 1] - rows[y]];
    const source = box(horizontal.source, vertical.source);
    const destination = box(horizontal.target, vertical.target);
    if (source[2] && source[3] && destination[2] && destination[3]) regions.push({ source, destination });
  }
  return regions;
}

export function progressMask(width, height, shape, percent, thickness = 6) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const radius = Math.min(width, height) / 2;
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
    const x = column + 0.5 - width / 2, y = row + 0.5 - height / 2;
    const distance = Math.hypot(x, y);
    const angle = (Math.atan2(x, -y) / (Math.PI * 2) + 1) % 1;
    const visible = shape === 'linear' ? column + 0.5 < width * percent / 100
      : distance <= radius && distance >= radius - thickness && angle < percent / 100;
    if (visible) pixels.set([255, 255, 255, 255], (row * width + column) * 4);
  }
  return pixels;
}
