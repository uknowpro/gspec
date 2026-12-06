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
  const blocks = namedBlocks(rows);
  return { name: root[2] ?? root[3], line: header.number, end: footer.number, blocks };
}

function namedBlocks(rows) {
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
  return blocks;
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

export function packTime(value, line, minimum = 0, maximum = 120000) {
  const match = /^(-?\d+(?:\.\d+)?)(ms|s)$/.exec(value ?? '');
  const milliseconds = match ? Number(match[1]) * (match[2] === 's' ? 1000 : 1) : NaN;
  if (!Number.isFinite(milliseconds) || milliseconds < minimum || milliseconds > maximum) {
    throw new SpecError(line, 'Use a time from ' + minimum + 'ms to ' + maximum + 'ms.');
  }
  return milliseconds;
}

function readSequence(block, assets) {
  const first = block.body.findIndex(({ text }) => headerPattern.test(text.trim()));
  if (first < 0) throw new SpecError(block.line, 'A sequence needs at least one play block.');
  const settings = packSettings(block.body.slice(0, first), ['length']);
  const length = packTime(settings.length, block.line, 1);
  const plays = new Map();
  for (const play of namedBlocks(block.body.slice(first))) {
    const { name, line } = play;
    if (play.type !== 'play' || plays.has(name) || plays.size >= 64) throw new SpecError(line, 'Use up to 64 uniquely named play blocks.');
    const fields = packSettings(play.body, ['asset', 'at', 'after', 'on', 'offset', 'stop', 'material']);
    const { asset, at, after, on, stop, material } = fields;
    if (!assets.get(asset)?.effect.timeline) throw new SpecError(line, 'Play needs a known cue-based asset.');
    if ([at, after, on].filter((value) => value !== undefined).length !== 1) {
      throw new SpecError(line, 'Choose one start rule: at, after, or on.');
    }
    const link = after && /^([a-z][\w-]*)\.([a-z][\w-]*)$/i.exec(after);
    if (after && !link || [on, stop, material].some((value) => value !== undefined && !/^[a-z][\w-]*$/i.test(value))) {
      throw new SpecError(line, 'Use step.marker for after and named events for on and stop.');
    }
    plays.set(name, {
      name, asset, line, offset: packTime(fields.offset ?? '0ms', line, -120000),
      ...(at !== undefined && { at: packTime(at, line, 0, length - 0.001) }),
      ...(link && { after: { step: link[1], marker: link[2] } }), ...(on && { on }), ...(stop && { stop }), ...(material && { material }),
    });
  }
  const visited = new Set();
  const sorted = [];
  function visit(play, chain) {
    if (visited.has(play.name)) return;
    if (chain.includes(play.name)) throw new SpecError(play.line, 'Sequence dependencies form a cycle.');
    if (play.after) {
      const parent = plays.get(play.after.step);
      if (!parent) throw new SpecError(play.line, 'Unknown sequence step: ' + play.after.step + '.');
      visit(parent, [...chain, play.name]);
      const effect = assets.get(parent.asset).effect;
      if (![...(effect.markers ?? []), ...(effect.motionMarks ?? [])].some(({ name }) => name === play.after.marker) &&
          !effect.cues.some(({ visual }) => visual === 'sprite') && !effect.variants?.some(({ overrides }) => overrides.visual === 'sprite')) {
        throw new SpecError(play.line, 'Unknown marker on step ' + parent.name + ': ' + play.after.marker + '.');
      }
    }
    sorted.push(play);
    visited.add(play.name);
  }
  for (const play of plays.values()) visit(play, []);
  return { name: block.name, length, plays: sorted };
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
  const sequences = new Map();
  for (const block of blocks) {
    if (assetTypes.has(block.type)) continue;
    if (block.type !== 'sequence') throw new SpecError(block.line, 'Unknown pack block: ' + block.type + '.');
    if (sequences.has(block.name) || assets.has(block.name)) throw new SpecError(block.line, 'Duplicate pack name: ' + block.name + '.');
    sequences.set(block.name, readSequence(block, assets));
  }
  return { kind: 'pack', version: 1, name, assets, sequences };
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
