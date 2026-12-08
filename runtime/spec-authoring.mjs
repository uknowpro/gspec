import { effectBlockFields, effectStatements, readSpecCommands, specScopes } from './spec.mjs';
import { blockChildren, blockLabels, sourceRows } from './spec-structure.mjs';

const indent = (depth) => '  '.repeat(depth);

function authoredNode(command) {
  const assignments = (items) => new Map(items.map((entry) => {
    const equals = entry.word.indexOf('=');
    return [entry.word.slice(0, equals), { value: entry.word.slice(equals + 1), line: entry.line }];
  }));
  const fields = assignments(command.assignments.filter(({ inherited }) => !inherited));
  const inherited = assignments(command.assignments.filter(({ inherited }) => inherited));
  const labelKey = Object.hasOwn(blockLabels, command.name) && blockLabels[command.name];
  const label = labelKey && fields.get(labelKey)?.value;
  if (label) fields.delete(labelKey);
  return { type: command.name, label, line: command.line, fields, groupLine: command.block?.groupLine,
    children: inherited.size ? [{ type: 'defaults', fields: inherited, children: [] }] : [] };
}

function moveFields(node, type, keys, useLabel = false) {
  const fields = new Map();
  const label = useLabel ? node.fields.get(type)?.value : undefined;
  if (label) node.fields.delete(type);
  for (const [key, entry] of node.fields) if (keys.includes(key)) {
    fields.set(key, entry);
    node.fields.delete(key);
  }
  return { type, label, fields, children: [] };
}

function groupCue(node) {
  const sections = [];
  for (const [type, keys] of Object.entries(specScopes.cue)) {
    const section = moveFields(node, type, keys, type === 'visual' || type === 'audio');
    if (section.label === 'particles') {
      const particles = moveFields(section, 'particles', specScopes.visual.particles);
      if (particles.fields.size) section.children.push(particles);
    }
    if (type === 'visual' && [...section.fields.keys()].some((key) => key.startsWith('mask'))) {
      const mask = moveFields(section, 'mask', specScopes.visual.mask);
      if (mask.fields.size) section.children.push(mask);
    }
    if (type === 'audio') for (const [group, allowed] of Object.entries(specScopes.audio)) {
      const child = moveFields(section, group, allowed);
      if (child.fields.size) section.children.push(child);
    }
    if (section.fields.size || section.label || section.children.length) sections.push(section);
  }
  node.children.unshift(...sections);
}

function nestDeclarations(commands) {
  const nodes = commands.map(authoredNode);
  const groups = new Map();
  const motions = new Map(nodes.filter(({ type }) => type === 'motion').map((node) => [node.label, node]));
  const cues = new Map(nodes.filter(({ type, label }) => type === 'cue' && label).map((node) => [node.label, node]));
  const scenes = new Map(nodes.filter(({ type }) => type === 'scene').map((node) => [node.label, node]));
  const lexical = new Map(nodes.filter(({ type }) => ['cuegroup', 'repeat'].includes(type)).map((node) => [node.line, node]));
  const relations = Object.keys(blockChildren).filter((type) => !['cuegroup', 'repeat'].includes(type));
  const singular = relations.filter((type) => !['cue', 'motion', 'scene'].includes(type));
  const containers = new Map(nodes.filter(({ type }) => singular.includes(type)).map((node) => [node.type, node]));
  return nodes.flatMap((node) => {
    const { type, fields } = node;
    if (type === 'variant') {
      const name = fields.get('name').value;
      const block = groups.get(name) ?? { type: 'variant', label: name, line: node.line, fields: new Map(), children: [] };
      const first = !groups.has(name);
      groups.set(name, block);
      node.type = 'cue';
      node.label = fields.get('cue').value;
      fields.delete('name');
      fields.delete('cue');
      groupCue(node);
      block.children.push(node);
      return first ? [block] : [];
    }
    if (type === 'cue') groupCue(node);
    const relation = relations.find((kind) => blockChildren[kind].includes(type));
    const parent = relation === 'motion' ? motions.get(fields.get('motion')?.value) :
      relation === 'cue' ? cues.get(fields.get('cue')?.value) : relation === 'scene' ? scenes.get(fields.get('sceneName')?.value) : containers.get(relation) ?? lexical.get(node.groupLine);
    if (!parent) return [node];
    if (relation === 'motion' || relation === 'cue') fields.delete(relation);
    if (relation === 'scene') fields.delete('sceneName');
    parent.children.push(node);
    return [];
  });
}

function commentPositions(source, start, end, nodes) {
  const comments = new Map();
  const clean = new Map();
  const literal = new Set();
  const owners = new Map();
  for (const { number, text, endLine, endColumn, literal: isLiteral } of sourceRows(source)) {
    for (const [index, row] of text.split('\n').entries()) {
      const line = number + index;
      owners.set(line, number);
      clean.set(line, isLiteral && line === endLine ? row.slice(0, endColumn) : row);
    }
    if (isLiteral) for (let line = number + 1; line < endLine; line++) literal.add(line);
  }
  const targets = new Set([end]);
  function index(node) {
    if (node.line) targets.add(node.line);
    for (const { line } of node.fields.values()) targets.add(line);
    for (const child of node.children) index(child);
  }
  for (const node of nodes) index(node);
  const lines = source.split(/\r?\n/);
  let next = end;
  for (let number = end - 1; number > start; number--) {
    if (targets.has(number)) next = number;
    if (literal.has(number)) continue;
    const raw = lines[number - 1];
    const code = clean.get(number);
    const comment = code ? raw.slice(code.length).trim() : raw.trim();
    if (!/^(\/\/|#)/.test(comment)) continue;
    const owner = owners.get(number);
    const anchor = targets.has(owner) ? owner : next;
    if (!comments.has(anchor)) comments.set(anchor, []);
    comments.get(anchor).unshift(comment);
  }
  return comments;
}

function renderBlock(node, depth, refs, comments) {
  const outside = indent(depth);
  const inside = indent(depth + 1);
  const notes = (line, prefix) => {
    const lines = comments.get(line) ?? [];
    comments.delete(line);
    return lines.map((line) => prefix + line);
  };
  const rows = [...notes(node.line, outside), outside + node.type + (node.label ? ' "' + node.label + '"' : '') + ' {'];
  const width = Math.max(0, ...[...node.fields.keys()].map((key) => key.length));
  for (const [key, { value, line }] of node.fields) {
    const marker = ['sync', 'launch', 'land'].includes(key) && /^@[a-z][\w-]*$/i.test(value);
    const reference = /^\$([a-z][\w-]*)(?:\.[a-z][\w-]*)?$/i.exec(value);
    const scope = reference && refs.get(reference[1]);
    const setting = marker ? 'marker.' + value.slice(1) : scope ? scope + '.' + value.slice(1) : key === 'formula'
      ? value.replace(/\$([a-z][\w-]*)/gi, (_, name) => (refs.get(name) ?? 'input') + '.' + name) : value;
    rows.push(...notes(line, inside), inside + key.padEnd(width) + ' = ' + setting);
  }
  for (const [index, child] of node.children.entries()) {
    if ((index || node.fields.size) && !['timing', 'placement', 'visual', 'audio'].includes(child.type)) rows.push('');
    rows.push(...renderBlock(child, depth + 1, refs, comments));
  }
  rows.push(outside + '}');
  return rows;
}

export function formatEffectBlocks(source, shared = new Map()) {
  const { header, footer, name, commands } = readSpecCommands(source);
  const nodes = nestDeclarations(commands);
  const refs = new Map(shared);
  for (const { type, label } of nodes) {
    if (type === 'input' || type === 'derive') refs.set(label, type === 'derive' ? 'derived' : 'input');
  }
  const comments = commentPositions(source, header.number, footer.number, nodes);
  const raw = source.split(/\r?\n/);
  const prefix = raw.slice(0, header.number - 1)
    .map((line) => line.replace(/^\s*gspec\s+1\b/, '').trim()).filter(Boolean);
  const suffix = raw.slice(footer.number).filter((line) => line.trim());
  const title = raw[header.number - 1].slice(header.text.length).trim();
  const closing = raw[footer.number - 1].slice(footer.text.length).trim();
  const rows = ['gspec 1', ...prefix, '', 'effect "' + name + '" {' + (title ? ' ' + title : '')];
  for (const [index, node] of nodes.entries()) {
    if (index) rows.push('');
    rows.push(...renderBlock(node, 1, refs, comments));
  }
  rows.push(...(comments.get(footer.number) ?? []).map((comment) => indent(1) + comment), '}' + (closing ? ' ' + closing : ''), ...suffix, '');
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : '';
  return bom + rows.join(source.includes('\r\n') ? '\r\n' : '\n');
}

export function authoredStatement(statement, depth) {
  const { commands } = readSpecCommands('effect "untitled" {\n' + statement + '\n}');
  const [node] = nestDeclarations(commands);
  return renderBlock(node, depth, new Map(), new Map());
}

export function effectSchemaMarkdown() {
  const label = (value) => '`' + value + '`';
  const entry = (name, parent) => {
    const { keys, children } = effectBlockFields(name, parent);
    return '| ' + label(parent ? parent + ' / ' + name : name) + ' | ' +
      (keys.map(label).join(', ') || '—') + ' | ' + (children.map(label).join(', ') || '—') + ' |';
  };
  return ['# Effect block schema', '', 'Generated from the parser and editor schema in `runtime/spec.mjs`.', '',
    '| Block | Settings | Children |', '| --- | --- | --- |',
    ...effectStatements.map((name) => entry(name)),
    ...['cue', 'visual', 'audio', 'cuegroup'].flatMap((parent) => Object.keys(specScopes[parent]).map((child) => entry(child, parent))), ''].join('\n');
}
