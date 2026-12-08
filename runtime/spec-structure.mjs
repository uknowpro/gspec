const identifier = /^[a-z][\w-]*$/i;
const heading = /^(\w+)((?:\s+(?:"[a-z][\w-]*"|[a-z][\w-]*))*)\s*\{$/i;
export const blockLabels = {
  input: 'name', derive: 'name', require: 'name', cue: 'name', marker: 'name', motion: 'name', preset: 'name',
  field: 'name', phase: 'name', joint: 'name', zone: 'name', motionmark: 'name', state: 'name',
  use: 'as', bus: 'audioGroup', clock: 'channel', key: 'property', pattern: 'name', clipmark: 'name', actorview: 'name', equipment: 'name', outfit: 'name',
  scene: 'name', cast: 'name', cuegroup: 'name', repeat: 'name', order: 'name',
};
const named = ['input', 'derive', 'require', 'marker', 'motion', 'preset', 'field', 'phase', 'joint', 'zone', 'motionmark', 'state', 'use', 'bus', 'clock', 'pattern', 'clipmark', 'actorview', 'equipment', 'outfit', 'scene', 'cast', 'cuegroup', 'repeat', 'order'];
export const blockChildren = {
  motion: ['pose', 'root', 'phase', 'joint', 'zone', 'motionmark', 'flight'],
  cue: ['key', 'segment'],
  cuegroup: ['cuegroup', 'cue', 'repeat'],
  repeat: ['cue'],
  actor: ['actorview', 'equipment', 'outfit'],
  machine: ['state', 'transition'],
  motionclip: ['cel', 'clipmark'],
  music: ['pattern'],
  scene: ['cast'],
};

export function closestSetting(value, candidates) {
  let best;
  let distance = value.length > 5 ? 3 : 2;
  for (const candidate of candidates) {
    if (candidate === value || Math.abs(candidate.length - value.length) >= distance) continue;
    let previous = Array.from({ length: value.length + 1 }, (_, index) => index);
    for (const [index, character] of Array.from(candidate.toLowerCase()).entries()) {
      const next = [index + 1];
      for (let column = 1; column <= value.length; column++) {
        next[column] = Math.min(next[column - 1] + 1, previous[column] + 1,
          previous[column - 1] + Number(character !== value[column - 1].toLowerCase()));
      }
      previous = next;
    }
    if (previous.at(-1) < distance) {
      best = candidate;
      distance = previous.at(-1);
    }
  }
  return best ? ' Did you mean ' + best + '?' : '';
}
const listFields = new Set(['choices', 'sampleSet', 'branches', 'duckGroups', 'areaInclude', 'areaExclude', 'overlays', 'tags', 'notes',
  'alternate', 'musicStates', 'partJoints', 'exportMarkers', 'compatibleAnchors', 'offsets', 'ordered', 'exportInputs', 'exportValues']);
const mapFields = new Map([['inputs', ','], ['wear', ','], ['swatches', ','], ['default', '/'],
  ['surfaceResponses', '/'], ['beamMaterialRules', '/']]);
const quotedFields = new Set(['value', 'default', 'min', 'max', 'choices', 'label', 'description', 'group', 'visibleWhen', 'left', 'right', 'text', 'formula']);
const expressionFields = new Set(['value', 'left', 'right', 'formula']);
const stringPattern = /"(?:\\.|[^"\\])*"/;
const comments = new RegExp(stringPattern.source + '|(^|\\s)\\/\\/.*$', 'g');
const cleanLine = (line) => /^\s*#/.test(line) ? '' : line.replace(comments, (part, comment) => comment === undefined ? part : '').trimEnd();

function collectionEnd(text, closer, start = 0) {
  const tokens = new RegExp(stringPattern.source + '|\\' + closer, 'g');
  tokens.lastIndex = start;
  for (let token; (token = tokens.exec(text));) {
    if (token[0] === closer) return token.index;
  }
  return -1;
}

export function quotedText(value) {
  return value.startsWith('"') ? JSON.parse(value) : value;
}

export function sourceRows(source) {
  const physical = source.split(/\r?\n/);
  const rows = [];
  for (let index = 0; index < physical.length; index++) {
    const number = index + 1;
    const start = /^\s*(\w+)\s*=\s*("""|\[|\{)/.exec(physical[index]);
    const text = cleanLine(physical[index]);
    if (!text.trim()) continue;
    const row = { number, text };
    rows.push(row);
    const kind = start?.[2];
    const closer = kind === '[' ? ']' : kind === '{' ? '}' : kind;
    const supported = kind === '"""' || kind === '[' && (listFields.has(start[1]) || ['default', 'min', 'max'].includes(start[1]))
      || kind === '{' && mapFields.has(start[1]);
    if (!supported) continue;
    const lines = [kind === '"""' ? physical[index].trimEnd() : text];
    let end = kind === '"""' ? lines[0].indexOf(closer, start[0].length) : collectionEnd(lines[0], closer, start[0].length);
    while (end < 0 && index + 1 < physical.length) {
      const candidate = ++index;
      const part = kind === '"""' ? physical[candidate] : cleanLine(physical[candidate]);
      lines.push(part);
      end = kind === '"""' ? part.indexOf(closer) : collectionEnd(part, closer);
    }
    if (lines.length > 1 || kind === '"""') {
      row.text = lines.join('\n');
      row.endLine = index + 1;
      row.endColumn = end < 0 ? lines.at(-1).length : end + closer.length;
      row.literal = kind === '"""';
    }
  }
  return rows;
}

export function readStructure(lines, header, commandsAllowed, scopes, SpecError) {
  const commands = [];
  let cursor = 0;
  let continuation;
  const problem = ({ number, text }, message) => new SpecError(number, message, text.search(/\S/) + 1);

  function attribute(row, match) {
    const [, key, raw] = match;
    const column = row.text.search(/\S/) + 1;
    const equals = row.text.indexOf('=', column - 1) + 1;
    const valueStart = equals + /^\s*/.exec(row.text.slice(equals))[0].length;
    const position = (offset) => {
      const preceding = row.text.slice(0, valueStart + offset);
      const lastBreak = preceding.lastIndexOf('\n');
      return [row.number + preceding.split('\n').length - 1, preceding.length - lastBreak];
    };
    const entries = (value, closer, message) => {
      if (!value.endsWith(closer)) throw new SpecError(row.number, 'Close the collection with ' + closer + '.', valueStart + 1);
      const content = value.slice(1, -1);
      const result = [];
      let start = 0;
      const add = (end) => {
        const raw = content.slice(start, end);
        const [line, column] = position(1 + start + Math.max(0, raw.search(/\S/)));
        const text = raw.trim();
        const endColumn = column + text.split('\n')[0].length;
        result.push({ text, invalid: () => new SpecError(line, message, column, endColumn) });
        start = end + 1;
      };
      for (const token of content.matchAll(new RegExp(stringPattern.source + '|,', 'g'))) {
        if (token[0] === ',') add(token.index);
      }
      if (start === 0 || content.slice(start).trim()) add(content.length);
      return result;
    };
    const readQuoted = (text, invalid) => {
      try { return quotedText(text); }
      catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        throw invalid();
      }
    };
    let value = raw;
    if (row.literal) {
      if (!quotedFields.has(key) || !value.slice(3).includes('"""')) throw problem(row, 'Use a closed multiline text setting.');
      const content = value.slice(3, value.indexOf('"""', 3)).replace(/^\n/, '').replace(/\n[ \t]*$/, '');
      const lines = content.split('\n');
      const margin = Math.min(...lines.filter((line) => line.trim()).map((line) => /^[ \t]*/.exec(line)[0].length));
      value = JSON.stringify(lines.map((line) => line.slice(margin)).join('\n'));
    }
    if (value.startsWith('[') && (listFields.has(key) || ['default', 'min', 'max'].includes(key))) {
      value = entries(value, ']', 'Use a list of comma-separated values.').map(({ text, invalid }) => {
        const entry = readQuoted(text, invalid);
        if (!/^[^\s\[\]"=,]+$/.test(entry)) throw invalid();
        return entry;
      }).join(listFields.has(key) ? ',' : ':');
    } else if (value.startsWith('{') && mapFields.has(key)) {
      const reserved = new Set();
      value = entries(value, '}', 'Use distinct name = value entries separated by commas.').map(({ text, invalid }) => {
        const pair = /^([a-z][\w-]*)\s*=\s*(\S+)$/i.exec(text);
        if (!pair || reserved.has(pair[1]) || pair[2].replace(stringPattern, '').includes('"')) throw invalid();
        const entry = readQuoted(pair[2], invalid);
        if (entry.includes(mapFields.get(key))) throw invalid();
        reserved.add(pair[1]);
        return pair[1] + ':' + entry;
      }).join(mapFields.get(key));
    } else {
      if (value.replace(new RegExp(stringPattern.source, 'g'), '').includes('"')) throw problem(row, 'Close the quoted value.');
      if (expressionFields.has(key) || !value.startsWith('"')) {
        value = value.replace(/(?<![\w.\/-])(?:input|derived)\.([a-z][\w-]*(?:\.[a-z][\w-]*)?)/gi, (_, reference) => '$' + reference);
        if (['sync', 'launch', 'land'].includes(key)) value = value.replace(/^marker\.([a-z][\w-]*)$/i, '@$1');
      }
    }
    const isQuoted = (value) => stringPattern.exec(value)?.[0] === value;
    if (isQuoted(value)) {
      if (!quotedFields.has(key)) value = quotedText(value);
    } else if (/\s/.test(value)) {
      if (!expressionFields.has(key)) throw problem(row, 'Quote text values or put each setting on its own line.');
      value = '"' + value + '"';
    }
    if (!value || (/\s/.test(value) && !isQuoted(value))) throw problem(row, 'Expected a setting value.');
    return { word: key + '=' + value, line: row.number, column, source: {
      start: valueStart, end: row.endColumn ?? valueStart + raw.length,
      quoted: row.literal || isQuoted(raw), ...(row.endLine && { endLine: row.endLine }),
    } };
  }

  function implicit(key, value, row, source) {
    return { word: key + '=' + value, line: row.number, column: row.text.search(/\S/) + 1, ...(source && { source }) };
  }

  function labelFor(row, fragment) {
    const value = fragment.trim().replace(/^"|"$/g, '');
    if (!identifier.test(value)) throw problem(row, 'Use one identifier as the block label.');
    return value;
  }

  function labelSource(row, kind, fragment) {
    const label = fragment.trim();
    const start = row.text.indexOf(label, row.text.search(/\S/) + kind.length);
    return { start, end: start + label.length, quoted: label.startsWith('"') };
  }

  function body({ row, kind, id, command, section }) {
    const seen = new Map();
    while (cursor < lines.length) {
      const current = lines[cursor++];
      const text = current.text.trim();
      if (text === '}') {
        if (section) section.end = current.number;
        else if (command?.block) command.block.end = current.number;
        return current.number;
      }
      const assignment = /^(\w+)\s*=\s*([\s\S]+)$/.exec(text);
      if (assignment) {
        if (!command) throw problem(current, 'Put settings inside a cue block in a variant.');
        if (section && !section.keys.includes(assignment[1])) {
          const key = assignment[1];
          const owner = Object.entries(scopes[command.name === 'variant' ? 'override' : command.name] ?? {})
            .find(([, keys]) => keys.includes(key))?.[0];
          throw problem(current, 'Unknown setting in ' + kind + ': ' + key +
            (owner ? '. Move it to the ' + owner + ' block.' : closestSetting(key, section.keys)));
        }
        command.assignments.push({ ...attribute(current, assignment), ...(section?.kind === 'defaults' && { inherited: true }) });
        continue;
      }
      const header = heading.exec(text);
      if (!header) throw problem(current, 'Expected a setting, nested block, or closing brace.');
      const [, child, fragment] = header;
      const groups = scopes[kind];
      const group = groups && Object.hasOwn(groups, child) && groups[child];
      if (group) {
        if (seen.has(child)) throw problem(current, 'Declare the ' + child + ' block once. First declared on line ' + seen.get(child) + '.');
        seen.set(child, current.number);
        const scope = { kind: child, line: current.number, keys: group };
        command.block.sections.push(scope);
        if (fragment && ['visual', 'audio'].includes(child)) {
          const value = labelFor(current, fragment);
          command.assignments.push(implicit(child, value, current, labelSource(current, child, fragment)));
        } else if (fragment) throw problem(current, 'The ' + child + ' block takes no label.');
        body({ row: current, kind: child, command, section: scope });
        continue;
      }
      if (kind === 'variant' && child === 'cue') {
        block(current, 'override', fragment, implicit('name', id, row));
      } else if (Object.hasOwn(blockChildren, kind) && blockChildren[kind].includes(child)) {
        const owner = kind === 'scene' ? implicit('sceneName', id, row)
          : (kind === 'motion' || kind === 'cue') && implicit(kind, id, row);
        if (owner && !id) throw problem(current, 'Name the ' + kind + ' before declaring a ' + child + ' block.');
        block(current, child, fragment, owner, ['cuegroup', 'repeat'].includes(kind) ? row.number : undefined);
      } else {
        const owners = Object.keys(blockChildren).filter((parent) => blockChildren[parent].includes(child));
        const holders = [...owners, ...Object.keys(scopes).filter((parent) => Object.hasOwn(scopes[parent], child) && parent !== 'override')];
        throw problem(current, 'The ' + child + ' block is not valid inside ' + kind + '.' +
          (holders.length ? ' Move it inside ' + holders.join(' or ') + '.' : ''));
      }
    }
    throw problem(row, 'Close the ' + kind + ' block with }.');
  }

  function block(row, kind, fragment, parent, groupLine) {
    const labelKey = kind === 'override' ? 'cue' : Object.hasOwn(blockLabels, kind) && blockLabels[kind];
    const acceptsLabel = labelKey || kind === 'variant';
    const id = acceptsLabel && fragment ? labelFor(row, fragment) : undefined;
    if (!id && (named.includes(kind) || ['key', 'variant', 'override'].includes(kind))) {
      throw problem(row, 'Give the ' + kind + ' block a label.');
    }
    if (fragment && !acceptsLabel) throw problem(row, 'The ' + kind + ' block takes no label.');
    const command = kind === 'variant' ? undefined : {
      name: kind === 'override' ? 'variant' : kind, line: row.number,
      assignments: [...(parent ? [parent] : []), ...(id ? [implicit(labelKey, id, row,
        labelSource(row, kind === 'override' ? 'cue' : kind, fragment))] : [])],
      block: { sections: [], ...(groupLine && { groupLine }) },
    };
    const count = commands.length;
    if (command) commands.push(command);
    const end = body({ row, kind, id, command });
    if (!command && commands.length === count) throw problem(row, 'A variant block needs at least one cue override.');
    if (!command) for (const override of commands.slice(count)) override.block.variant = { line: row.number, end };
  }

  while (cursor < lines.length) {
    const row = lines[cursor++];
    if (row.text.trim() === '}') {
      if (cursor < lines.length) throw problem(lines[cursor], 'Unexpected content after the effect block.');
      return { footer: row, commands };
    }
    const header = heading.exec(row.text.trim());
    if (header) {
      const [, kind, fragment] = header;
      if (kind === 'cast') throw problem(row, 'Declare cast inside a scene block.');
      if (!Object.hasOwn(commandsAllowed, kind)) throw problem(row, 'Unknown block: ' + kind + '.' + closestSetting(kind, Object.keys(commandsAllowed)));
      block(row, kind, fragment);
      continuation = undefined;
      continue;
    }
    if (row.text.replace(new RegExp(stringPattern.source, 'g'), '').includes('"')) throw problem(row, '따옴표를 닫으세요.');
    const words = [...row.text.matchAll(/(?:[^\s"]|"(?:\\.|[^"\\])*")+/g)].map(({ 0: word, index }) => ({ word, line: row.number, column: index + 1 }));
    if (/^\w+=/.test(words[0].word) && continuation) {
      continuation.assignments.push(...words);
      continuation.end = row.number;
    } else {
      const [{ word: name }, ...assignments] = words;
      continuation = { name, line: row.number, end: row.number, assignments };
      commands.push(continuation);
    }
  }
  throw problem(header, 'Close the effect block with }.');
}
