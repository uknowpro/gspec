import { missingComponentPaths, parseComposedSpec } from './components.mjs';
import { parseSpec, SpecError } from './spec.mjs';
import { sourceRows } from './spec-structure.mjs';

const headerPattern = /^([a-z]+)\s+(?:"([a-z][\w-]*)"|([a-z][\w-]*))\s*\{$/i;
const assetPath = /^(?:[a-z\d][\w.-]*\/)*[a-z\d][\w.-]*\.gspec$/i;
const assetTypes = new Set(['effect', 'sound', 'asset']);

export function isPack(source) {
  return /^\s*pack\s/i.test((sourceRows(source).find(({ text }) => !/^\s*gspec\b/i.test(text)))?.text ?? '');
}

export function readPackBlocks(source) {
  const rows = sourceRows(source);
  if (rows[0]?.text.trim() === 'gspec 1') rows.shift();
  const header = rows.shift();
  const root = headerPattern.exec(header?.text.trim() ?? '');
  if (!root || root[1] !== 'pack') throw new SpecError(header?.number ?? 1, 'Expected pack "name" {.');
  const footer = rows.pop();
  if (footer?.text.trim() !== '}') throw new SpecError(footer?.number ?? header.number, 'Close the pack with }.');
  const blocks = [];
  for (let index = 0; index < rows.length;) {
    const start = rows[index++];
    const part = headerPattern.exec(start.text.trim());
    if (!part) throw new SpecError(start.number, 'Expected a named pack block.');
    let depth = 1;
    const body = [];
    while (index < rows.length && depth) {
      const row = rows[index++];
      if (row.text.trim() === '}') depth--;
      else if (row.text.trim().endsWith('{')) depth++;
      if (depth) body.push(row);
    }
    if (depth) throw new SpecError(start.number, 'Close this pack block with }.');
    blocks.push({ type: part[1], name: part[2] ?? part[3], line: start.number, end: rows[index - 1].number, body });
    if (blocks.length > 256) throw new SpecError(start.number, 'A pack can contain up to 256 blocks.');
  }
  return { name: root[2] ?? root[3], line: header.number, end: footer.number, blocks };
}

export function packSettings(rows, allowed) {
  const fields = Object.create(null);
  for (const { text, number } of rows) {
    const match = /^(\w+)\s*=\s*(?:"([^"]*)"|([^\s"=]+))$/.exec(text.trim());
    if (!match || !allowed.includes(match[1])) throw new SpecError(number, 'Expected one of ' + allowed.join(', ') + '.');
    const [, key, quoted, plain] = match;
    if (Object.hasOwn(fields, key)) throw new SpecError(number, 'Set ' + key + ' once.');
    fields[key] = quoted ?? plain;
  }
  return fields;
}

function declarations(source, blocks) {
  const lines = source.split(/\r?\n/);
  const assets = new Map();
  for (const block of blocks) {
    const { type, name, line, end } = block;
    if (!assetTypes.has(type)) continue;
    if (assets.has(name)) throw new SpecError(line, 'Duplicate pack asset: ' + name + '.');
    if (assets.size >= 64) throw new SpecError(line, 'A pack can contain up to 64 assets.');
    if (type === 'asset') {
      const { path, kind = 'effect' } = packSettings(block.body, ['path', 'kind']);
      if (!assetPath.test(path ?? '') || !['effect', 'sound'].includes(kind)) {
        throw new SpecError(line, 'Provide a project-relative .gspec path and a kind of effect or sound.');
      }
      assets.set(name, { name, kind, path, line, end });
    } else {
      const body = lines.slice(line, end);
      assets.set(name, { name, kind: type, line, end, source: '\n'.repeat(line - 1) + 'effect "' + name + '" {\n' + body.join('\n') });
    }
  }
  if (!assets.size) throw new SpecError(1, 'A pack needs at least one effect, sound, or linked asset.');
  return assets;
}

export function parsePack(source, read = () => undefined) {
  const { name, blocks } = readPackBlocks(source);
  const assets = declarations(source, blocks);
  for (const asset of assets.values()) {
    const text = asset.path ? read(asset.path) : asset.source;
    if (typeof text !== 'string') throw new SpecError(asset.line, 'Pack asset not found: ' + asset.path + '.');
    try {
      if (isPack(text)) throw new SpecError(asset.line, 'Link an effect file as a pack asset.');
      const effect = parseComposedSpec(text, read);
      if (asset.kind === 'sound' && (!effect.timeline || effect.motions?.length ||
          effect.cues.some(({ visual }) => visual !== 'none') || effect.variants?.some(({ overrides }) => overrides.visual && overrides.visual !== 'none') ||
          !effect.cues.some(({ audio }) => audio !== 'none') && !effect.variants?.some(({ overrides }) => overrides.audio && overrides.audio !== 'none'))) {
        throw new SpecError(asset.line, 'A sound asset needs a cue timeline with audio and without visual or motion cues.');
      }
      asset.effect = { ...effect, name: asset.name };
    } catch (error) {
      if (asset.path) throw new SpecError(asset.line, asset.path + ': ' + error.message);
      throw error;
    }
  }
  for (const block of blocks) {
    if (!assetTypes.has(block.type)) throw new SpecError(block.line, 'Unknown pack block: ' + block.type + '.');
  }
  return { kind: 'pack', version: 1, name, assets };
}

export function packDependencies(source, read = () => undefined) {
  const { blocks } = readPackBlocks(source);
  const assets = declarations(source, blocks);
  const paths = new Set();
  for (const asset of assets.values()) {
    const text = asset.path ? read(asset.path) : asset.source;
    if (typeof text !== 'string') paths.add(asset.path);
    else if (!isPack(text)) for (const path of missingComponentPaths(text, read)) paths.add(path);
  }
  return [...paths];
}

export function packAsset(pack, name) {
  const asset = pack.assets.get(name);
  if (!asset) throw new RangeError('Unknown GSpec pack asset: ' + name);
  return asset;
}

export function compileDocument(source, read = () => undefined) {
  if (isPack(source)) return parsePack(source, read);
  return /^\s*use\s/m.test(source) ? parseComposedSpec(source, read) : parseSpec(source);
}
