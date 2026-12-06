import { colorValue, readInputValue } from './parameters.mjs';
import { SpecError } from './spec.mjs';
import { mixHexColor } from './color.mjs';

function colorOf(value, colors, line) {
  const color = colorValue.test(value ?? '') ? value : colors.get(value);
  if (!color) throw new SpecError(line, 'Choose a hex color or a previously declared palette color.');
  return color;
}

export function buildPalette(fields, blocks, line) {
  const colors = new Map();
  function add(name, color, at) {
    if (colors.has(name) || colors.size >= 16) throw new SpecError(at, 'Use up to 16 unique palette slots.');
    colors.set(name, color.toUpperCase());
  }
  if (fields.colors) {
    let parsed;
    try { parsed = readInputValue({ type: 'palette' }, fields.colors); }
    catch (error) { throw new SpecError(line, error.message); }
    for (const [name, color] of Object.entries(parsed)) add(name, color, line);
  }
  if (fields.base !== undefined) add('base', colorOf(fields.base, colors, line), line);
  for (const block of blocks) {
    const { type, name, fields, line } = block;
    const from = colorOf(fields.from ?? 'base', colors, line);
    if (type === 'shade') {
      const to = colorOf(fields.to ?? '#FFFFFF', colors, line);
      const percent = /^(\d+(?:\.\d+)?)%$/.exec(fields.amount ?? '25%');
      if (!percent || Number(percent[1]) > 100) throw new SpecError(line, 'Shade amount must be from 0% to 100%.');
      add(name, mixHexColor(from, to, Number(percent[1]) / 100), line);
    } else {
      const to = colorOf(fields.to, colors, line);
      const steps = Number(fields.steps ?? 5);
      if (!Number.isInteger(steps) || steps < 2 || steps > 16) throw new SpecError(line, 'Use 2–16 ramp steps.');
      const positions = fields.positions?.split(',').map((value) => value.trim().match(/^(\d+(?:\.\d+)?)%$/)?.[1])
        .map((value) => Number(value) / 100) ?? Array.from({ length: steps }, (_, index) => index / (steps - 1));
      if (positions.length !== steps || positions[0] !== 0 || positions.at(-1) !== 1 ||
        positions.some((value, index) => !Number.isFinite(value) || index > 0 && value <= positions[index - 1])) {
        throw new SpecError(line, 'Provide one increasing percentage per ramp step, from 0% to 100%.');
      }
      for (const [index, position] of positions.entries()) add(name + '_' + (index + 1), mixHexColor(from, to, position), line);
    }
  }
  if (!colors.size) throw new SpecError(line, 'A palette needs colors or a base color.');
  return Object.fromEntries(colors);
}

export function paletteRemap(from, to) {
  const values = new Map();
  for (const [name, original] of Object.entries(from)) {
    if (!Object.hasOwn(to, name)) throw new RangeError('Target palette is missing ' + name + '.');
    const old = Number.parseInt(original.slice(1), 16);
    const replacement = Number.parseInt(to[name].slice(1), 16);
    if (values.has(old) && values.get(old) !== replacement) throw new RangeError('A source RGB color maps to more than one target color.');
    values.set(old, replacement);
  }
  return values;
}
