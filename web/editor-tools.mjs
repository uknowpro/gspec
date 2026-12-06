import { readSpecCommands } from '../runtime/spec.mjs';
import { sourceRows } from '../runtime/spec-structure.mjs';

export const statementNames = ['gspec', 'effect', 'pulse', 'sound', 'cinematic', 'storm', 'timeline', 'input', 'derive', 'require', 'template', 'use', 'cue', 'variant', 'preset', 'key', 'impact', 'marker', 'motion', 'pose', 'root', 'phase', 'field', 'motionmark', 'flight', 'joint', 'zone', 'clock', 'bus', 'machine', 'state', 'transition', 'camera', 'segment'];
export const sectionNames = ['timing', 'placement', 'visual', 'audio', 'particles', 'mask', 'envelope', 'sample'];

export function offsetAt(text, line, column) {
  const lines = text.split('\n');
  const row = Math.max(0, Math.min(lines.length - 1, line - 1));
  return lines.slice(0, row).reduce((offset, value) => offset + value.length + 1, 0)
    + Math.max(0, Math.min(column - 1, lines[row].length));
}

export function completionAt(text, cursor) {
  const word = /[a-z]*$/i.exec(text.slice(0, cursor))[0];
  const start = cursor - word.length;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  if (!word || text.slice(lineStart, start).trim()) return null;
  const option = [...statementNames, ...sectionNames].find((name) => name !== word && name.startsWith(word));
  return option ? { start, end: cursor, value: `${option} ` } : null;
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
      const { start: from, end, quoted } = assignment.source;
      const next = quoted && !value.startsWith('"') ? '"' + value + '"' : value;
      lines[index] = lines[index].slice(0, from) + next + lines[index].slice(end);
    } else {
      const location = command.block.sections.findLast(({ keys }) => keys.includes(key))?.line ?? command.line;
      const indentation = /^\s*/.exec(lines[location - 1])[0];
      lines.splice(location, 0, indentation + '  ' + key + ' = ' + value + (source.includes('\r\n') ? '\r' : ''));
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
  return source.slice(0, close.index) + '  ' + statement + newline + source.slice(close.index);
}

export function formatStructuredSource(source) {
  const { commands } = readSpecCommands(source);
  if (!commands.some(({ block }) => block)) return source;
  const lines = source.split(/\r?\n/);
  const rows = new Map(sourceRows(source).map(({ number, text }) => [number, text.trim()]));
  const groups = [];
  let depth = 0;
  let pending = [];
  for (let index = 0; index < lines.length; index++) {
    const statement = rows.get(index + 1);
    const text = lines[index].trim();
    const assignment = statement && depth > 1 && /^(\w+)\s*=\s*(.+)$/.exec(text);
    if (assignment) {
      pending.push({ index, depth, key: assignment[1], value: assignment[2] });
      continue;
    }
    if (pending.length) groups.push(pending);
    pending = [];
    if (statement === '}') depth--;
    if (text && (depth > 1 || statement === '}' || statement?.endsWith('{'))) lines[index] = '  '.repeat(depth) + text;
    if (statement?.endsWith('{')) depth++;
  }
  for (const group of groups) {
    const width = Math.max(...group.map(({ key }) => key.length));
    for (const { index, depth, key, value } of group) lines[index] = '  '.repeat(depth) + key.padEnd(width) + ' = ' + value;
  }
  return lines.join(source.includes('\r\n') ? '\r\n' : '\n');
}

export function editSelectedCues(text, rows, field, amount, { relative = false } = {}) {
  if (!rows.length || rows.some((row) => row.component)) throw new RangeError('직접 작성한 레이어를 선택하세요.');
  const moving = relative && field.key === 'at' ? new Set(rows.map(({ name }) => name).filter(Boolean)) : undefined;
  for (const row of [...rows].sort((a, b) => b.line - a.line)) {
    const parent = row.spawnFrom ?? (row.sync && !row.sync.startsWith('@') ? row.sync.split('.')[0] : undefined);
    if (moving?.has(parent)) continue;
    const key = relative && field.key === 'at' && row.sync ? 'offset' : field.key;
    const current = row[key] ?? (key === 'offset' ? 0 : undefined);
    if (typeof current === 'string' && current.startsWith('$') || relative && !Number.isFinite(current)) {
      throw new RangeError('입력에 연결된 값은 파라미터에서 조절하세요.');
    }
    const value = Math.round((relative ? current + amount : amount) * 1e6) / 1e6;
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

export function retimeCues(text, rows, factor, origin, duration) {
  if (!rows.length || !Number.isFinite(origin) || !Number.isFinite(factor) || factor < 0.1 || factor > 10) {
    throw new RangeError('Choose authored cues and a scale from 0.1 to 10.');
  }
  const write = (row, field, number) => {
    if (!Number.isFinite(number)) throw new RangeError('Edit linked inputs before retiming.');
    text = writeStatementSetting(text, row.line, field, `${Number(number.toFixed(6))}ms`);
  };
  for (const row of [...rows].sort((a, b) => b.line - a.line)) {
    if (row.component || row.field || row.onState || row.onPhase) throw new RangeError('Select cues on the main timeline.');
    if (row.sync) write(row, 'offset', (row.offset ?? 0) * factor);
    else {
      const at = origin + (row.at - origin) * factor;
      if (at < 0 || at >= duration) throw new RangeError('Retimed cue falls outside the timeline.');
      write(row, 'at', at);
    }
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

export function snapPlayhead(seconds, duration, { frame = false, markerTimes = [] } = {}) {
  let nearest;
  let distance = 0.02;
  for (const time of markerTimes) {
    const difference = Math.abs(time - seconds);
    if (difference < distance) {
      nearest = time;
      distance = difference;
    }
  }
  const position = nearest ?? (frame ? Math.round(seconds * 60) / 60 : seconds);
  return Math.min(duration, Math.max(0, position));
}
