export const statementNames = ['gspec', 'effect', 'pulse', 'sound', 'cinematic', 'storm', 'timeline', 'input', 'derive', 'cue', 'variant', 'preset', 'key', 'impact', 'marker', 'motion', 'pose', 'flight', 'joint', 'zone', 'clock', 'bus', 'machine', 'state', 'transition', 'camera', 'segment'];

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
  const option = statementNames.find((name) => name !== word && name.startsWith(word));
  return option ? { start, end: cursor, value: `${option} ` } : null;
}

export function setFirstColor(text, color) {
  if (!/^#[\da-f]{6}$/i.test(color)) return text;
  return text.replace(/(^[ \t]*[^/\n]*?\bcolor=)#[\da-f]{6}\b/im, `$1${color}`);
}

export function writeStatementSetting(source, line, key, value) {
  const lines = source.split('\n');
  const start = line - 1;
  if (start < 0 || start >= lines.length || !/^\w+$/.test(key) || !/^[^\s=]+$/.test(value)) return source;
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
  const close = /^[ \t]*}/m.exec(source);
  if (!close || /[\r\n{}]/.test(statement)) return source;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  return source.slice(0, close.index) + '  ' + statement + newline + source.slice(close.index);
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
