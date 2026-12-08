import { gameParameters } from './game-event.mjs';

export const reference = /^\$([a-z][\w-]*)(?:\.([a-z][\w-]*))?$/i;
export const colorValue = /^#[\da-f]{6}$/i;
const identifier = /^[a-z][\w-]*$/i;
const number = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
export const inputTypes = ['number', 'integer', 'choice', 'boolean', 'color', 'range', 'vector', 'palette', 'curve', 'theme'];

const scalar = [0, 0, 0, 0, 0];
const units = new Map([
  ['', [1, scalar]], ['%', [0.01, scalar]],
  ['ms', [0.001, [0, 1, 0, 0, 0]]], ['s', [1, [0, 1, 0, 0, 0]]], ['f', [1, [0, 1, 0, 0, 0]]], ['Hz', [1, [0, -1, 0, 0, 0]]],
  ['px', [1, [1, 0, 0, 0, 0]]], ['px/s', [1, [1, -1, 0, 0, 0]]], ['px/s2', [1, [1, -2, 0, 0, 0]]],
  ['tiles', [1, [0, 0, 1, 0, 0]]], ['tiles/s', [1, [0, -1, 1, 0, 0]]],
  ['deg', [1, [0, 0, 0, 1, 0]]], ['deg/s', [1, [0, -1, 0, 1, 0]]], ['st', [1, [0, 0, 0, 0, 1]]],
]);
export const inputUnits = [...units.keys()].filter(Boolean);

function readNumber(value) {
  return typeof value === 'number' ? value : number.test(value) ? Number(value) : NaN;
}

export function readInputValue(input, raw, strict = true) {
  const type = input.type ?? 'number';
  if (type === 'curve') return readCurve(raw);
  if (type === 'palette' || type === 'theme') {
    const separator = type === 'theme' && typeof raw === 'string' && (raw.includes('|') || /\.wav$/i.test(raw)) ? '|' : '/';
    const rawPairs = typeof raw === 'string' ? raw.split(separator).map((entry) => entry.split(':')) : raw && typeof raw === 'object' && Object.entries(raw);
    const valid = (value) => colorValue.test(value) || type === 'theme' && /^[a-z\d][\w./-]*\.wav$/i.test(value) && value.split('/').every((part) => part && part !== '..');
    if (!rawPairs?.length || rawPairs.length > 16 || rawPairs.some(([name, value, extra]) => !identifier.test(name) || typeof value !== 'string' || !valid(value) || extra !== undefined)
        || new Set(rawPairs.map(([name]) => name)).size !== rawPairs.length) throw new RangeError('Use distinct theme WAV paths or palette colors.');
    return Object.fromEntries(rawPairs);
  }
  if (type === 'boolean') {
    if (raw === true || raw === 'true') return true;
    if (raw === false || raw === 'false') return false;
    throw new RangeError('Expected true or false.');
  }
  if (type === 'color') {
    if (typeof raw === 'string' && colorValue.test(raw)) return raw;
    if (typeof raw === 'string' && /^#[\da-f]{3}$/i.test(raw)) return '#' + [...raw.slice(1)].map((letter) => letter.repeat(2)).join('');
    throw new RangeError('Expected a #RRGGBB color.');
  }
  if (type === 'choice') {
    if (input.choices.includes(raw)) return raw;
    throw new RangeError(`Choose one of ${input.choices.join(', ')}.`);
  }
  const numeric = (value, min = input.min, max = input.max) => {
    const parsed = readNumber(value);
    const step = input.step ?? (type === 'integer' ? 1 : undefined);
    if (!Number.isFinite(parsed) || (strict && (parsed < min || parsed > max))) {
      throw new RangeError(`Expected a number in ${min}–${max}, received ${value}.`);
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    if (!step) return clamped;
    const index = Math.min(Math.round((clamped - min) / step), Math.floor((max - min) / step + 1e-10));
    const snapped = Number((min + index * step).toPrecision(14));
    if (strict && Math.abs(snapped - parsed) > Math.max(1, Math.abs(parsed)) * 1e-10) {
      throw new RangeError(`Expected increments of ${step} from ${min}, received ${value}.`);
    }
    return Math.min(max, snapped);
  };
  if (type === 'range' || type === 'vector') {
    const pair = typeof raw === 'string' ? raw.split(':') : raw;
    if (!Array.isArray(pair) || pair.length !== 2) throw new RangeError(type === 'range' ? 'Expected min:max.' : 'Expected x:y.');
    const low = numeric(pair[0], input.axisMin?.[0], input.axisMax?.[0]);
    const high = numeric(pair[1], input.axisMin?.[1], input.axisMax?.[1]);
    if (type === 'range' && low > high) throw new RangeError('The lower bound must be no greater than the upper bound.');
    return [low, high];
  }
  return numeric(raw);
}

export function readCurve(raw) {
  const points = typeof raw === 'string' ? raw.split('/').map((entry) => entry.split(':').map(readNumber)) : raw;
  if (!Array.isArray(points) || points.length < 2 || points.length > 16 || points.some((point, index) => !Array.isArray(point) ||
    ![2, 3].includes(point.length) || !point.every(Number.isFinite) || point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 4 ||
    Math.abs(point[2] ?? 0) > 32 || index && point[0] <= points[index - 1][0])) {
    throw new RangeError('Expected 2–16 sorted progress:value[:slope] points separated by /. Progress is 0–1, value is 0–4, and slope is −32 to 32.');
  }
  return points.map((point) => [...point]);
}

export function curveAt(points, progress) {
  const index = points.findIndex(([at]) => at > progress);
  if (index < 0) return points.at(-1)[1];
  if (index === 0) return points[0][1];
  const [from, a, left] = points[index - 1];
  const [to, b, right] = points[index];
  const span = to - from;
  const t = (progress - from) / span;
  if (left === undefined && right === undefined) return a + (b - a) * t;
  const step = b - a;
  const m0 = left === undefined ? step : left * span;
  const m1 = right === undefined ? step : right * span;
  return Math.max(0, Math.min(4, a + t * (m0 + t * (3 * step - 2 * m0 - m1 + t * (m0 + m1 - 2 * step)))));
}

export function declareInput({ type = 'number', default: raw, min, max, step, unit, choices, label, description, group, visibleWhen, binding, private: isPrivate }) {
  const numeric = ['number', 'integer', 'range', 'vector'].includes(type);
  const axes = (value) => typeof value === 'string' && value.includes(':') ? value.split(':').map(readNumber) : [readNumber(value), readNumber(value)];
  const axisMin = type === 'vector' ? axes(min) : undefined;
  const axisMax = type === 'vector' ? axes(max) : undefined;
  if (axisMin && (axisMin.length !== 2 || axisMax.length !== 2 ||
      axisMin.some((value, index) => !Number.isFinite(value) || !Number.isFinite(axisMax[index]) || value > axisMax[index]))) {
    throw new RangeError('Expected ordered two-axis vector bounds.');
  }
  const low = axisMin ? Math.min(...axisMin) : readNumber(min);
  const high = axisMax ? Math.max(...axisMax) : readNumber(max);
  if (numeric && (!Number.isFinite(low) || !Number.isFinite(high) || low > high)) throw new RangeError('Expected ordered min and max bounds.');
  if (!numeric && (unit || min !== undefined || max !== undefined || step !== undefined)) throw new RangeError('Only numeric, range and vector inputs use a unit or bounds.');
  const increment = step === undefined ? undefined : readNumber(step);
  if (step !== undefined && (!Number.isFinite(increment) || increment <= 0 || (type === 'integer' && !Number.isInteger(increment)))) {
    throw new RangeError('Expected a positive step that matches the input type.');
  }
  if (type === 'integer' && (!Number.isInteger(low) || !Number.isInteger(high))) throw new RangeError('Integer inputs need integer bounds.');
  if (choices && type !== 'choice') throw new RangeError('Only choice inputs use choices.');
  const options = choices?.split(',');
  if (type === 'choice' && (!options || options.length > 24 || options.some((item) => !identifier.test(item)) || new Set(options).size !== options.length)) {
    throw new RangeError('Provide up to 24 distinct choice identifiers.');
  }
  const visibility = visibleWhen && /^([a-z][\w-]*):([\w-]+)$/i.exec(visibleWhen);
  if (visibleWhen && !visibility) throw new RangeError('visibleWhen expects input:value.');
  const input = { ...(numeric && { min: low, max: high }), ...(type !== 'number' && { type }), ...(unit && { unit }),
    ...(increment !== undefined && { step: increment }),
    ...(axisMin && (axisMin[0] !== axisMin[1] || axisMax[0] !== axisMax[1]) && { axisMin, axisMax }),
    ...(visibility && { visibleWhen: { name: visibility[1], value: visibility[2] } }),
    ...(options && { choices: options }), ...(label && { label }), ...(description && { description }), ...(group && { group }),
    ...(binding && { binding }), ...(isPrivate && { private: true }) };
  return { ...input, default: readInputValue(input, raw) };
}

const unitNames = inputUnits.map((unit) => unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
const formulaToken = new RegExp(`\\s*(?:\\$([a-z][\\w]*(?:-[\\w]+)*)(?:\\.([a-z][\\w-]*))?|(\\d+(?:\\.\\d+)?)(` + unitNames + `)?|([()+*/-]))`, 'iy');
const sameDimension = (a, b) => a.every((part, i) => part === b[i]);

function quantity(value, unit, fps) {
  const [factor, dimension] = units.get(unit ?? '');
  return { value: value * (unit === 'f' ? 1 / fps : factor), dimension };
}

function convert(value, unit, fps) {
  const [factor, dimension] = units.get(unit ?? '');
  if (!sameDimension(value.dimension, dimension)) throw new RangeError(`Incompatible units for ${unit || 'unitless value'}.`);
  const result = value.value / (unit === 'f' ? 1 / fps : factor);
  if (!Number.isFinite(result)) throw new RangeError('A formula must produce a finite value.');
  return Number(result.toPrecision(14));
}

function calculate(source, lookup, fps) {
  if (typeof source !== 'string' || source.length > 320) throw new RangeError('Expected a formula with at most 320 characters.');
  const mapping = /^map\(([^,()]+),([^,()]+),([^,()]+),([^,()]+),([^,()]+)\)$/.exec(source.trim());
  if (mapping) {
    const [input, low, high, first, last] = mapping.slice(1).map((part) => calculate(part, lookup, fps));
    if (!sameDimension(input.dimension, low.dimension) || !sameDimension(input.dimension, high.dimension) ||
        !sameDimension(first.dimension, last.dimension) || !(high.value > low.value)) throw new RangeError('map expects ascending input bounds and compatible units.');
    const t = Math.max(0, Math.min(1, (input.value - low.value) / (high.value - low.value)));
    return { ...first, value: first.value + (last.value - first.value) * t };
  }
  const tokens = [];
  let index = 0;
  for (const text = source.trim(); index < text.length;) {
    formulaToken.lastIndex = index;
    const token = formulaToken.exec(text);
    if (!token) throw new RangeError(`Invalid formula near ${text.slice(index, index + 16)}.`);
    tokens.push(token);
    index = formulaToken.lastIndex;
  }
  let next = 0;
  function operand() {
    const token = tokens[next++];
    if (token?.[1]) return lookup(token[1], token[2]);
    if (token?.[3]) return quantity(Number(token[3]), token[4], fps);
    if (token?.[5] === '-') {
      const term = operand();
      return { ...term, value: -term.value };
    }
    if (token?.[5] === '(') {
      const term = expression();
      if (tokens[next++]?.[5] === ')') return term;
    }
    throw new RangeError('Expected a number, parameter, or parenthesized formula.');
  }
  function product() {
    let left = operand();
    while (['*', '/'].includes(tokens[next]?.[5])) {
      const multiply = tokens[next++][5] === '*';
      const right = operand();
      left = { value: multiply ? left.value * right.value : left.value / right.value,
        dimension: left.dimension.map((part, i) => part + (multiply ? 1 : -1) * right.dimension[i]) };
    }
    return left;
  }
  function expression() {
    let left = product();
    while (['+', '-'].includes(tokens[next]?.[5])) {
      const add = tokens[next++][5] === '+';
      const right = product();
      if (!sameDimension(left.dimension, right.dimension)) throw new RangeError('Adding and subtracting requires compatible units.');
      left = { ...left, value: left.value + (add ? 1 : -1) * right.value };
    }
    return left;
  }
  const value = expression();
  if (next !== tokens.length) throw new RangeError('Unexpected operator or variable in formula.');
  return value;
}

export function resolveParameters(effect, values = {}, scene = {}) {
  const fps = effect.timeline?.fps ?? 60;
  const authored = new Map(Object.entries(effect.inputs ?? {}));
  const derived = new Map((effect.derived ?? []).map((entry) => [entry.name, entry]));
  const resolved = new Map();
  const origin = new Map();
  const visiting = [];
  for (const [name, input] of authored) {
    if (input.binding) continue;
    const live = gameParameters.includes(name) && Number.isFinite(scene[name]) ? scene[name] : input.default;
    const fallback = input.type && input.type !== 'number' ? input.default : live;
    // Historical numeric inputs ignore strings supplied to the runtime API.
    const overridden = !input.private && Object.hasOwn(values, name) && (input.type || Number.isFinite(values[name]));
    const raw = overridden ? values[name] : fallback;
    const baseOrigin = Object.is(fallback, live) && gameParameters.includes(name) && Number.isFinite(scene[name]) ? 'scene' : 'default';
    try { resolved.set(name, readInputValue(input, raw, false)); origin.set(name, overridden ? 'input' : baseOrigin); }
    catch { resolved.set(name, readInputValue(input, fallback, false)); origin.set(name, baseOrigin); }
  }
  function lookup(name, edge) {
    const input = authored.get(name) ?? derived.get(name);
    if (!input) throw new RangeError(`Unknown parameter $${name}.`);
    if (edge && !['range', 'vector', 'palette', 'theme'].includes(input.type)) throw new RangeError(`$${name} has no component .${edge}.`);
    if (!resolved.has(name)) {
      if (visiting.includes(name)) throw new RangeError('Circular formula: ' + [...visiting.slice(visiting.indexOf(name)), name].join(' → ') + '.');
      visiting.push(name);
      if (input.binding) {
        const [, parent, part] = reference.exec(input.binding);
        const bound = lookup(parent, part);
        const type = input.type ?? 'number';
        let value = bound.value;
        if (type === 'range' || type === 'vector') {
          if (bound.type !== type) throw new RangeError(`$${name} expects a ${type} binding.`);
          value = value.map((entry) => convertParameter({ ...bound, value: entry }, input.unit));
        } else if (['number', 'integer'].includes(type)) value = convertParameter(bound, input.unit);
        resolved.set(name, readInputValue(input, value));
        origin.set(name, `binding ${input.binding}`);
      } else {
        resolved.set(name, evaluateFormula(input.value, lookup, input.unit));
        origin.set(name, 'formula');
      }
      visiting.pop();
    }
    const value = resolved.get(name);
    let selected = value;
    if (edge) {
      const parts = input.type === 'range' ? ['min', 'max'] : input.type === 'vector' ? ['x', 'y'] : [];
      const index = parts.indexOf(edge);
      if (index >= 0) selected = value[index];
      else if (['palette', 'theme'].includes(input.type) && Object.hasOwn(value, edge)) selected = value[edge];
      else throw new RangeError(`Unknown component $${name}.${edge}.`);
    }
    return { value: selected, unit: input.unit, choices: input.choices, type: edge ? undefined : input.type, fps };
  }
  lookup.fps = fps;
  for (const [name, input] of authored) if (input.binding) lookup(name);
  for (const name of derived.keys()) lookup(name);
  for (const { name, left, op, right } of effect.constraints ?? []) {
    const variable = (key, edge) => { const part = lookup(key, edge); return quantity(part.value, part.unit, fps); };
    const a = calculate(left, variable, fps);
    const b = calculate(right, variable, fps);
    if (!sameDimension(a.dimension, b.dimension)) throw new RangeError(`Incompatible units in constraint ${name}.`);
    const passed = { lt: a.value < b.value, lte: a.value <= b.value, eq: a.value === b.value, gte: a.value >= b.value, gt: a.value > b.value }[op];
    if (!Number.isFinite(a.value) || !Number.isFinite(b.value) || !passed) {
      throw new RangeError(`Constraint ${name} failed: ${left} ${op} ${right} (resolved ${a.value} ${op} ${b.value}).`);
    }
  }
  lookup.trace = () => Object.fromEntries([...resolved].map(([name, value]) => [name, { value, from: origin.get(name),
    ...(derived.has(name) && { formula: derived.get(name).value }) }]));
  return lookup;
}

export function convertParameter(parameter, unit) {
  const fps = parameter.fps ?? 60;
  return parameter.unit ? convert(quantity(parameter.value, parameter.unit, fps), unit, fps) : parameter.value;
}

export function evaluateFormula(formula, lookup, unit) {
  const fps = lookup.fps ?? 60;
  const result = calculate(formula, (key, edge) => {
    const parameter = lookup(key, edge);
    if (typeof parameter.value !== 'number') throw new RangeError(`$${key} is not numeric.`);
    return quantity(parameter.value, parameter.unit, fps);
  }, fps);
  return convert(result, unit, fps);
}

export function formatInputValue(value) {
  if (Array.isArray(value)) return Array.isArray(value[0]) ? value.map((point) => point.join(':')).join('/') : value.join(':');
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    return entries.map((pair) => pair.join(':')).join(entries.some(([, member]) => /\.wav$/i.test(member)) ? '|' : '/');
  }
  return String(value);
}
