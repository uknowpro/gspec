import { readPackBlocks } from '../runtime/pack.mjs';
import { sourceRows } from '../runtime/spec-structure.mjs';

export function replacePackField(source, line, field, value) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(/\r?\n/);
  const rows = sourceRows(source).filter(({ number }) => number >= line);
  if (rows[0]?.number !== line || !rows[0].text.trimEnd().endsWith('{')) throw new RangeError('Could not find the selected block.');
  const indent = /^\s*/.exec(rows[0].text)[0] + '  ';
  for (const row of rows.slice(1)) {
    const text = row.text.trim();
    if (text === '}' || text.endsWith('{')) break;
    if (!text.startsWith(field) || text.slice(field.length).trimStart()[0] !== '=') continue;
    if (value === undefined) lines.splice(row.number - 1, 1);
    else {
      const old = lines[row.number - 1];
      const prefix = /^(\s*\w+\s*=\s*)/.exec(old)[0];
      lines[row.number - 1] = prefix + value + old.slice(row.text.length);
    }
    return lines.join(newline);
  }
  if (value !== undefined) lines.splice(line, 0, indent + field + ' = ' + value);
  return lines.join(newline);
}

export function batchPackMetadata(source, names, fields) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const selections = [...new Set(names)];
  if (!sourceRows(source).some(({ text }) => /^pack\s/i.test(text.trim())))
    throw new RangeError('Metadata editing is available inside a pack.');
  for (const name of selections) {
    const current = readPackBlocks(source);
    const target = current.blocks.find((item) => item.name === name && !['preset', 'meta', 'export'].includes(item.type));
    if (!target) throw new RangeError('No pack asset named ' + name + '.');
    const existing = current.blocks.find((item) => item.name === name && item.type === 'meta');
    const metadata = { ...fields };
    if (['texture', 'sprite', 'mask'].includes(target.type)) {
      for (const key of ['width', 'height']) if (metadata[key] !== undefined) {
        if (metadata[key] !== null) source = replacePackField(source, target.line, key, metadata[key].replace(/px$/, ''));
        delete metadata[key];
      }
    }
    if (existing) {
      for (const [key, value] of Object.entries(metadata)) {
        const currentLine = readPackBlocks(source).blocks.find((item) => item.name === name && item.type === 'meta').line;
        source = replacePackField(source, currentLine, key, value ?? undefined);
      }
    } else {
      const entries = Object.entries(metadata).filter(([, value]) => value !== null);
      if (!entries.length) continue;
      const code = ['  meta "' + name + '" {', ...entries.map(([key, value]) => '    ' + key + ' = ' + value), '  }'];
      const lines = source.split(/\r?\n/);
      const index = readPackBlocks(source).end - 1;
      lines.splice(index, 0, ...code);
      source = lines.join(newline);
    }
  }
  return source;
}
