import { cueEnabled } from './grouped-cues.mjs';
import { mixTimelineChannels } from './audio.mjs';
import { resolveParameters } from './parameters.mjs';
import { resolveMarkerTimes, resolveTimelineKey, variantCues } from './spec.mjs';
import { planTimeline, visibilityAt } from './timeline.mjs';

const colorSchema = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
const wavSchema = { type: 'string', pattern: '^(?!.*(?:^|/)\\.\\.(?:/|$))[A-Za-z0-9][\\w./-]*\\.[Ww][Aa][Vv]$' };

export function recipeSchema(effect) {
  const properties = {};
  for (const [name, input] of Object.entries(effect.inputs ?? {})) {
    if (input.private || input.binding) continue;
    const { type = 'number', unit, min, max, step, axisMin, axisMax, choices, binding } = input;
    const scalar = { type: type === 'integer' ? 'integer' : 'number', minimum: min, maximum: max, ...(unit && { 'x-unit': unit }), ...(step && { 'x-step': step }) };
    const schema = { number: scalar, integer: scalar, choice: { type: 'string', enum: choices }, boolean: { type: 'boolean' }, color: colorSchema,
      range: { type: 'array', items: scalar, minItems: 2, maxItems: 2, 'x-ascending': true },
      vector: { type: 'array', prefixItems: [0, 1].map((axis) => ({ ...scalar, minimum: axisMin?.[axis] ?? min, maximum: axisMax?.[axis] ?? max })), minItems: 2, maxItems: 2 },
      curve: { type: 'array', minItems: 2, maxItems: 16, items: { type: 'array', minItems: 2, maxItems: 3,
        prefixItems: [{ type: 'number', minimum: 0, maximum: 1 }, { type: 'number', minimum: 0, maximum: 4 }, { type: 'number', minimum: -32, maximum: 32 }] } },
      palette: { type: 'object', additionalProperties: colorSchema }, theme: { type: 'object', additionalProperties: { anyOf: [colorSchema, wavSchema] } },
    }[type];
    properties[name] = { ...schema, default: input.default, ...(binding && { 'x-binding': binding }),
      ...(input.label && { title: input.label }), ...(input.description && { description: input.description }) };
  }
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', title: effect.name, type: 'object', properties, additionalProperties: false,
    'x-derived': (effect.derived ?? []).map(({ line, ...row }) => row), 'x-constraints': (effect.constraints ?? []).map(({ line, ...row }) => row),
    'x-marker-orders': (effect.markerOrders ?? []).map(({ line, ...row }) => row) };
}

export function reviewRecipe(effect, path = effect.name) {
  const runs = [{ preset: 'default', inputs: {} }, ...(effect.presets ?? []).map(({ name, inputs, variant }) => ({ preset: name, inputs, variant }))];
  const written = runs.length;
  const checks = new Set([...(effect.markerOrders ?? []).flatMap(({ ordered }) => ordered),
    ...(effect.keyframes ?? []).map(({ formula, value }) => formula ?? value).filter((value) => typeof value === 'string')]);
  const watched = [...(effect.markers ?? []).filter(({ name }) => checks.has(name)).flatMap(({ at, offset }) => [at, offset]), ...checks,
    ...(effect.derived ?? []).map(({ value }) => value)].filter((value) => typeof value === 'string').join(' ');
  for (const [name, input] of Object.entries(effect.inputs ?? {})) {
    if (input.private || input.binding || !watched.includes('$' + name) && !(effect.cues ?? []).some(({ enabled }) => enabled?.some(([key]) => name === key))) continue;
    const values = input.choices ?? (input.type === 'boolean' ? [true, false]
      : input.min != null && typeof input.default === 'number' ? [input.min, input.max] : []);
    for (const value of values) {
      if (runs.length >= 256) break;
      if (value !== input.default) runs.push({ preset: 'bounds', inputs: { [name]: value } });
    }
  }
  const diagnostics = [];
  for (const { preset, inputs, variant } of runs) {
    let lookup;
    try {
      lookup = resolveParameters(effect, inputs);
      if (effect.timeline) resolveMarkerTimes(effect, lookup);
      for (const key of effect.keyframes ?? []) resolveTimelineKey(key, lookup);
      const enabled = new Map((variantCues(effect, variant) ?? []).filter(({ name }) => name).map((cue) => [cue.name, cue]));
      for (const cue of enabled.values()) {
        const dependency = cue.spawnFrom ?? (!cue.sync?.startsWith('@') && cue.sync?.split('.')[0]);
        const required = enabled.get(dependency);
        if (required && cueEnabled(cue, lookup) && !cueEnabled(required, lookup)) {
          diagnostics.push({ path, preset, inputs, line: cue.line, setting: cue.spawnFrom ? 'spawnFrom' : 'sync',
            message: `${cue.name} is enabled while ${required.name} is disabled.`, trace: lookup.trace() });
        }
      }
    } catch (error) {
      diagnostics.push({ path, preset, inputs, line: error.line, column: error.column, message: error.message, ...(lookup && { trace: lookup.trace() }) });
    }
  }
  return { path, checkedPresets: written, checkedBounds: runs.length - written, diagnostics, schema: recipeSchema(effect) };
}

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().filter((name) => !['line', 'lineage', 'fieldOrigins', 'component'].includes(name))
    .map((name) => [name, ordered(value[name])]));
}

export function compareRecipes(first, second, { scene, inputs, variant, spriteClips, assets, rate = 8000 } = {}) {
  const build = (effect) => planTimeline(effect, scene, inputs, { variant, spriteClips });
  const a = build(first), b = build(second);
  const compare = (left, right) => JSON.stringify(ordered(left)) === JSON.stringify(ordered(right));
  const events = compare(a.events, b.events) && compare(a.markers, b.markers);
  const cuts = [...new Set([0, ...a.events.flatMap(({ time, lifetime }) => [time, time + lifetime / 2]), a.duration - .01])];
  const frames = cuts.every((time) => compare(visibilityAt(a, time).visible, visibilityAt(b, time).visible));
  const left = mixTimelineChannels(a, rate, assets), right = mixTimelineChannels(b, rate, assets);
  const same = (x, y) => x?.length === y?.length && (!x || x.every((sample, index) => sample === y[index]));
  return { events, frames, audio: same(left.left, right.left) && same(left.right, right.right), frameCount: cuts.length, sampleCount: left.left.length };
}
