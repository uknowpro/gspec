import { missingComponentPaths, parseComposedSpec } from './components.mjs';
import { parseSpec, readSpecCommands, SpecError } from './spec.mjs';
import { formatInputValue, readInputValue, resolveParameters } from './parameters.mjs';
import { sourceRows } from './spec-structure.mjs';
import { generatedSpriteName, imageAssetKinds, imageLayers, rasterizePackImage, readPackImage } from './pack-images.mjs';
import { readAtlasOptions } from './pack-sprite-layers.mjs';
import { packFields } from './pack-authoring.mjs';
import { buildPalette } from './pack-palettes.mjs';
import { readUISkin } from './ui-skin.mjs';
import { motionSpriteDefinitions } from './actor-rig.mjs';
import { readSpriteMaterial, spriteMaterialFields } from './sprite-material.mjs';
import { readTileset, tileResources } from './tileset.mjs';
import { readEnvironment } from './environment.mjs';
import { readGameKit } from './game-kit.mjs';
import { readAssetMetadata } from './pack-catalog.mjs';
import { formatEffectBlocks } from './spec-authoring.mjs';

const headerPattern = /^([a-z]+)\s+(?:"([a-z][\w-]*)"|([a-z][\w-]*))\s*\{$/i;
const assetPath = /^(?:[a-z\d][\w.-]*\/)*[a-z\d][\w.-]*\.gspec$/i;
const assetTypes = new Set(['effect', 'sound', 'motion', 'asset', ...imageAssetKinds]);
const sharedCommands = new Set(['input', 'derive', 'require']);
const identifier = /^[a-z][\w-]*$/i;
const importLimit = 24;
const packProducts = ['atlas', 'pool', 'sequence', 'ui', 'material', 'tileset', 'environment', 'gamekit'];

function splitFields(rows) {
  const first = rows.findIndex(({ text }) => headerPattern.test(text.trim()));
  return first < 0 ? [rows, []] : [rows.slice(0, first), rows.slice(first)];
}

export function isPack(source) {
  return /^\s*pack\s/i.test((sourceRows(source).find(({ text }) => !/^\s*gspec\b/i.test(text)))?.text ?? '');
}

export function isPackDocument(source) {
  return /^(?:pack|texture|sprite|palette|mask)\s/i.test(sourceRows(source).find(({ text }) => !/^\s*gspec\b/i.test(text))?.text.trim() ?? '');
}

export function readPackBlocks(source) {
  const rows = sourceRows(source);
  if (/^gspec\b/i.test(rows[0]?.text.trim() ?? '')) {
    const version = rows.shift();
    if (!/^gspec\s+1$/.test(version.text.trim())) throw new SpecError(version.number, 'Unsupported pack language version. Use gspec 1.');
  }
  const header = rows.shift();
  const root = headerPattern.exec(header?.text.trim() ?? '');
  if (!root || root[1] !== 'pack' && !imageAssetKinds.has(root[1])) throw new SpecError(header?.number ?? 1, 'Expected a named pack or image asset.');
  const footer = rows.pop();
  if (footer?.text.trim() !== '}') throw new SpecError(footer?.number ?? header.number, 'Close the pack with }.');
  if (root[1] !== 'pack') {
    const image = namedBlocks([header, ...rows, footer])[0];
    return { ...image, blocks: [image] };
  }
  return { name: root[2] ?? root[3], line: header.number, end: footer.number, blocks: namedBlocks(rows) };
}

export function formatPackBlocks(source) {
  const { blocks } = readPackBlocks(source);
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const rows = source.split(/\r?\n/);
  const shared = new Map(blocks.filter(({ type }) => ['input', 'derive', 'palette'].includes(type))
    .map(({ type, name }) => [name, type === 'derive' ? 'derived' : 'input']));
  for (const { type, name, line, end } of [...blocks].reverse()) {
    if (!['effect', 'motion', 'sound'].includes(type)) continue;
    const block = formatEffectBlocks(['effect "' + name + '" {', ...rows.slice(line, end)].join('\n'), shared);
    const body = block.split('\n').slice(3, -2).map((text) => text ? '  ' + text : '');
    rows.splice(line, end - line - 1, ...body);
  }
  return rows.join(newline);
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

function imageBlocks(rows, kind, depth = 1) {
  if (depth > 4) throw new SpecError(rows[0]?.number ?? 1, 'Use at most four levels of sprite layers.');
  const types = kind === 'texture' ? ['stop'] : kind === 'sprite' ? (depth === 1 ? ['layer', 'group', 'anchor'] : ['layer', 'group']) : ['layer'];
  return namedBlocks(rows).map((block) => {
    if (!types.includes(block.type)) throw new SpecError(block.line, 'Expected ' + types.join(', ') + ' in ' + kind + '.');
    const first = block.type === 'group' ? block.body.findIndex(({ text }) => headerPattern.test(text.trim())) : -1;
    const key = kind === 'mask' ? 'maskLayer' : block.type;
    return { ...block, fields: packSettings(first < 0 ? block.body : block.body.slice(0, first), packFields[key]),
      ...(block.type === 'group' && { children: first < 0 ? [] : imageBlocks(block.body.slice(first), kind, depth + 1) }) };
  });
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
  const settings = packSettings(block.body.slice(0, first), packFields.sequence);
  const length = packTime(settings.length, block.line, 1);
  const ramp = settings.ramp?.split('/');
  if ((settings.tileset === undefined) !== (settings.layout === undefined) ||
      !settings.tileset && [settings.ambient, settings.ramp].some((value) => value !== undefined) ||
      ramp && (ramp.length < 2 || ramp.length > 16 || !ramp.every((color) => /^#[\da-f]{6}$/i.test(color)))) {
    throw new SpecError(block.line, 'Choose both a tileset and layout for room lighting. A ramp uses 2–16 slash-separated RGB colors.');
  }
  const plays = new Map();
  for (const play of namedBlocks(block.body.slice(first))) {
    const { name, line } = play;
    if (play.type !== 'play' || plays.has(name) || plays.size >= 64) throw new SpecError(line, 'Use up to 64 uniquely named play blocks.');
    const fields = packSettings(play.body, packFields.play);
    const { asset, at, after, on, stop, material, cell } = fields;
    if (cell !== undefined && (!settings.tileset || !/^\d{1,3},\d{1,3}$/.test(cell))) {
      throw new SpecError(line, 'A play cell requires a room and zero-based column,row.');
    }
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
      ...(cell !== undefined && { cell: cell.split(',').map(Number) }),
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
  const budgets = {};
  for (const [key, max] of [['visualLimit', 5000], ['particleLimit', 40000]]) {
    if (settings[key] === undefined) continue;
    budgets[key] = packNumber(settings[key], '', 1, max, block.line);
    if (!Number.isInteger(budgets[key])) throw new SpecError(block.line, 'Sequence render limits must be integers.');
  }
  return { name: block.name, length, plays: sorted, voiceLimit, ...budgets,
    ...(settings.tileset && { room: { tileset: settings.tileset, layout: settings.layout,
      ambient: packNumber(settings.ambient ?? '100%', '%', 10, 100, block.line) / 100, ...(ramp && { ramp }) } }) };
}

function readPool(block, assets) {
  const first = block.body.findIndex(({ text }) => headerPattern.test(text.trim()));
  if (first < 0) throw new SpecError(block.line, 'A sound pool needs at least one take.');
  const { recent = '0' } = packSettings(block.body.slice(0, first), packFields.pool);
  const memory = packNumber(recent, '', 0, 32, block.line);
  if (!Number.isInteger(memory)) throw new SpecError(block.line, 'Recent take count must be an integer.');
  const names = new Set();
  const takes = namedBlocks(block.body.slice(first)).map((entry) => {
    const { name, line } = entry;
    if (entry.type !== 'take' || names.has(name) || names.size >= 32) throw new SpecError(line, 'Use up to 32 distinct take blocks.');
    names.add(name);
    const { asset, material, weight = '1', minImpact = '0px/s' } = packSettings(entry.body, packFields.take);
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
      const { path, kind, source: sourceName } = packSettings(block.body, packFields.asset);
      if (!assetPath.test(path ?? '') || kind !== undefined && (kind === 'asset' || !assetTypes.has(kind)) || sourceName !== undefined && !identifier.test(sourceName)) {
        throw new SpecError(line, 'Provide a project-relative .gspec path, with an optional asset kind and source name.');
      }
      assets.set(name, { name, kind, path, sourceName, line, end });
    } else if (imageAssetKinds.has(type)) {
      if (name.length > 64) throw new SpecError(line, 'Image asset names can use up to 64 characters.');
      assets.set(name, { name, kind: type, line, end, block });
    } else {
      const body = lines.slice(line, end);
      assets.set(name, { name, kind: type, line, end, source: '\n'.repeat(line - 1) + 'effect "' + name + '" {\n' + body.join('\n') });
    }
  }
  if (!assets.size && !blocks.some(({ type }) => ['tileset', 'environment', 'gamekit'].includes(type)))
    throw new SpecError(1, 'A pack needs at least one asset, tileset, environment, or game kit.');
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
    try {
      const definition = definitions[name];
      const value = readInputValue(definition, raw, true);
      if (definition.type === 'palette') {
        const defaults = Object.keys(definition.default);
        const missing = defaults.filter((slot) => !Object.hasOwn(value, slot));
        if (missing.length) throw new RangeError('Palette is missing ' + missing.join(', ') + '.');
        const order = [...new Set([...defaults, ...Object.keys(value)])];
        return [name, Object.fromEntries(order.map((slot) => [slot, value[slot]]))];
      }
      return [name, value];
    }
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
  const settings = packSettings(first < 0 ? block.body : block.body.slice(0, first), packFields.preset);
  const overrides = new Map();
  for (const entry of first < 0 ? [] : namedBlocks(block.body.slice(first))) {
    const asset = assets.get(entry.name);
    if (entry.type !== 'override' || !asset || overrides.has(entry.name)) {
      throw new SpecError(entry.line, 'Override each existing asset at most once.');
    }
    const { inputs: raw, variant } = packSettings(entry.body, packFields.override);
    if (variant && (!asset.effect || variant !== 'base' && !asset.effect.variants?.some(({ name }) => name === variant))) {
      throw new SpecError(entry.line, 'Unknown variant on ' + entry.name + ': ' + variant + '.');
    }
    overrides.set(entry.name, { inputs: presetValues(raw, inputDefinitions(asset, inputs), entry.line), variant });
  }
  return { name: block.name, inputs: presetValues(settings.inputs, inputs, block.line), overrides };
}

function referenceError(line, path, error) {
  const related = [{ path, line: error.line ?? 1 }, ...error.related ?? []];
  const problem = new SpecError(line, path + (error.line ? ':' + error.line : '') + ' — ' + error.message);
  problem.related = related;
  return problem;
}

function mapEffectImages(effect, map) {
  function fields(source) {
    const current = { ...source };
    for (const key of ['sprite', 'maskWith', 'areaStencil']) if (generatedSpriteName(source[key])) current[key] = map(source[key]);
    return current;
  }
  return { ...effect, ...(effect.cues && { cues: effect.cues.map(fields) }),
    ...(effect.motions && { motions: effect.motions.map(fields) }),
    ...(effect.equipment && { equipment: effect.equipment.map(fields) }), ...(effect.actorViews && { actorViews: effect.actorViews.map(fields) }),
    ...(effect.variants && { variants: effect.variants.map((variant) => ({ ...variant, overrides: fields(variant.overrides) })) }) };
}

function importAsset(asset, imported, imageSources) {
  if (imported.assets.size > 1 && !asset.sourceName) throw new SpecError(imported.line, 'Select a source asset name when importing a pack.');
  const sourceName = asset.sourceName ?? imported.assets.keys().next().value;
  const chosen = imported.assets.get(sourceName);
  if (!chosen || !imported.exports.has(sourceName)) throw new SpecError(chosen?.line ?? imported.line, 'No exported asset named ' + sourceName + '.');
  if (asset.kind && asset.kind !== chosen.kind) throw new SpecError(chosen.line, 'Expected ' + asset.kind + ' but ' + sourceName + ' is ' + chosen.kind + '.');
  asset.kind = chosen.kind;
  if (chosen.palette) {
    asset.palette = chosen.palette;
    asset.image = chosen.image;
  } else if (chosen.image) {
    asset.image = chosen.image;
    asset.imported = { pack: imported, name: sourceName };
  } else {
    const effect = mapEffectImages(chosen.effect, (path) => {
      const name = generatedSpriteName(path);
      const key = asset.name + '/' + name;
      imageSources.set(key, { pack: imported, name });
      return 'pack-sprites/' + key + '.sprite.json';
    });
    asset.effect = { ...effect, name: asset.name };
  }
}

function checkImportPath(path, active, line) {
  if (active.includes(path)) throw new SpecError(line, 'Pack imports form a cycle: ' + [...active, path].join(' → ') + '.');
  if (active.length >= importLimit) throw new SpecError(line, 'Pack imports exceed ' + importLimit + ' levels.');
}

export function parsePack(source, read = () => undefined) {
  return parsePackTree(source, read, [], new Map());
}

function parsePackTree(source, read, active, compiled) {
  const root = readPackBlocks(source);
  const { name, blocks } = root;
  const shared = sharedSettings(source, root);
  const assets = declarations(source, blocks);
  const imageSources = new Map();
  const effectSources = new Map();
  for (const asset of assets.values()) {
    if (!asset.path) continue;
    const text = read(asset.path);
    if (typeof text !== 'string') throw new SpecError(asset.line, 'Pack asset not found: ' + asset.path + '.');
    if (!isPackDocument(text)) { effectSources.set(asset.name, text); continue; }
    try {
      checkImportPath(asset.path, active, asset.line);
      if (!compiled.has(asset.path)) compiled.set(asset.path, parsePackTree(text, read, [...active, asset.path], compiled));
      importAsset(asset, compiled.get(asset.path), imageSources);
    } catch (error) { throw referenceError(asset.line, asset.path, error); }
  }
  for (const asset of assets.values()) {
    if (asset.kind !== 'palette' || effectSources.has(asset.name)) continue;
    if (asset.block) {
      const { body } = asset.block;
      const first = body.findIndex(({ text }) => headerPattern.test(text.trim()));
      const operations = first < 0 ? [] : namedBlocks(body.slice(first));
      if (operations.some(({ type }) => type !== 'shade' && type !== 'ramp')) throw new SpecError(asset.line, 'Use shade and ramp blocks inside a palette.');
      asset.palette = buildPalette(packSettings(first < 0 ? body : body.slice(0, first), packFields.palette),
        operations.map((operation) => ({ ...operation, fields: packSettings(operation.body, packFields[operation.type]) })), asset.line);
      asset.image = { width: Object.keys(asset.palette).length, height: 1, colors: asset.palette };
      delete asset.block;
    }
    if (Object.hasOwn(shared.inputs, asset.name)) throw new SpecError(asset.line, 'Palette conflicts with input ' + asset.name + '.');
    shared.inputs[asset.name] = { name: asset.name, type: 'palette', default: asset.palette };
    shared.commands.push({ name: 'input', assignments: ['name=' + asset.name, 'type=palette', 'default=' + formatInputValue(asset.palette)].map((word) => ({ word })) });
  }
  let imageWork = 0;
  for (const asset of assets.values()) {
    if (asset.image || asset.effect) continue;
    if (asset.block) {
      const { body } = asset.block;
      const first = body.findIndex(({ text }) => headerPattern.test(text.trim()));
      const layers = first < 0 ? [] : imageBlocks(body.slice(first), asset.kind);
      asset.image = readPackImage(asset.block, packSettings(first < 0 ? body : body.slice(0, first), packFields[asset.kind]),
        layers, shared.inputs, packTime, packNumber);
      const animation = asset.image.animation;
      imageWork += asset.image.width * asset.image.height * (asset.image.layers
        ? [...imageLayers(asset.image.layers)].length : animation ? Math.ceil(animation.durationMs * animation.fps / 1000) : 1);
      if (imageWork > 16_000_000) throw new SpecError(asset.line, 'Generated images exceed the pack pixel budget.');
      delete asset.block;
      continue;
    }
    const text = asset.path ? effectSources.get(asset.name) : asset.source;
    try {
      if (asset.sourceName !== undefined || imageAssetKinds.has(asset.kind)) throw new SpecError(asset.line, 'Select a pack or an image document for this import.');
      asset.kind ??= 'effect';
      const effect = parseComposedSpec(withSharedSettings(text, shared.commands), read);
      if (asset.kind === 'sound' && (!effect.timeline || effect.motions?.length ||
          effect.cues.some(({ visual }) => visual !== 'none') || effect.variants?.some(({ overrides }) => overrides.visual && overrides.visual !== 'none') ||
          !effect.music && !effect.cues.some(({ audio }) => audio !== 'none') && !effect.variants?.some(({ overrides }) => overrides.audio && overrides.audio !== 'none'))) {
        throw new SpecError(asset.line, 'A sound asset needs a cue timeline with audio and without visual or motion cues.');
      }
      if (asset.kind === 'motion' && !effect.motionclip) throw new SpecError(asset.line, 'A motion asset needs a motionclip and cel rows.');
      asset.effect = { ...effect, name: asset.name };
    } catch (error) {
      if (asset.path) throw referenceError(asset.line, asset.path, error);
      throw error;
    }
  }
  const checkedSources = new Set();
  function checkImageSources(asset, active) {
    const { image } = asset;
    if (checkedSources.has(asset.name) || asset.imported || !image) return;
    if (active.includes(asset.name)) throw new SpecError(asset.line, 'Image dependencies form a cycle: ' + [...active, asset.name].join(' → ') + '.');
    const references = [
      ...Object.values(image.sources ?? {}).map((source) => source?.name),
      ...[...imageLayers(image.layers)].flatMap(({ texture, mask }) => [texture, mask]),
      image.emission,
    ];
    for (const name of references) {
      if (name === undefined) continue;
      const input = assets.get(name);
      if (!['texture', 'mask'].includes(input?.kind)) throw new SpecError(asset.line, 'Unknown pack texture or mask: ' + name + '.');
      checkImageSources(input, [...active, asset.name]);
    }
    checkedSources.add(asset.name);
  }
  for (const asset of assets.values()) {
    checkImageSources(asset, []);
    const effect = asset.effect;
    if (!effect) continue;
    for (const fields of [...effect.cues ?? [], ...motionSpriteDefinitions(effect), ...(effect.variants ?? []).map(({ overrides }) => overrides)]) {
      for (const path of [fields.sprite, fields.maskWith, fields.areaStencil]) {
        const name = generatedSpriteName(path);
        if (name && !assets.get(name)?.image && !imageSources.has(name)) throw new SpecError(asset.line, 'Unknown generated image: ' + name + '.');
      }
    }
  }
  const sequences = new Map();
  const presets = new Map();
  const pools = new Map();
  const atlases = new Map();
  const skins = new Map();
  const materials = new Map();
  const tilesets = new Map();
  const environments = new Map();
  const gameKits = new Map();
  const exports = new Set();
  for (const block of blocks.filter(({ type }) => type === 'pool')) {
    if (assets.has(block.name) || pools.has(block.name)) throw new SpecError(block.line, 'Duplicate pack name: ' + block.name + '.');
    pools.set(block.name, readPool(block, assets));
  }
  for (const block of blocks) {
    if (block.type === 'gamekit') {
      if (assets.has(block.name) || gameKits.has(block.name) || block.name.length > 64 ||
        blocks.some((entry) => entry.type !== block.type && packProducts.includes(entry.type) && entry.name === block.name))
        throw new SpecError(block.line, 'Use a unique game kit name up to 64 characters.');
      gameKits.set(block.name, readGameKit(block, assets, splitFields, packSettings, namedBlocks, packNumber));
      continue;
    }
    if (block.type === 'environment') {
      if (assets.has(block.name) || environments.has(block.name) || block.name.length > 64 ||
        blocks.some((entry) => entry.type !== block.type && packProducts.includes(entry.type) && entry.name === block.name))
        throw new SpecError(block.line, 'Use a unique environment name up to 64 characters.');
      environments.set(block.name, readEnvironment(block, assets, splitFields, packSettings, namedBlocks, packNumber));
      continue;
    }
    if (block.type === 'tileset') {
      if (assets.has(block.name) || tilesets.has(block.name) || block.name.length > 64 ||
        blocks.some((entry) => ['atlas', 'pool', 'sequence', 'ui', 'material'].includes(entry.type) && entry.name === block.name))
        throw new SpecError(block.line, 'Use a unique tileset name up to 64 characters.');
      tilesets.set(block.name, readTileset(block, assets, splitFields, packSettings, namedBlocks));
      continue;
    }
    if (block.type === 'material') {
      if (assets.has(block.name) || materials.has(block.name) || block.name.length > 64 ||
        blocks.some((entry) => ['atlas', 'pool', 'sequence', 'ui'].includes(entry.type) && entry.name === block.name))
        throw new SpecError(block.line, 'Use a unique material name up to 64 characters.');
      materials.set(block.name, readSpriteMaterial(block.name, packSettings(block.body, spriteMaterialFields), assets, packNumber, block.line));
      continue;
    }
    if (block.type === 'ui') {
      if (assets.has(block.name) || skins.has(block.name) || block.name.length > 64 ||
        blocks.some((entry) => ['atlas', 'pool', 'sequence'].includes(entry.type) && entry.name === block.name))
        throw new SpecError(block.line, 'Use a unique UI skin name up to 64 characters.');
      skins.set(block.name, readUISkin(block, assets, namedBlocks, packSettings));
      continue;
    }
    if (block.type === 'atlas') {
      if (atlases.has(block.name) || assets.has(block.name) || block.name.length > 64) throw new SpecError(block.line, 'Use a unique atlas name up to 64 characters.');
      const first = block.body.findIndex(({ text }) => headerPattern.test(text.trim()));
      const cells = first < 0 ? [] : namedBlocks(block.body.slice(first));
      const options = readAtlasOptions(packSettings(first < 0 ? block.body : block.body.slice(0, first), packFields.atlas), block.line, packNumber);
      if (!cells.length || cells.length > 64 || new Set(cells.map(({ name }) => name)).size !== cells.length) throw new SpecError(block.line, 'An atlas needs 1–64 uniquely named cells.');
      const members = cells.map((cell) => {
        if (cell.type !== 'cell' || cell.name.length > 64) throw new SpecError(cell.line, 'Use cell blocks with names up to 64 characters.');
        const { sprite } = packSettings(cell.body, packFields.cell);
        if (assets.get(sprite)?.kind !== 'sprite') throw new SpecError(cell.line, 'Choose a pack sprite for this atlas cell.');
        return { name: cell.name, sprite };
      });
      atlases.set(block.name, { name: block.name, ...options, cells: members });
      continue;
    }
    if (assetTypes.has(block.type) || sharedCommands.has(block.type) || ['pool', 'bus', 'meta'].includes(block.type)) continue;
    if (block.type === 'export') {
      if (block.body.length || exports.has(block.name) || !assets.has(block.name)) throw new SpecError(block.line, 'Export an existing asset once, with an empty export block.');
      exports.add(block.name);
      continue;
    }
    if (block.type === 'preset') {
      if (presets.has(block.name)) throw new SpecError(block.line, 'Duplicate pack preset: ' + block.name + '.');
      presets.set(block.name, readPackPreset(block, assets, shared.inputs));
      continue;
    }
    if (block.type !== 'sequence') throw new SpecError(block.line, 'Unknown pack block: ' + block.type + '.');
    if (sequences.has(block.name) || assets.has(block.name) || pools.has(block.name)) throw new SpecError(block.line, 'Duplicate pack name: ' + block.name + '.');
    sequences.set(block.name, readSequence(block, assets, pools));
  }
  const catalogLines = new Map(blocks.filter(({ type }) => assetTypes.has(type) || packProducts.includes(type)).map((entry) => [entry.name, entry.line]));
  for (const [name, sequence] of sequences) if (sequence.room) {
    const tiles = tilesets.get(sequence.room.tileset);
    const grid = tiles && Object.hasOwn(tiles.layouts, sequence.room.layout) && tiles.layouts[sequence.room.layout];
    if (!grid) throw new SpecError(catalogLines.get(name), 'A room needs an existing terrain layout.');
    for (const play of sequence.plays) if (play.cell && !grid[play.cell[1]]?.[play.cell[0]]) {
      throw new SpecError(play.line, 'Choose an occupied room cell for this play.');
    }
  }
  const assetMetadata = new Map();
  for (const block of blocks.filter(({ type }) => type === 'meta')) {
    if (!catalogLines.has(block.name) || assetMetadata.has(block.name)) throw new SpecError(block.line, 'Choose one existing catalog asset for this metadata.');
    assetMetadata.set(block.name, readAssetMetadata(block, packSettings, packNumber, { presets }));
  }
  return { kind: 'pack', version: 1, name, line: root.line, assets, sequences, inputs: shared.inputs, presets, pools, atlases, skins, materials, tilesets, environments, gameKits, buses: shared.buses,
    exports: exports.size ? exports : new Set(assets.keys()), imageSources, assetMetadata, catalogLines };
}

export function packDependencies(source, read = () => undefined) {
  const paths = new Set();
  const visited = new Set();
  function visit(document, active) {
    const assets = declarations(document, readPackBlocks(document).blocks);
    for (const asset of assets.values()) {
      if (asset.block) continue;
      const text = asset.path ? read(asset.path) : asset.source;
      if (typeof text !== 'string') paths.add(asset.path);
      else if (isPackDocument(text)) {
        checkImportPath(asset.path, active, asset.line);
        if (visited.has(asset.path)) continue;
        try { visit(text, [...active, asset.path]); }
        catch (error) { throw referenceError(asset.line, asset.path, error); }
        visited.add(asset.path);
      } else for (const path of missingComponentPaths(text, read)) paths.add(path);
    }
  }
  visit(source, []);
  return [...paths];
}

export function packAsset(pack, name) {
  const asset = pack.assets.get(name);
  if (!asset) throw new RangeError('Unknown GSpec pack asset: ' + name);
  return asset;
}

export function packPNGReferences(pack) {
  const paths = new Set();
  const visited = new Set();
  function visit(document) {
    if (visited.has(document)) return;
    visited.add(document);
    for (const asset of document.assets.values()) {
      if (asset.imported) visit(asset.imported.pack);
      else for (const layer of imageLayers(asset.image?.layers)) if (layer.png) paths.add(layer.png);
    }
    for (const dependency of document.imageSources.values()) visit(dependency.pack);
    for (const tileset of document.tilesets.values()) for (const path of tileResources(tileset).pngs) paths.add(path);
  }
  visit(pack);
  return paths;
}

function inputDefinitions(asset, inputs) {
  if (asset.effect) return asset.effect.inputs ?? {};
  if (!asset.imported) return inputs;
  return inputDefinitions(asset.imported.pack.assets.get(asset.imported.name), asset.imported.pack.inputs);
}

function sharedInputs(pack, preset, inputs, line) {
  const named = preset === undefined ? undefined : pack.presets.get(preset);
  if (preset !== undefined && !named) throw new RangeError('Unknown GSpec pack preset: ' + preset);
  return { named, values: { ...named?.inputs, ...validateValues(inputs, pack.inputs, line) } };
}

function applicableInputs(values, definitions) {
  return Object.fromEntries(Object.entries(values).filter(([key]) => Object.hasOwn(definitions, key)));
}

export function resolvePackAsset(pack, name, { preset, inputs, overrides } = {}) {
  const asset = packAsset(pack, name);
  preset ??= pack.assetMetadata?.get(name)?.preset;
  const { named, values } = sharedInputs(pack, preset, inputs, asset.line);
  const specific = named?.overrides.get(name);
  const explicit = overrides?.[name];
  const definitions = inputDefinitions(asset, pack.inputs);
  const shared = applicableInputs(values, definitions);
  const settings = { ...shared,
    ...specific?.inputs, ...explicit?.inputs };
  const overridesApplied = Object.fromEntries(Object.keys(settings).map((key) => [key, {
    base: Object.hasOwn(shared, key) ? shared[key] : definitions[key]?.default,
    value: settings[key], source: explicit?.inputs && Object.hasOwn(explicit.inputs, key) ? 'asset' : specific?.inputs && Object.hasOwn(specific.inputs, key) ? 'asset preset' : 'shared',
  }]));
  return { asset, inputs: validateValues(settings, definitions, asset.line), variant: explicit?.variant ?? specific?.variant, overridesApplied };
}

export function packImageRenderer(pack, settings = {}, pngs = new Map()) {
  const cache = new Map();
  const override = settings.texture;
  if (override !== undefined && (!override || typeof override !== 'object' || Array.isArray(override) ||
    !Object.hasOwn(override, 'asset') || pack.assets.get(override.asset)?.kind !== 'texture' ||
    Object.keys(override).some((key) => !['asset', 'width', 'height', 'seed'].includes(key)) ||
    ['width', 'height', 'seed'].some((key) => override[key] !== undefined && (!Number.isInteger(override[key]) ||
      override[key] < (key === 'seed' ? 0 : 1) || override[key] > (key === 'seed' ? 4294967295 : 512))))) {
    throw new RangeError('Texture overrides need an existing texture asset, optional 1–512 dimensions, or an unsigned 32-bit seed.');
  }
  return function render(name, time = 0) {
    const remembered = cache.get(name);
    if (remembered?.time === time) return remembered.result;
    const routed = pack.imageSources?.get(name);
    if (routed) {
      const { values } = sharedInputs(pack, settings.preset, settings.inputs, 1);
      const result = packImageRenderer(routed.pack, { inputs: applicableInputs(values, routed.pack.inputs) }, pngs)(routed.name, time);
      cache.set(name, { time, result });
      return result;
    }
    const { asset, inputs } = resolvePackAsset(pack, name, settings);
    if (!asset.image) throw new RangeError('Choose a texture or sprite asset.');
    if (asset.imported) {
      const linked = asset.imported;
      const texture = override?.asset === name ? { ...override, asset: linked.name } : undefined;
      const exported = packImageRenderer(linked.pack, { inputs: applicableInputs(inputs, linked.pack.inputs), overrides: { [linked.name]: { inputs } }, texture }, pngs)(linked.name, time);
      const result = { ...exported, metadata: { ...exported.metadata, name } };
      cache.set(name, { time, result });
      return result;
    }
    const lookup = resolveParameters({ inputs: pack.inputs }, inputs);
    const colors = asset.palette ? lookup(name).value : undefined;
    const image = colors ? { ...asset.image, width: Object.keys(colors).length, colors } : { ...asset.image };
    if (override?.asset === name) for (const key of ['width', 'height', 'seed']) if (override[key] !== undefined) image[key] = override[key];
    if (image.animation && image.width * image.height * Math.ceil(image.animation.durationMs * image.animation.fps / 1000) > 16_000_000) {
      throw new RangeError('Animated texture exceeds the image pixel budget.');
    }
    const data = rasterizePackImage(image, lookup, (texture) => render(texture, time), time, (path) => {
      const png = pngs.get(path);
      if (!png?.pixels) throw png instanceof Error ? png : new RangeError('Could not read PNG layer: ' + path + '.');
      return png;
    });
    const { width, height, pivot, border } = image;
    const result = { ...data, metadata: { version: 1, name, kind: asset.kind, width, height, ...(pivot && { pivot, border }),
      ...(colors && { swatches: Object.entries(colors).map(([name, color]) => ({ name, color })) }),
      ...(image.anchors && Object.keys(image.anchors).length > 0 && { anchors: image.anchors }),
      ...(image.mode && { mode: image.mode }), ...(asset.kind === 'texture' && { repeatX: image.repeatX, repeatY: image.repeatY }),
      ...(asset.kind === 'mask' && { expand: image.expand, feather: image.feather, ...(image.mode === 'distance' && { spread: image.spread }) }),
      ...(['noise', 'cells'].includes(image.mode) && { seed: image.seed }),
      ...(image.animation && { animation: image.animation }), ...(image.sources && { channels: image.sources }) } };
    cache.set(name, { time, result });
    return result;
  };
}

export function renamePackAsset(source, before, after) {
  if (!/^[a-z][\w-]*$/i.test(after)) throw new RangeError('Use a valid asset name.');
  const { blocks } = readPackBlocks(source);
  const target = blocks.find(({ type, name }) => assetTypes.has(type) && name === before);
  if (!target || blocks.some(({ type, name }) => (assetTypes.has(type) || packProducts.includes(type)) && name === after)) {
    throw new RangeError('Use a unique name for an existing asset.');
  }
  if (imageAssetKinds.has(target.type) && after.length > 64) throw new RangeError('Image asset names can use up to 64 characters.');
  const lines = source.split(/\r?\n/);
  const renameLabel = ({ line }) => {
    lines[line - 1] = lines[line - 1].replace(/^(\s*[a-z]+\s+)(\"?)[a-z][\w-]*\2(?=\s*\{)/i, (_, prefix, quote) => prefix + quote + after + quote);
  };
  renameLabel(target);
  for (const block of blocks) {
    if (block.type === 'gamekit') for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/^(\s*(?:sprite|motion|asset|texture)\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
    }
    if (block.type === 'environment') for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/^(\s*(?:sprite|visual|sound|blocker)\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
    }
    if (block.type === 'tileset') for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/^(\s*sheet\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
    }
    if (block.type === 'sequence') for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/^(\s*tileset\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
    }
    if (block.type === 'material') for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/^(\s*(?:sprite|normalMap|emissionMap|noise|backdrop|effectMask|distortionMap|paletteFrom|paletteTo)\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
    }
    if (block.type === 'ui') for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/^(\s*(?:normal|hover|pressed|disabled|focus|sprite|track|fill|motion|sound)\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
    }
    if (block.type === 'atlas') for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/^(\s*sprite\s*=\s*)("?)([a-z][\w-]*)\2(?=\s|$)/i,
        (match, prefix, quote, name) => name === before ? prefix + quote + after + quote : match);
    }
    for (const { number } of block.body) {
      lines[number - 1] = lines[number - 1].replace(/\b((?:sprite|maskWith|areaStencil)\s*=\s*"?pack-sprites\/)([a-z][\w-]*)(\.sprite\.json)\b/gi,
        (match, prefix, name, suffix) => name === before ? prefix + after + suffix : match);
      if (block.type === 'sprite' || block.type === 'mask') lines[number - 1] = lines[number - 1].replace(/^(\s*(?:texture|mask|emission)\s*=\s*)("?)([a-z][\w-]*)\2(\s*(?:(?:\/\/|#).*)?)$/i,
        (match, prefix, quote, name, tail) => name === before ? prefix + quote + after + quote + tail : match);
      if (block.type === 'texture') lines[number - 1] = lines[number - 1].replace(/^(\s*[rgba]\s*=\s*"?)([a-z][\w-]*)(\.[rgba](?="|\s|$))/i,
        (match, prefix, name, suffix) => name === before ? prefix + after + suffix : match);
      if (target.type === 'palette' || target.type === 'asset') {
        lines[number - 1] = lines[number - 1]
          .replace(/(\$|\binput\.)([a-z][\w-]*)(?=\.[a-z][\w-]*)/gi,
            (match, prefix, name) => name === before ? prefix + after : match)
          .replace(/^(\s*map(?:From|To)\s*=\s*"?)([a-z][\w-]*)(?="?\s|"?$)/i,
            (match, prefix, name) => name === before ? prefix + after : match)
          .replace(/(\binputs\s*=\s*"?)([^\s"]+)/i, (_, prefix, list) => prefix + list.split(',').map((entry) => {
            const separator = entry.indexOf(':');
            return separator >= 0 && entry.slice(0, separator) === before ? after + entry.slice(separator) : entry;
          }).join(','));
      }
    }
  }
  for (const block of blocks) {
    if (['export', 'meta'].includes(block.type) && block.name === before) renameLabel(block);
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
  if (isPackDocument(source)) return parsePack(source, read);
  return /^\s*use\s/m.test(source) ? parseComposedSpec(source, read) : parseSpec(source);
}

export function renamePackImports(source, ownerPath, before, after) {
  if (!source.includes(ownerPath) || !isPackDocument(source)) return source;
  if (!identifier.test(after)) throw new RangeError('Use a valid asset name.');
  const lines = source.split(/\r?\n/);
  for (const block of readPackBlocks(source).blocks) {
    if (block.type !== 'asset') continue;
    const { path, source: name } = packSettings(block.body, packFields.asset);
    if (path !== ownerPath || name !== before) continue;
    const row = block.body.find(({ text }) => /^\s*source\s*=/.test(text));
    lines[row.number - 1] = lines[row.number - 1].replace(/^(\s*source\s*=\s*)("?)[a-z][\w-]*\2(?=\s|$)/i,
      (_, prefix, quote) => prefix + quote + after + quote);
  }
  return lines.join(source.includes('\r\n') ? '\r\n' : '\n');
}
