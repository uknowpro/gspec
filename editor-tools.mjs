export const statementNames = ['gspec', 'effect', 'pulse', 'sound', 'cinematic', 'storm', 'timeline', 'input', 'cue'];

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

export function stepFrame(seconds, direction, duration, fps = 60) {
  const frame = Math.round(seconds * fps) + direction;
  return Math.min(duration, Math.max(0, frame / fps));
}
