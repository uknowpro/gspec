import { effectBlockFields, effectField, effectSections, effectStatements, readSpecCommands, specScopes } from '../runtime/spec.mjs';
import { authoredStatement, formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { formatPackBlocks } from '../runtime/pack.mjs';
import { sourceRows } from '../runtime/spec-structure.mjs';

export const statementNames = ['gspec', 'pack', 'effect', ...effectStatements];
export const sectionNames = effectSections;

function blockContext(text, cursor) {
  const stack = [];
  const current = text.slice(0, cursor).split('\n').length;
  for (const { number, endLine, text: code } of sourceRows(text)) {
    if (number >= current) break;
    if (endLine >= current) return null;
    if (code.trim() === '}') stack.pop();
    else {
      const heading = /^\s*([a-z]\w*)\b[^={]*\{\s*$/i.exec(code);
      if (heading) stack.push(heading[1]);
    }
  }
  return stack;
}

export function sourceContext(text, cursor) {
  return blockContext(text, cursor) ?? [];
}

export function formatEffectSelection(source, start, end) {
  const from = source.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const next = source.indexOf('\n', Math.max(start, end - 1));
  const to = next < 0 ? source.length : next + 1;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const stack = sourceContext(source, from);
  const owner = stack.at(-1);
  const selection = source.slice(from, to);
  let block;
  if (owner === 'pack') {
    const wrapped = 'pack "selection" {' + newline + selection.trimEnd() + newline + '}';
    block = formatPackBlocks(wrapped).split(/\r?\n/).slice(1, -1).join(newline);
  } else if (['effect', 'sound', 'motion'].includes(owner) && stack.length === (stack[0] === 'pack' ? 2 : 1)) {
    const wrapped = 'effect "selection" {' + newline + selection.trimEnd() + newline + '}';
    block = formatEffectBlocks(wrapped).split(/\r?\n/).slice(3, -2).map((line) =>
      line && stack.length > 1 ? '  ' + line : line).join(newline);
  } else {
    const statements = sourceRows(selection);
    if (!owner || !statements.length || statements.some(({ text, endLine }) => endLine || !/^\s*\w+\s*=/.test(text))) {
      throw new RangeError('완전한 블록 또는 같은 구역의 속성 줄을 선택하세요.');
    }
    const keys = statements.map(({ text }) => /^\s*(\w+)\s*=/.exec(text)[1]);
    const width = Math.max(...keys.map((key) => key.length));
    block = selection.trimEnd().split(/\r?\n/).map((line) => line.replace(/^(\s*)(\w+)\s*=\s*/,
      (_, before, key) => before + key.padEnd(width) + ' = ')).join(newline);
  }
  return source.slice(0, from) + block + newline + source.slice(to);
}

export function offsetAt(text, line, column) {
  const lines = text.split('\n');
  const row = Math.max(0, Math.min(lines.length - 1, line - 1));
  return lines.slice(0, row).reduce((offset, value) => offset + value.length + 1, 0)
    + Math.max(0, Math.min(column - 1, lines[row].replace(/\r$/, '').length));
}

export function diagnosticEndColumn(text, { line, column, endColumn = column }) {
  if (endColumn > column) return endColumn;
  const start = offsetAt(text, line, column);
  const token = /^[^\s=,[\]{}]+/.exec(text.slice(start))?.[0];
  return column + (token?.length ?? 0);
}

export function spriteReferenceAt(text, cursor) {
  const { commands } = readSpecCommands(text);
  for (const { assignments } of commands) for (const entry of assignments) {
    const match = /^(?:character|sprite|maskWith|areaStencil)=((?:sprites|sprite-samples)\/[a-z][\w-]{0,63}\.sprite\.json)$/i.exec(entry.word);
    if (!match || !entry.source) continue;
    const start = offsetAt(text, entry.line, entry.source.start + 1);
    const end = offsetAt(text, entry.line, entry.source.end + 1);
    if (cursor >= start && cursor <= end) return match[1];
  }
}

export function completionAt(text, cursor) {
  const word = /[a-z][\w-]*$/i.exec(text.slice(0, cursor))?.[0] ?? '';
  const start = cursor - word.length;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  if (!word) return null;
  const prefix = text.slice(lineStart, start);
  const setting = /^\s*(\w+)\s*=\s*$/.exec(prefix);
  if (!setting && prefix.trim()) return null;
  const stack = blockContext(text, cursor);
  if (!stack) return null;
  const suffix = /^[\w-]*/.exec(text.slice(cursor))[0];
  const end = cursor + suffix.length;
  if (/^[ \t]*(?:=|\{)/.test(text.slice(end))) return null;
  const owner = stack.at(-1);
  const context = owner && owner !== 'effect' && owner !== 'pack' ? effectBlockFields(owner, stack.at(-2)) : undefined;
  if (setting) {
    const [, key] = setting;
    const option = context?.keys.includes(key) && effectField(key, owner).choices?.find((value) => value !== word && value.startsWith(word));
    return option ? { start, end, value: option } : null;
  }
  const children = context?.children ?? statementNames;
  const option = children.find((name) => name !== word && name.startsWith(word));
  if (option) return { start, end, value: option + ' ' };
  const field = context?.keys.find((key) => key.startsWith(word));
  return field ? { start, end, value: field + ' = ' } : null;
}

export function indentSource(text, start, end, outdent) {
  const first = text.slice(0, start).lastIndexOf('\n') + 1;
  const next = text.indexOf('\n', Math.max(start, end - 1));
  const last = next === -1 ? text.length : next;
  if (start === end && !outdent) return { from: start, to: start, value: '  ', start: start + 2, end: end + 2 };
  const lines = text.slice(first, last).split('\n');
  const revised = lines.map((line) => outdent ? line.replace(/^(?:\t| {1,2})/, '') : '  ' + line);
  const value = revised.join('\n');
  const firstShift = revised[0].length - lines[0].length;
  const lastStart = first + value.length - revised.at(-1).length;
  return { from: first, to: last, value, start: Math.max(first, start + firstShift),
    end: Math.max(lastStart, end + value.length - (last - first)) };
}

export function setFirstColor(text, color) {
  if (!/^#[\da-f]{6}$/i.test(color)) return text;
  return text.replace(/(^[ \t]*[^/\n]*?\bcolor[ \t]*=[ \t]*"?)#[\da-f]{6}\b/im, (_, prefix) => prefix + color);
}

export function writeStatementSetting(source, line, key, value) {
  const lines = source.split('\n');
  const start = line - 1;
  if (start < 0 || start >= lines.length || !/^\w+$/.test(key) || !/^[^\s=]+$/.test(value)) return source;
  if (/\{\s*(?:\/\/.*)?$/.test(lines[start].trimEnd())) {
    let command;
    try { command = readSpecCommands(source).commands.find((entry) => entry.line === line && entry.block); }
    catch { return source; }
    if (!command) return source;
    const assignment = command.assignments.find(({ word }) => word.startsWith(key + '='));
    if (assignment) {
      if (!assignment.source) return source;
      const index = assignment.line - 1;
      const { start: from, end, endLine = index + 1, quoted } = assignment.source;
      const next = quoted && !value.startsWith('"') ? JSON.stringify(value) : value;
      lines.splice(index, endLine - index, lines[index].slice(0, from) + next + lines[endLine - 1].slice(end));
    } else {
      const section = command.block.sections.findLast(({ keys }) => keys.includes(key));
      const group = !section && ['cue', 'variant'].includes(command.name)
        && Object.entries(specScopes.cue).find(([, keys]) => keys.includes(key))?.[0];
      const location = section?.line ?? command.line;
      const indentation = /^\s*/.exec(lines[location - 1])[0];
      const ending = source.includes('\r\n') ? '\r' : '';
      if (group) lines.splice(location, 0, indentation + '  ' + group + ' {' + ending,
        indentation + '    ' + key + ' = ' + value + ending, indentation + '  }' + ending);
      else lines.splice(location, 0, indentation + '  ' + key + ' = ' + value + ending);
    }
    return lines.join('\n');
  }
  const pattern = new RegExp(`(^|\\s)${key}=[^\\s]+`);
  for (let index = start; index < lines.length; index++) {
    const raw = lines[index];
    const comment = /(^|[ \t])\/\//.exec(raw);
    const code = comment ? raw.slice(0, comment.index) : raw;
    if (index > start && code.trim() && !/^\s*\w+=/.test(code)) break;
    if (pattern.test(code)) {
      lines[index] = code.replace(pattern, (_, prefix) => `${prefix}${key}=${value}`) + raw.slice(code.length);
      return lines.join('\n');
    }
  }
  const head = lines[start];
  const comment = /[ \t]\/\//.exec(head);
  const trimmed = (comment ? head.slice(0, comment.index) : head).trimEnd();
  lines[start] = `${trimmed} ${key}=${value}${head.slice(trimmed.length)}`;
  return lines.join('\n');
}

export function insertStatement(source, statement) {
  const close = [...source.matchAll(/^[ \t]*}[ \t]*(?:\/\/[^\r\n]*)?(?=\r?$)/gm)].at(-1);
  if (!close || /[\r\n{}]/.test(statement)) return source;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const entry = readSpecCommands('effect "new_block" {\n' + statement + '\n}').commands[0];
  const insertBefore = (offset, rows) => source.slice(0, offset) + newline + rows.join(newline) + newline + source.slice(offset);
  if (['key', 'segment'].includes(entry.name)) {
    const owner = entry.assignments.find(({ word }) => word.startsWith('cue='));
    const cue = owner && readSpecCommands(source).commands.find((command) => command.name === 'cue' && command.block
      && command.assignments.some(({ word }) => word === 'name=' + owner.word.slice(4)));
    if (cue) {
      const body = entry.name + ' ' + entry.assignments.filter((item) => item !== owner).map(({ word }) => word).join(' ');
      const offset = offsetAt(source, cue.block.end, 1);
      return insertBefore(offset, authoredStatement(body, 2));
    }
  }
  if (entry.name === 'variant') {
    const name = entry.assignments.find(({ word }) => word.startsWith('name=')).word;
    const variant = readSpecCommands(source).commands.find((command) => command.name === 'variant' && command.block?.variant
      && command.assignments.some(({ word }) => word === name));
    if (variant) return insertBefore(offsetAt(source, variant.block.variant.end, 1), authoredStatement(statement, 1).slice(1, -1));
  }
  if (entry.name === 'outfit') {
    const actor = readSpecCommands(source).commands.find((command) => command.name === 'actor' && command.block);
    if (actor) return insertBefore(offsetAt(source, actor.block.end, 1), authoredStatement(statement, 2));
  }
  return insertBefore(close.index, authoredStatement(statement, 1));
}

export function editSelectedCues(text, rows, field, amount, { relative = false, ratio = false } = {}) {
  if (!rows.length || rows.some((row) => row.component)) throw new RangeError('직접 작성한 레이어를 선택하세요.');
  const moving = relative && field.key === 'at' ? new Set(rows.map(({ name }) => name).filter(Boolean)) : undefined;
  if (ratio && field.key === 'at') throw new RangeError('시간 비율은 타임라인 재배치에서 조절하세요.');
  for (const row of [...rows].sort((a, b) => b.line - a.line)) {
    const parent = row.spawnFrom ?? (row.sync && !row.sync.startsWith('@') ? row.sync.split('.')[0] : undefined);
    if (moving?.has(parent)) continue;
    const key = relative && field.key === 'at' && row.sync ? 'offset' : field.key;
    const current = row[key] ?? (key === 'offset' ? 0 : undefined);
    if (typeof current === 'string' && current.startsWith('$') || (relative || ratio) && !Number.isFinite(current)) {
      throw new RangeError('입력에 연결된 값은 파라미터에서 조절하세요.');
    }
    const value = Math.round((ratio ? current * amount / 100 : relative ? current + amount : amount) * 1e6) / 1e6;
    const range = key === 'offset' ? [-120000, 120000] : [field.min, field.max];
    if (!Number.isFinite(value) || value < range[0] || value > range[1] || field.integer && !Number.isInteger(value)) {
      throw new RangeError(`${key}는 ${range[0]}–${range[1]}${field.unit ?? ''} 범위여야 합니다.`);
    }
    text = writeStatementSetting(text, row.line, key, `${value}${field.unit ?? ''}`);
  }
  return text;
}

export function moveSharedMarkers(text, effect, cues, delta) {
  if (!cues.length || cues.some(({ sync }) => !sync)) throw new RangeError('마커에 연결된 레이어를 선택하세요.');
  const markers = new Set(cues.map(({ sync, component }) => component?.sync ?? sync));
  if (markers.has(effect.flight?.land)) throw new RangeError('착탄 마커는 궤적, 속도 및 게임 이벤트로 이동합니다.');
  const rows = effect.markers.filter(({ name }) => markers.has('@' + name));
  return editSelectedCues(text, rows, { key: 'at', unit: 'ms', min: 0, max: effect.timeline.length - 0.001 }, delta, { relative: true });
}

export function retimeCues(text, rows, factor, origin, duration, { markers = [] } = {}) {
  if (!rows.length || !Number.isFinite(origin) || !Number.isFinite(factor) || factor < 0.1 || factor > 10) {
    throw new RangeError('Choose authored cues and a scale from 0.1 to 10.');
  }
  const write = (row, field, number) => {
    if (!Number.isFinite(number)) throw new RangeError('Edit linked inputs before retiming.');
    text = writeStatementSetting(text, row.line, field, `${Number(number.toFixed(6))}ms`);
  };
  const shared = new Set(markers.map(({ name }) => '@' + name));
  for (const row of [...rows, ...markers].sort((a, b) => b.line - a.line)) {
    if (row.component || row.field || row.onState || row.onPhase) throw new RangeError('Select cues on the main timeline.');
    if (row.sync) write(row, 'offset', (row.offset ?? 0) * factor);
    else {
      const at = origin + (row.at - origin) * factor;
      if (at < 0 || at >= duration) throw new RangeError('Retimed cue falls outside the timeline.');
      write(row, 'at', at);
    }
    if (shared.has('@' + row.name) && row.lifetime == null) continue;
    write(row, 'lifetime', row.lifetime * factor);
    if (row.every) write(row, 'every', row.every * factor);
    if (row.delay) write(row, 'delay', row.delay * factor);
  }
  return text;
}

export function stepFrame(seconds, direction, duration, fps = 60) {
  const frame = Math.round(seconds * fps) + direction;
  return Math.min(duration, Math.max(0, frame / fps));
}

export function snapPlayhead(seconds, duration, { frame = false, fps = 60, markerTimes = [], audioTimes = [], tolerance = 0.02 } = {}) {
  let nearest;
  let distance = tolerance;
  for (const times of [markerTimes, audioTimes]) {
    let groupChoice;
    for (const time of times) {
      const difference = Math.abs(time - seconds);
      if (difference < distance - 1e-9 || groupChoice !== undefined && Math.abs(difference - distance) <= 1e-9 && time < groupChoice) {
        groupChoice = time;
        distance = difference;
      }
    }
    nearest = groupChoice ?? nearest;
  }
  const position = nearest ?? (frame ? Math.round(seconds * fps) / fps : seconds);
  return Math.min(duration, Math.max(0, position));
}
