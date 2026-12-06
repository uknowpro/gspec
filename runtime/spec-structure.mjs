const identifier = /^[a-z][\w-]*$/i;
const heading = /^(\w+)((?:\s+(?:"[a-z][\w-]*"|[a-z][\w-]*))*)\s*\{$/i;
const labels = {
  input: 'name', derive: 'name', require: 'name', cue: 'name', marker: 'name', motion: 'name', preset: 'name',
  field: 'name', phase: 'name', joint: 'name', zone: 'name', motionmark: 'name', state: 'name',
  use: 'as', bus: 'audioGroup', clock: 'channel', key: 'property', pattern: 'name', clipmark: 'name', actorview: 'name', equipment: 'name', outfit: 'name',
};
const named = ['input', 'derive', 'require', 'marker', 'motion', 'preset', 'field', 'phase', 'joint', 'zone', 'motionmark', 'state', 'use', 'bus', 'clock', 'pattern', 'clipmark', 'actorview', 'equipment', 'outfit'];
const motionChildren = ['pose', 'root', 'phase', 'joint', 'zone', 'motionmark', 'flight'];
const cueChildren = ['key', 'segment'];
const listFields = new Set(['choices', 'sampleSet', 'branches', 'duckGroups', 'areaInclude', 'areaExclude', 'overlays', 'tags', 'notes', 'alternate', 'musicStates', 'partJoints']);
const quotedFields = new Set(['value', 'default', 'min', 'max', 'choices', 'label', 'description', 'group', 'visibleWhen', 'left', 'right']);
const expressionFields = new Set(['value', 'left', 'right']);

export function sourceRows(source) {
  return source.split(/\r?\n/).map((line, index) => ({
    number: index + 1,
    text: /^\s*#/.test(line) ? '' : line.replace(/"[^"]*"|(^|\s)\/\/.*$/g, (part, comment) => comment === undefined ? part : '').trimEnd(),
  })).filter(({ text }) => text.trim());
}

export function readStructure(lines, commandsAllowed, scopes, SpecError) {
  const commands = [];
  let cursor = 0;
  let continuation;
  const problem = ({ number, text }, message) => new SpecError(number, message, text.search(/\S/) + 1);

  function attribute(row, match) {
    const [, key, raw] = match;
    const column = row.text.search(/\S/) + 1;
    const equals = row.text.indexOf('=', column - 1) + 1;
    const valueStart = equals + /^\s*/.exec(row.text.slice(equals))[0].length;
    let value = raw;
    if ((value.match(/"/g)?.length ?? 0) % 2) throw problem(row, 'Close the quoted value.');
    if (value.startsWith('[') && listFields.has(key)) {
      const entries = value.endsWith(']') ? value.slice(1, -1).split(',').map((entry) => entry.trim().replace(/^"([^"]+)"$/, '$1')) : [];
      if (!entries.length || entries.some((entry) => !/^[^\s\[\]"=]+$/.test(entry))) throw problem(row, 'Use a list of comma-separated values.');
      value = entries.join(',');
    } else if (expressionFields.has(key) || !value.startsWith('"')) {
      value = value.replace(/(?<![\w.\/-])(?:input|derived)\.([a-z][\w-]*(?:\.[a-z][\w-]*)?)/gi, (_, reference) => '$' + reference);
      if (['sync', 'launch', 'land'].includes(key)) value = value.replace(/^marker\.([a-z][\w-]*)$/i, '@$1');
    }
    if (/^"[^"]*"$/.test(value)) {
      if (!quotedFields.has(key)) value = value.slice(1, -1);
    } else if (/\s/.test(value)) {
      if (!expressionFields.has(key)) throw problem(row, 'Quote text values or put each setting on its own line.');
      value = '"' + value + '"';
    }
    if (!value || (/\s/.test(value) && !/^"[^"]*"$/.test(value))) throw problem(row, 'Expected a setting value.');
    return { word: key + '=' + value, line: row.number, column, source: { start: valueStart, end: valueStart + raw.length, quoted: /^"[^"]*"$/.test(raw) } };
  }

  function implicit(key, value, row, source) {
    return { word: key + '=' + value, line: row.number, column: row.text.search(/\S/) + 1, ...(source && { source }) };
  }

  function labelFor(row, fragment) {
    const value = fragment.trim().replace(/^"|"$/g, '');
    if (!identifier.test(value)) throw problem(row, 'Use one identifier as the block label.');
    return value;
  }

  function body({ row, kind, id, command, section }) {
    const seen = new Set();
    while (cursor < lines.length) {
      const current = lines[cursor++];
      const text = current.text.trim();
      if (text === '}') {
        if (section) section.end = current.number;
        else if (command?.block) command.block.end = current.number;
        return;
      }
      const assignment = /^(\w+)\s*=\s*(.+)$/.exec(text);
      if (assignment) {
        if (!command) throw problem(current, 'Put settings inside a cue block in a variant.');
        if (section && !section.keys.includes(assignment[1])) throw problem(current, 'Unknown setting in ' + kind + ': ' + assignment[1]);
        command.assignments.push(attribute(current, assignment));
        continue;
      }
      const header = heading.exec(text);
      if (!header) throw problem(current, 'Expected a setting, nested block, or closing brace.');
      const [, child, fragment] = header;
      const groups = scopes[kind];
      const group = groups && Object.hasOwn(groups, child) && groups[child];
      if (group) {
        if (seen.has(child)) throw problem(current, 'Declare the ' + child + ' block once.');
        seen.add(child);
        const scope = { kind: child, line: current.number, keys: group };
        command.block.sections.push(scope);
        if (fragment && ['visual', 'audio'].includes(child)) {
          const value = labelFor(current, fragment);
          const start = current.text.indexOf(fragment.trim(), current.text.search(/\S/) + child.length);
          command.assignments.push(implicit(child, value, current,
            { start, end: start + fragment.trim().length, quoted: fragment.trim().startsWith('"') }));
        } else if (fragment) throw problem(current, 'The ' + child + ' block takes no label.');
        body({ row: current, kind: child, command, section: scope });
        continue;
      }
      if (kind === 'variant' && child === 'cue') {
        block(current, 'override', fragment, implicit('name', id, row));
      } else if (kind === 'motion' && motionChildren.includes(child)) {
        block(current, child, fragment, implicit('motion', id, row));
      } else if (kind === 'cue' && cueChildren.includes(child)) {
        block(current, child, fragment, implicit('cue', id, row));
      } else throw problem(current, 'The ' + child + ' block is not valid inside ' + kind + '.');
    }
    throw problem(row, 'Close the ' + kind + ' block with }.');
  }

  function block(row, kind, fragment, parent) {
    const labelKey = kind === 'override' ? 'cue' : labels[kind];
    const acceptsLabel = labelKey || kind === 'variant';
    const id = acceptsLabel && fragment ? labelFor(row, fragment) : undefined;
    if (!id && (named.includes(kind) || ['cue', 'key', 'variant', 'override'].includes(kind))) {
      throw problem(row, 'Give the ' + kind + ' block a label.');
    }
    if (fragment && !acceptsLabel) throw problem(row, 'The ' + kind + ' block takes no label.');
    const command = kind === 'variant' ? undefined : {
      name: kind === 'override' ? 'variant' : kind, line: row.number,
      assignments: [...(parent ? [parent] : []), ...(id ? [implicit(labelKey, id, row)] : [])],
      block: { sections: [] },
    };
    const count = commands.length;
    if (command) commands.push(command);
    body({ row, kind, id, command });
    if (!command && commands.length === count) throw problem(row, 'A variant block needs at least one cue override.');
  }

  while (cursor < lines.length) {
    const row = lines[cursor++];
    if (row.text.trim() === '}') throw problem(row, 'Unexpected closing brace.');
    const header = heading.exec(row.text.trim());
    if (header) {
      const [, kind, fragment] = header;
      if (kind !== 'use' && !Object.hasOwn(commandsAllowed, kind)) throw problem(row, 'Unknown block: ' + kind);
      block(row, kind, fragment);
      continuation = undefined;
      continue;
    }
    if ((row.text.match(/"/g)?.length ?? 0) % 2) throw problem(row, '따옴표를 닫으세요.');
    const words = [...row.text.matchAll(/(?:[^\s"]|"[^"]*")+/g)].map(({ 0: word, index }) => ({ word, line: row.number, column: index + 1 }));
    if (/^\w+=/.test(words[0].word) && continuation) {
      continuation.assignments.push(...words);
      continuation.end = row.number;
    } else {
      const [{ word: name }, ...assignments] = words;
      continuation = { name, line: row.number, end: row.number, assignments };
      commands.push(continuation);
    }
  }
  return commands;
}
