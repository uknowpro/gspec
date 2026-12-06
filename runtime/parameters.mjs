import { gameParameters } from './game-event.mjs';

export const reference = /^\$([a-z][\w-]*)(?:\.(min|max))?$/i;
export const colorValue = /^#[\da-f]{6}$/i;
const identifier = /^[a-z][\w-]*$/i;
const number = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
export const inputTypes = ['number', 'choice', 'boolean', 'color', 'range'];

const scalar = [0, 0, 0, 0, 0];
const units = new Map([
  ['', [1, scalar]], ['%', [0.01, scalar]],
  ['ms', [0.001, [0, 1, 0, 0, 0]]], ['s', [1, [0, 1, 0, 0, 0]]], ['Hz', [1, [0, -1, 0, 0, 0]]],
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
  if (type === 'boolean') {
    if (raw === true || raw === 'true') return true;
    if (raw === false || raw === 'false') return false;
    throw new RangeError('Expected true or false.');
  }
  if (type === 'color') {
    if (typeof raw === 'string' && colorValue.test(raw)) return raw;
    throw new RangeError('Expected a #RRGGBB color.');
  }
  if (type === 'choice') {
    if (input.choices.includes(raw)) return raw;
    throw new RangeError(`Choose one of ${input.choices.join(', ')}.`);
  }
  const numeric = (value) => {
    const parsed = readNumber(value);
    if (!Number.isFinite(parsed) || (strict && (parsed < input.min || parsed > input.max))) {
      throw new RangeError(`Expected a number in ${input.min}–${input.max}.`);
    }
    return Math.max(input.min, Math.min(input.max, parsed));
  };
  if (type === 'range') {
    const pair = typeof raw === 'string' ? raw.split(':') : raw;
    if (!Array.isArray(pair) || pair.length !== 2) throw new RangeError('Expected min:max.');
    const low = numeric(pair[0]);
    const high = numeric(pair[1]);
    if (low > high) throw new RangeError('The lower bound must be no greater than the upper bound.');
    return [low, high];
  }
  return numeric(raw);
}

export function declareInput({ type = 'number', default: raw, min, max, unit, choices, label, description, group }) {
  const numeric = type === 'number' || type === 'range';
  const low = readNumber(min);
  const high = readNumber(max);
  if (numeric && (!Number.isFinite(low) || !Number.isFinite(high) || low > high)) throw new RangeError('Expected ordered min and max bounds.');
  if (!numeric && (unit || min !== undefined || max !== undefined)) throw new RangeError('Only numeric and range inputs use a unit or bounds.');
  if (choices && type !== 'choice') throw new RangeError('Only choice inputs use choices.');
  const options = choices?.split(',');
  if (type === 'choice' && (!options || options.length > 24 || options.some((item) => !identifier.test(item)) || new Set(options).size !== options.length)) {
    throw new RangeError('Provide up to 24 distinct choice identifiers.');
  }
  const input = { ...(numeric && { min: low, max: high }), ...(type !== 'number' && { type }), ...(unit && { unit }),
    ...(options && { choices: options }), ...(label && { label }), ...(description && { description }), ...(group && { group }) };
  return { ...input, default: readInputValue(input, raw) };
}

const unitNames = inputUnits.map((unit) => unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
const formulaToken = new RegExp(`\\s*(?:\\$([a-z][\\w]*(?:-[\\w]+)*)(?:\\.(min|max))?|(\\d+(?:\\.\\d+)?)(` + unitNames + `)?|([()+*/-]))`, 'iy');
const sameDimension = (a, b) => a.every((part, i) => part === b[i]);

function quantity(value, unit) {
  const [factor, dimension] = units.get(unit ?? '');
  return { value: value * factor, dimension };
}

function convert(value, unit) {
  const [factor, dimension] = units.get(unit ?? '');
  if (!sameDimension(value.dimension, dimension)) throw new RangeError(`Incompatible units for ${unit || 'unitless value'}.`);
  const result = value.value / factor;
  if (!Number.isFinite(result)) throw new RangeError('A formula must produce a finite value.');
  return Number(result.toPrecision(14));
}

function calculate(source, lookup) {
  if (typeof source !== 'string' || source.length > 320) throw new RangeError('Expected a formula with at most 320 characters.');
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
    if (token?.[3]) return quantity(Number(token[3]), token[4]);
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
  const authored = new Map(Object.entries(effect.inputs ?? {}));
  const derived = new Map((effect.derived ?? []).map((entry) => [entry.name, entry]));
  const resolved = new Map();
  const visiting = new Set();
  for (const [name, input] of authored) {
    const live = gameParameters.includes(name) && Number.isFinite(scene[name]) ? scene[name] : input.default;
    const fallback = input.type && input.type !== 'number' ? input.default : live;
    // Historical numeric inputs ignore strings supplied to the runtime API.
    const raw = Object.hasOwn(values, name) && (input.type || Number.isFinite(values[name])) ? values[name] : fallback;
    try { resolved.set(name, readInputValue(input, raw, false)); }
    catch { resolved.set(name, readInputValue(input, fallback, false)); }
  }
  function lookup(name, edge) {
    const input = authored.get(name) ?? derived.get(name);
    if (!input) throw new RangeError(`Unknown parameter $${name}.`);
    if (edge && input.type !== 'range') throw new RangeError(`$${name} is not a range.`);
    if (!edge && input.type === 'range') throw new RangeError(`Select $${name}.min or $${name}.max.`);
    if (!resolved.has(name)) {
      if (visiting.has(name)) throw new RangeError(`Circular formula at $${name}.`);
      visiting.add(name);
      const result = calculate(input.value, (key, bound) => {
        const parameter = lookup(key, bound);
        if (typeof parameter.value !== 'number') throw new RangeError(`$${key} is not numeric.`);
        return quantity(parameter.value, parameter.unit);
      });
      resolved.set(name, convert(result, input.unit));
      visiting.delete(name);
    }
    const value = resolved.get(name);
    return { value: edge ? value[edge === 'min' ? 0 : 1] : value, unit: input.unit, choices: input.choices };
  }
  for (const name of derived.keys()) lookup(name);
  return lookup;
}

export function convertParameter(parameter, unit) {
  return parameter.unit ? convert(quantity(parameter.value, parameter.unit), unit) : parameter.value;
}

export const formatInputValue = (value) => Array.isArray(value) ? value.join(':') : String(value);
