import { sourceRows } from '../runtime/spec-structure.mjs';
import { readSpecCommands } from '../runtime/spec.mjs';
import { componentImports } from '../runtime/components.mjs';

export function sourceOutline(source) {
  const stack = [];
  const nodes = [];
  const counts = new Map();
  for (const { number, text, endLine } of sourceRows(source)) {
    if (endLine) continue;
    const value = text.trim();
    if (value === '}') {
      const block = stack.pop();
      if (block) block.end = number;
      continue;
    }
    const match = /^(\w+)(?:\s+"?([a-z][\w-]*)"?)?\s*\{$/i.exec(value);
    if (!match) continue;
    const [, type, name] = match;
    const path = (stack.at(-1)?.id ?? '') + '/' + type + (name ? ':' + name : '');
    const occurrence = counts.get(path) ?? 0;
    counts.set(path, occurrence + 1);
    const block = { id: path + ':' + occurrence, type, name, start: number, depth: stack.length };
    stack.push(block);
    nodes.push(block);
  }
  return nodes;
}

export function foldedSource(source, blocks, folded) {
  const rows = source.split(/\r?\n/);
  const closed = blocks.filter(({ id, end }) => folded.has(id) && end);
  const result = [];
  let line = 1;
  for (const { start, end } of closed) {
    if (start < line) continue;
    result.push(...rows.slice(line - 1, start - 1), rows[start - 1].replace(/\{\s*(?:\/\/.*)?$/, '{ … }'));
    line = end + 1;
  }
  return [...result, ...rows.slice(line - 1)].join('\n');
}

const declarations = new Set(['input', 'derive', 'marker', 'cue', 'motion', 'state', 'field', 'preset', 'outfit']);
const propertyKinds = new Map([
  ['motion', 'motion'], ['spawnFrom', 'cue'], ['cue', 'cue'], ['fromState', 'state'], ['toState', 'state'],
  ['onState', 'state'], ['initial', 'state'], ['field', 'field'], ['extends', 'preset'],
]);
const namedReference = /([@$]|(?:input|derived|marker)\.)([a-z][\w-]*)/gi;

function wordsFor(source) {
  try { return readSpecCommands(source).commands; } catch { return []; }
}

function valueSpan(row) {
  const equal = row.word.indexOf('=');
  const start = row.source?.start ?? row.column + equal;
  const value = row.word.slice(equal + 1);
  return { key: row.word.slice(0, equal), start, value,
    end: row.source?.end ?? start + value.length, line: row.line };
}

export function effectSymbols(source) {
  const rows = source.split(/\r?\n/);
  const commands = wordsFor(source);
  const definitions = new Map();
  const uses = [];
  for (const command of commands) {
    for (const row of command.assignments) {
      if (!row.source && row.line < command.line) continue;
      const span = valueSpan(row);
      const { key, line, start, end, value } = span;
      if (!rows[line - 1]) continue;
      if (key === 'exportMarkers') {
        const last = row.source?.endLine ?? line;
        for (const candidate of value.split(',')) for (let number = line; number <= last; number++) {
          const from = number === line ? start : 0;
          const to = number === last ? end : rows[number - 1].length;
          const content = rows[number - 1].slice(from, to).split(/\/\/|^\s*#/)[0];
          for (const match of content.matchAll(/[a-z][\w-]*/gi)) if (match[0] === candidate) {
            const column = from + match.index;
            uses.push({ kinds: ['marker'], name: candidate, line: number, start: column, end: column + candidate.length });
          }
        }
        continue;
      }
      if (row.source?.endLine !== undefined) continue;
      const raw = rows[line - 1].slice(start, end);
      if (command.name !== 'variant' && key === 'name' && declarations.has(command.name)
          && (row.source || raw.trim().replace(/^"|"$/g, '') === value)) {
        const offset = raw.startsWith('"') ? 1 : 0;
        const id = command.name + ':' + value;
        definitions.set(id, { id, kind: command.name, name: value, line, start: start + offset, end: start + offset + value.length });
        continue;
      }
      if (['label', 'description', 'text', 'path', 'sprite', 'sample', 'as'].includes(key)) continue;
      for (const match of raw.matchAll(namedReference)) {
        const [, prefix, name] = match;
        const kinds = prefix === '@' || prefix === 'marker.' ? ['marker'] : ['input', 'derive'];
        const column = start + match.index + prefix.length;
        uses.push({ kinds, name, line, start: column, end: column + name.length });
      }
      const kind = key === 'extends' && command.name === 'outfit' ? 'outfit' : propertyKinds.get(key);
      const name = kind && /^[a-z][\w-]*$/i.test(value) ? value : undefined;
      if (name && raw.trim().replace(/^"|"$/g, '') === name && !(key === 'initial' && command.name !== 'machine')) {
        const offset = raw.startsWith('"') ? 1 : 0;
        uses.push({ kinds: [kind], name, line, start: start + offset, end: start + offset + name.length });
      }
    }
  }
  const usages = new Map();
  for (const { kinds, ...use } of uses) for (const kind of kinds) {
    const id = kind + ':' + use.name;
    if (!definitions.has(id)) continue;
    if (!usages.has(id)) usages.set(id, []);
    usages.get(id).push(use);
  }
  return { definitions, usages };
}

export function symbolAt(source, cursor, symbols = effectSymbols(source)) {
  const prefix = source.slice(0, cursor);
  const line = prefix.split('\n').length;
  const column = prefix.length - prefix.lastIndexOf('\n') - 1;
  const { definitions, usages } = symbols;
  const matches = (row) => row.line === line && row.start <= column && column <= row.end;
  for (const [id, definition] of definitions) {
    const references = usages.get(id) ?? [];
    if (matches(definition) || references.some(matches)) return { ...definition, references };
  }
}

export function renameEffectSymbol(source, symbol, name) {
  if (!/^[a-z][\w-]*$/i.test(name)) throw new RangeError('영문으로 시작하는 식별자 이름을 입력하세요.');
  if (name === symbol.name) return source;
  const { definitions } = effectSymbols(source);
  const conflict = [symbol.kind, ...(['input', 'derive'].includes(symbol.kind) ? ['input', 'derive'] : [])];
  if (conflict.some((kind) => definitions.has(kind + ':' + name))) throw new RangeError('같은 이름의 선언이 있습니다.');
  const rows = source.split('\n');
  const edits = [symbol, ...symbol.references].sort((a, b) => b.line - a.line || b.start - a.start);
  for (const { line, start, end } of edits) {
    const row = rows[line - 1];
    rows[line - 1] = row.slice(0, start) + name + row.slice(end);
  }
  return rows.join('\n');
}

export function renameComponentMarkerReferences(source, path, previous, next) {
  let imports;
  try { imports = componentImports(source); } catch { return source; }
  const aliases = imports.filter((entry) => entry.path === path).map(({ alias }) => alias);
  if (!aliases.length) return source;
  const names = new Set(aliases.map((alias) => alias + '_' + previous));
  const lines = source.split('\n');
  const refs = wordsFor(source).flatMap(({ assignments }) => assignments.map(valueSpan))
    .filter(({ key, value }) => ['sync', 'launch', 'land'].includes(key) && value.startsWith('@') && names.has(value.slice(1)))
    .sort((a, b) => b.line - a.line || b.start - a.start);
  for (const { line, start, end } of refs) {
    const raw = lines[line - 1];
    const reference = raw.slice(start, end);
    const quote = reference.endsWith('"') ? '"' : '';
    const changed = reference.slice(0, reference.length - quote.length - previous.length) + next + quote;
    lines[line - 1] = raw.slice(0, start) + changed + raw.slice(end);
  }
  return lines.join('\n');
}

export function sourceBlockEdit(source, cursor, action) {
  const rows = source.split('\n');
  const row = source.slice(0, cursor).split('\n').length;
  const blocks = sourceOutline(source).filter(({ end }) => end);
  const selected = blocks.findLast(({ start, end, depth }) => depth > 0 && start <= row && row <= end);
  if (!selected) return;
  const { start, end } = selected;
  if (action === 'select') {
    const before = rows.slice(0, start - 1).join('\n');
    const from = before.length + (start > 1 ? 1 : 0);
    return { source, from, to: from + rows.slice(start - 1, end).join('\n').length };
  }
  if (action === 'duplicate') {
    const copy = rows.slice(start - 1, end);
    if (selected.name) {
      let index = 2;
      while (blocks.some(({ name }) => name === selected.name + '_' + index)) index++;
      copy[0] = copy[0].replace(/^(\s*\w+\s+"?)[a-z][\w-]*/i, '$1' + selected.name + '_' + index);
    }
    rows.splice(end, 0, ...copy);
    return { source: rows.join('\n'), line: end + 1 };
  }
  const parent = selected.id.slice(0, selected.id.lastIndexOf('/'));
  const siblings = blocks.filter(({ id }) => id.slice(0, id.lastIndexOf('/')) === parent);
  const adjacent = siblings[siblings.indexOf(selected) + (action === 'up' ? -1 : 1)];
  if (!adjacent) return;
  const [first, second] = action === 'up' ? [adjacent, selected] : [selected, adjacent];
  const near = rows.slice(first.start - 1, first.end);
  const space = rows.slice(first.end, second.start - 1);
  const far = rows.slice(second.start - 1, second.end);
  rows.splice(first.start - 1, second.end - first.start + 1, ...far, ...space, ...near);
  return { source: rows.join('\n'), line: action === 'up' ? first.start : first.start + far.length + space.length };
}
