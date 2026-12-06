import { missingComponentPaths, parseComposedSpec } from './components.mjs';
import { parseSpec, readSpecCommands, SpecError } from './spec.mjs';
import { readInputValue, resolveParameters } from './parameters.mjs';
import { sourceRows } from './spec-structure.mjs';
import { generatedSpriteName, imageAssetKinds, rasterizePackImage, readPackImage } from './pack-images.mjs';

const headerPattern = /^([a-z]+)\s+(?:"([a-z][\w-]*)"|([a-z][\w-]*))\s*\{$/i;
const assetPath = /^(?:[a-z\d][\w.-]*\/)*[a-z\d][\w.-]*\.gspec$/i;
const assetTypes = new Set(['effect', 'sound', 'asset', ...imageAssetKinds]);
const sharedCommands = new Set(['input', 'derive', 'require']);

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

function packNumber(value, unit, min, max, line) {
  const valid = typeof value === 'string' && value.endsWith(unit);
  const raw = valid ? value.slice(0, unit ? -unit.length : value.length) : '';
  const numeric = /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isFinite(numeric) || numeric < min || numeric > max) throw new SpecError(line, 'Use a number from ' + min + ' to ' + max + unit + '.');
  return numeric;
}

function readSequence(block, assets, pools) {
  const first = block.body.findIndex(({ text }) => headerPattern.test(text.trim()));
  if (first < 0) throw new SpecError(block.line, 'A sequence needs at least one play block.');
  const settings = packSettings(block.body.slice(0, first), ['length', 'voiceLimit']);
  const length = packTime(settings.length, block.line, 1);
  const plays = new Map();
  for (const play of namedBlocks(block.body.slice(first))) {
    const { name, line } = play;
    if (play.type !== 'play' || plays.has(name) || plays.size >= 64) throw new SpecError(line, 'Use up to 64 uniquely named play blocks.');
    const fields = packSettings(play.body, ['asset', 'at', 'after', 'on', 'offset', 'stop', 'material', 'gain', 'tune']);
    const { asset, at, after, on, stop, material } = fields;
    if (!assets.get(asset)?.effect?.timeline && !pools.has(asset)) throw new SpecError(line, 'Play needs a known cue-based asset or sound pool.');
    if ([at, after, on].filter((value) => value !== undefined).length !== 1) {
      throw new SpecError(line, 'Choose one start rule: at, after, or on.');
    }
    const link = after && /^([a-z][\w-]*)\.([a-z][\w-]*)$/i.exec(after);
    if (after && !link || [on, stop, material].some((value) => value !== undefined && !/^[a-z][\w-]*$/i.test(value))) {
      throw new SpecError(line, 'Use step.marker for after and named events for on and stop.');
    }
    plays.set(name, {
      name, asset, line, offset: packTime(fields.offset ?? '0ms', line, -120000),
      gain: packNumber(fields.gain ?? '100%', '%', 0, 200, line) / 100,
      tune: packNumber(fields.tune ?? '0st', 'st', -24, 24, line),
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
      const related = pools.has(parent.asset) ? pools.get(parent.asset).takes.map(({ asset }) => assets.get(asset).effect) : [assets.get(parent.asset).effect];
      if (related.every((effect) => ![...(effect.markers ?? []), ...(effect.motionMarks ?? [])].some(({ name }) => name === play.after.marker) &&
          !effect.cues.some(({ visual }) => visual === 'sprite') && !effect.variants?.some(({ overrides }) => overrides.visual === 'sprite'))) {
        throw new SpecError(play.line, 'Unknown marker on step ' + parent.name + ': ' + play.after.marker + '.');
      }
    }
    sorted.push(play);
    visited.add(play.name);
  }
  for (const play of plays.values()) visit(play, []);
  const voiceLimit = packNumber(settings.voiceLimit ?? '48', '', 1, 128, block.line);
  if (!Number.isInteger(voiceLimit)) throw new SpecError(block.line, 'Voice limit must be an integer.');
  return { name: block.name, length, plays: sorted, voiceLimit };
}

function readPool(block, assets) {
  const first = block.body.findIndex(({ text }) => headerPattern.test(text.trim()));
  if (first < 0) throw new SpecError(block.line, 'A sound pool needs at least one take.');
  const { recent = '0' } = packSettings(block.body.slice(0, first), ['recent']);
  const memory = packNumber(recent, '', 0, 32, block.line);
  if (!Number.isInteger(memory)) throw new SpecError(block.line, 'Recent take count must be an integer.');
  const names = new Set();
  const takes = namedBlocks(block.body.slice(first)).map((entry) => {
    const { name, line } = entry;
    if (entry.type !== 'take' || names.has(name) || names.size >= 32) throw new SpecError(line, 'Use up to 32 distinct take blocks.');
    names.add(name);
    const { asset, material, weight = '1', minImpact = '0px/s' } = packSettings(entry.body, ['asset', 'material', 'weight', 'minImpact']);
    if (assets.get(asset)?.kind !== 'sound' || material && !/^[a-z][\w-]*$/i.test(material)) {
      throw new SpecError(line, 'A take needs a sound asset and an optional material name.');
    }
    return { name, asset, material, weight: packNumber(weight, '', 0.001, 1000, line), minImpact: packNumber(minImpact, 'px/s', 0, 6000, line) };
  });
  return { name: block.name, recent: memory, takes };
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
    } else if (imageAssetKinds.has(type)) {
      if (name.length > 64) throw new SpecError(line, 'Image asset names can use up to 64 characters.');
      assets.set(name, { name, kind: type, line, end, block });
    } else {
      const body = lines.slice(line, end);
      assets.set(name, { name, kind: type, line, end, source: '\n'.repeat(line - 1) + 'effect "' + name + '" {\n' + body.join('\n') });
    }
  }
  if (!assets.size) throw new SpecError(1, 'A pack needs at least one asset.');
  return assets;
}

function sharedSettings(source, root) {
  const blocks = root.blocks.filter(({ type }) => sharedCommands.has(type) || type === 'bus');
  if (!blocks.length) return { inputs: {}, commands: [], buses: {} };
  const original = source.split(/\r?\n/);
  const lines = Array(root.end + 2).fill('');
  lines[root.line - 1] = 'effect pack_inputs {';
  for (const { line, end } of blocks) for (let index = line - 1; index < end; index++) lines[index] = original[index];
  lines[root.end - 1] = 'timeline length=200ms';
  lines[root.end] = 'cue at=0ms visual=ring';
  lines[root.end + 1] = '}';
  const text = lines.join('\n');
  const { inputs, buses } = parseSpec(text);
  return { inputs, commands: readSpecCommands(text).commands.filter(({ name }) => sharedCommands.has(name)),
    buses: Object.fromEntries((buses ?? []).map((bus) => [bus.audioGroup, bus])) };
}

function withSharedSettings(source, commands) {
  if (!commands.length) return source;
  const { footer, commands: authored } = readSpecCommands(source);
  if (!authored.some(({ name }) => name === 'timeline')) return source;
  const supplied = new Set(authored.filter(({ name }) => sharedCommands.has(name)).map(({ assignments }) =>
    assignments.find(({ word }) => word.startsWith('name='))?.word));
  const inherited = commands.filter(({ assignments }) =>
    !supplied.has(assignments.find(({ word }) => word.startsWith('name='))?.word));
  if (!inherited.length) return source;
  const lines = source.split(/\r?\n/);
  lines.splice(footer.number - 1, 0, ...inherited.map(({ name, assignments }) => '  ' + name + ' ' + assignments.map(({ word }) => word).join(' ')));
  return lines.join('\n');
}

function validateValues(values, definitions, line) {
  return Object.fromEntries(Object.entries(values ?? {}).map(([name, raw]) => {
    if (!Object.hasOwn(definitions, name)) throw new SpecError(line, 'Unknown pack input: ' + name + '.');
    try { return [name, readInputValue(definitions[name], raw, true)]; }
    catch (error) { throw new SpecError(line, name + ': ' + error.message); }
  }));
}

function presetValues(source, definitions, line) {
  const inputs = Object.create(null);
  for (const entry of source?.split(',') ?? []) {
    const match = /^([a-z][\w-]*):([^\s,]+)$/i.exec(entry);
    if (!match || Object.hasOwn(inputs, match[1])) throw new SpecError(line, 'Use distinct name:value input assignments.');
    inputs[match[1]] = match[2];
  }
  return validateValues(inputs, definitions, line);
}

function readPackPreset(block, assets, inputs) {
  const first = block.body.findIndex(({ text }) => headerPattern.test(text.trim()));
  const settings = packSettings(first < 0 ? block.body : block.body.slice(0, first), ['inputs']);
  const overrides = new Map();
  for (const entry of first < 0 ? [] : namedBlocks(block.body.slice(first))) {
    const asset = assets.get(entry.name);
    if (entry.type !== 'override' || !asset || overrides.has(entry.name)) {
      throw new SpecError(entry.line, 'Override each existing asset at most once.');
    }
    const { inputs: raw, variant } = packSettings(entry.body, ['inputs', 'variant']);
    if (variant && (!asset.effect || variant !== 'base' && !asset.effect.variants?.some(({ name }) => name === variant))) {
      throw new SpecError(entry.line, 'Unknown variant on ' + entry.name + ': ' + variant + '.');
    }
    overrides.set(entry.name, { inputs: presetValues(raw, asset.effect ? asset.effect.inputs ?? {} : inputs, entry.line), variant });
  }
  return { name: block.name, inputs: presetValues(settings.inputs, inputs, block.line), overrides };
}

export function parsePack(source, read = () => undefined) {
  const root = readPackBlocks(source);
  const { name, blocks } = root;
  const shared = sharedSettings(source, root);
  const assets = declarations(source, blocks);
  let imageWork = 0;
  for (const asset of assets.values()) {
    if (asset.block) {
      const { body } = asset.block;
      const first = body.findIndex(({ text }) => headerPattern.test(text.trim()));
      const layers = first < 0 ? [] : namedBlocks(body.slice(first));
      if (layers.some(({ type }) => type !== 'layer') || asset.kind === 'texture' && layers.length) throw new SpecError(asset.line, 'Only sprites accept layer blocks.');
      const tags = asset.kind === 'texture' ? ['width', 'height', 'mode', 'from', 'to', 'seed', 'cells'] : ['width', 'height', 'pivot', 'border'];
      asset.image = readPackImage(asset.block, packSettings(first < 0 ? body : body.slice(0, first), tags),
        layers.map((layer) => ({ ...layer, fields: packSettings(layer.body, ['shape', 'x', 'y', 'width', 'height', 'radius', 'fill', 'texture', 'points']) })), shared.inputs);
      imageWork += asset.image.width * asset.image.height * (asset.image.layers?.length ?? 1);
      if (imageWork > 16_000_000) throw new SpecError(asset.line, 'Generated images exceed the pack pixel budget.');
      delete asset.block;
      continue;
    }
    const text = asset.path ? read(asset.path) : asset.source;
    if (typeof text !== 'string') throw new SpecError(asset.line, 'Pack asset not found: ' + asset.path + '.');
    try {
      if (isPack(text)) throw new SpecError(asset.line, 'Link an effect file as a pack asset.');
      const effect = parseComposedSpec(withSharedSettings(text, shared.commands), read);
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
  for (const asset of assets.values()) {
    for (const { texture } of asset.image?.layers ?? []) {
      if (texture !== undefined && assets.get(texture)?.kind !== 'texture') throw new SpecError(asset.line, 'Unknown pack texture: ' + texture + '.');
    }
    const effect = asset.effect;
    if (!effect) continue;
    for (const fields of [...effect.cues ?? [], ...effect.motions ?? [], ...(effect.variants ?? []).map(({ overrides }) => overrides)]) {
      for (const path of [fields.sprite, fields.maskWith]) {
        const name = generatedSpriteName(path);
        if (name && !assets.get(name)?.image) throw new SpecError(asset.line, 'Unknown generated image: ' + name + '.');
      }
    }
  }
  const sequences = new Map();
  const presets = new Map();
  const pools = new Map();
  for (const block of blocks.filter(({ type }) => type === 'pool')) {
    if (assets.has(block.name) || pools.has(block.name)) throw new SpecError(block.line, 'Duplicate pack name: ' + block.name + '.');
    pools.set(block.name, readPool(block, assets));
  }
  for (const block of blocks) {
    if (assetTypes.has(block.type) || sharedCommands.has(block.type) || ['pool', 'bus'].includes(block.type)) continue;
    if (block.type === 'preset') {
      if (presets.has(block.name)) throw new SpecError(block.line, 'Duplicate pack preset: ' + block.name + '.');
      presets.set(block.name, readPackPreset(block, assets, shared.inputs));
      continue;
    }
    if (block.type !== 'sequence') throw new SpecError(block.line, 'Unknown pack block: ' + block.type + '.');
    if (sequences.has(block.name) || assets.has(block.name) || pools.has(block.name)) throw new SpecError(block.line, 'Duplicate pack name: ' + block.name + '.');
    sequences.set(block.name, readSequence(block, assets, pools));
  }
  return { kind: 'pack', version: 1, name, assets, sequences, inputs: shared.inputs, presets, pools, buses: shared.buses };
}

export function packDependencies(source, read = () => undefined) {
  const { blocks } = readPackBlocks(source);
  const assets = declarations(source, blocks);
  const paths = new Set();
  for (const asset of assets.values()) {
    if (asset.block) continue;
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

export function resolvePackAsset(pack, name, { preset, inputs, overrides } = {}) {
  const asset = packAsset(pack, name);
  const named = preset === undefined ? undefined : pack.presets.get(preset);
  if (preset !== undefined && !named) throw new RangeError('Unknown GSpec pack preset: ' + preset);
  const shared = { ...named?.inputs, ...validateValues(inputs, pack.inputs, asset.line) };
  const specific = named?.overrides.get(name);
  const explicit = overrides?.[name];
  const definitions = asset.effect ? asset.effect.inputs ?? {} : pack.inputs;
  const settings = { ...Object.fromEntries(Object.entries(shared).filter(([key]) => Object.hasOwn(definitions, key))),
    ...specific?.inputs, ...explicit?.inputs };
  return { asset, inputs: validateValues(settings, definitions, asset.line), variant: explicit?.variant ?? specific?.variant };
}

export function packImageRenderer(pack, settings = {}) {
  const cache = new Map();
  return function render(name) {
    if (cache.has(name)) return cache.get(name);
    const { asset, inputs } = resolvePackAsset(pack, name, settings);
    if (!asset.image) throw new RangeError('Choose a texture or sprite asset.');
    const data = rasterizePackImage(asset.image, resolveParameters({ inputs: pack.inputs }, inputs), render);
    const { width, height, pivot, border } = asset.image;
    const result = { ...data, metadata: { version: 1, name, kind: asset.kind, width, height, ...(pivot && { pivot, border }) } };
    cache.set(name, result);
    return result;
  };
}

export function renamePackAsset(source, before, after) {
  if (!/^[a-z][\w-]*$/i.test(after)) throw new RangeError('Use a valid asset name.');
  const { blocks } = readPackBlocks(source);
  const target = blocks.find(({ type, name }) => assetTypes.has(type) && name === before);
  if (!target || blocks.some(({ type, name }) => [...assetTypes, 'pool', 'sequence'].includes(type) && name === after)) {
    throw new RangeError('Use a unique name for an existing asset.');
  }
  if (imageAssetKinds.has(target.type) && after.length > 64) throw new RangeError('Image asset names can use up to 64 characters.');
  const lines = source.split(/\r?\n/);
  const renameLabel = ({ line }) => {
    lines[line - 1] = lines[line - 1].replace(/^(\s*[a-z]+\s+)(\"?)[a-z][\w-]*\2(?=\s*\{)/i, (_, prefix, quote) => prefix + quote + after + quote);
  };
  renameLabel(target);
  if (imageAssetKinds.has(target.type)) for (const block of blocks) {
    for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/\b((?:sprite|maskWith)\s*=\s*"?pack-sprites\/)([a-z][\w-]*)(\.sprite\.json)\b/gi,
        (match, prefix, name, suffix) => name === before ? prefix + after + suffix : match);
      if (block.type === 'sprite') lines[number - 1] = lines[number - 1].replace(/^(\s*texture\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
    }
  }
  for (const block of blocks) {
    if (!['sequence', 'pool', 'preset'].includes(block.type)) continue;
    const first = block.body.findIndex(({ text }) => headerPattern.test(text.trim()));
    if (first < 0) continue;
    for (const row of namedBlocks(block.body.slice(first))) {
      if (row.type === 'override' && row.name === before) renameLabel(row);
      if (row.type !== 'play' && row.type !== 'take') continue;
      for (const { number, text } of row.body) if (/^\s*asset\s*=/.test(text)) {
        lines[number - 1] = lines[number - 1].replace(/^(\s*asset\s*=\s*)(\"?)([a-z][\w-]*)\2(?=\s|$)/i,
          (match, prefix, quote, name) => name === before ? prefix + quote + after + quote : match);
      }
    }
  }
  return lines.join(source.includes('\r\n') ? '\r\n' : '\n');
}

export function compileDocument(source, read = () => undefined) {
  if (isPack(source)) return parsePack(source, read);
  return /^\s*use\s/m.test(source) ? parseComposedSpec(source, read) : parseSpec(source);
}
