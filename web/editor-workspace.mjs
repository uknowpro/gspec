import { convertParameter, reference, readInputValue } from '../runtime/parameters.mjs';
import { effectField, readSpecCommands } from '../runtime/spec.mjs';
import { offsetAt, writeStatementSetting } from './editor-tools.mjs';

export function dragSettings(source, row, changes, inputs) {
  const edits = new Map();
  const declarations = new Map(readSpecCommands(source).commands.filter(({ name }) => name === 'input')
    .map((command) => [command.assignments.find(({ word }) => word.startsWith('name='))?.word.slice(5), command.line]));
  for (const [field, amount] of Object.entries(changes)) {
    const spec = effectField(field);
    const value = Number(amount.toFixed(4));
    if (!Number.isFinite(value) || value < spec.min || value > spec.max) throw new RangeError(`${field} 값이 범위를 벗어났습니다.`);
    const match = typeof row[field] === 'string' && reference.exec(row[field]);
    if (!match) {
      edits.set(`${row.line}:${field}`, { line: row.line, field, value: value + (spec.unit ?? '') });
      continue;
    }
    const [, name, axis] = match;
    const input = inputs[name];
    const line = declarations.get(name);
    if (!line || !input || input.binding || axis && (input.type !== 'vector' || !['x', 'y'].includes(axis))) {
      throw new RangeError(`${name}은 코드에서 직접 조정하세요.`);
    }
    const slot = `${line}:default`;
    const converted = input.unit ? convertParameter({ value, unit: spec.unit }, input.unit) : value;
    const previous = edits.get(slot);
    const pair = axis && [...previous?.pair ?? input.default];
    if (axis) pair[axis === 'x' ? 0 : 1] = converted;
    if (!axis && previous && previous.value !== converted) throw new RangeError(`${name}의 두 참조는 같은 값이 필요합니다.`);
    const valid = readInputValue(input, pair || converted);
    edits.set(slot, { line, field: 'default', value: valid, pair: pair || undefined, input: name });
  }
  let text = source;
  for (const { line, field, value } of [...edits.values()].sort((a, b) => b.line - a.line)) {
    text = writeStatementSetting(text, line, field, Array.isArray(value) ? value.join(':') : String(value));
  }
  return { text, inputs: Object.fromEntries([...edits.values()].filter(({ input }) => input).map(({ input, value }) => [input, value])) };
}

export function comparisonRows(base, alternate) {
  const index = (plan) => {
    const rows = new Map();
    for (const { id, name, time, visual, audio, x, y, size, color, opacity, lifetime, gain, direction, curves, geometry } of plan.events) {
      const cue = Number(id.split(':')[0]);
      if (!rows.has(cue)) rows.set(cue, []);
      rows.get(cue).push({ name, time, visual, audio, x, y, size, color, opacity, lifetime, gain, direction, curves, geometry });
    }
    return rows;
  };
  const left = index(base), right = index(alternate);
  const result = new Map();
  for (const cue of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(cue), b = right.get(cue);
    const key = (row) => JSON.stringify(row?.map(({ curves }) => curves));
    if (JSON.stringify(a) !== JSON.stringify(b)) result.set(cue, !a ? 'added' : !b ? 'removed' : key(a) !== key(b) ? 'keys' : 'changed');
  }
  return result;
}

export const defaultEditorKeys = Object.freeze({ position: 'Alt+Shift+P', previous: 'Shift+ArrowLeft', next: 'Shift+ArrowRight', export: 'Alt+Shift+E' });

export function shortcutChord(event) {
  if (event.ctrlKey || event.metaKey || !(event.altKey || event.shiftKey) || !/^(?:[a-z]|Arrow(?:Left|Right|Up|Down))$/i.test(event.key)) return '';
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return (event.altKey ? 'Alt+' : '') + (event.shiftKey ? 'Shift+' : '') + key;
}

export function validateEditorKeys(values) {
  const entries = Object.keys(defaultEditorKeys).map((name) => [name, String(values[name] ?? '').trim()]);
  for (const [, chord] of entries) {
    if (!/^(?:Alt\+Shift\+[A-Z]|Shift\+Arrow(?:Left|Right|Up|Down)|Alt\+Shift\+Arrow(?:Left|Right|Up|Down))$/.test(chord)) {
      throw new RangeError('Shift+방향키 또는 Alt+Shift+문자·방향키를 입력하세요.');
    }
  }
  if (new Set(entries.map(([, chord]) => chord)).size !== entries.length) throw new RangeError('같은 단축키를 여러 작업에 지정할 수 없습니다.');
  return Object.fromEntries(entries);
}

export function previewInterval(start, end, context, duration) {
  if (![start, end, context, duration].every(Number.isFinite) || start < 0 || end > duration || end <= start || context < 0) {
    throw new RangeError('재생 범위와 앞뒤 여유 시간을 확인하세요.');
  }
  return { lo: Math.max(0, start - context), hi: Math.min(duration, end + context) };
}

export function sourceFix(text, diagnostic) {
  if (!diagnostic) return undefined;
  const correction = /Did you mean ([a-z][\w-]*)\?/i.exec(diagnostic?.message ?? '')?.[1];
  const start = offsetAt(text, diagnostic?.line, diagnostic?.column);
  if (correction) {
    const word = /^[a-z][\w-]*/i.exec(text.slice(start))?.[0];
    if (word && word !== correction) return { start, end: start + word.length, before: word, after: correction };
  }
  if (diagnostic?.message === 'Close the effect block with }.') return { start: text.length, end: text.length, before: '', after: '\n}\n' };
}

function assignmentsOf(text) {
  const { commands } = readSpecCommands(text);
  const occurrence = new Map();
  return new Map(commands.map((command) => {
    const values = new Map(command.assignments.map(({ word }) => [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)]));
    const label = [command.name, values.get('name'), values.get('motion'), values.get('cue'), values.get('property'), values.get('channel')].filter(Boolean).join(' / ');
    const next = (occurrence.get(label) ?? 0) + 1;
    occurrence.set(label, next);
    return [`${label} #${next}`, { values, line: command.line }];
  }));
}

export function reconcileSource(base, draft, disk, choices = new Map()) {
  if (draft === base) return { text: disk, edits: [] };
  if (disk === base || disk === draft) return { text: draft, edits: [] };
  let views;
  try { views = [base, draft, disk].map(assignmentsOf); }
  catch { return { edits: [], manual: true }; }
  const [original, local, external] = views;
  const structure = [...original.keys()].join('\u0000');
  if ([local, external].some((view) => [...view.keys()].join('\u0000') !== structure)) return { edits: [], manual: true };
  const edits = [];
  for (const [name, { values }] of original) {
    const { values: ours } = local.get(name);
    const { values: theirs, line } = external.get(name);
    for (const key of new Set([...values.keys(), ...ours.keys(), ...theirs.keys()])) {
      const saved = values.get(key), draftValue = ours.get(key), diskValue = theirs.get(key);
      if (draftValue === saved || draftValue === diskValue) continue;
      if (draftValue === undefined || diskValue === undefined && saved !== undefined) return { edits, manual: true };
      const conflict = diskValue !== saved;
      edits.push({ id: `${name}.${key}`, line, key, saved, draft: draftValue, disk: diskValue, conflict });
    }
  }
  let text = disk;
  for (const { id, line, key, draft: value, conflict } of [...edits].sort((a, b) => b.line - a.line)) {
    if (!conflict || choices.get(id) === 'draft') text = writeStatementSetting(text, line, key, value);
  }
  return { text, edits, unresolved: edits.some(({ id, conflict }) => conflict && !choices.has(id)) };
}
