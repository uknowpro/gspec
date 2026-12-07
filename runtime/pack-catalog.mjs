import { SpecError } from './spec.mjs';
import { imageLayers, generatedSpriteName } from './pack-images.mjs';
import { skinResources } from './ui-skin.mjs';
import { materialResources } from './sprite-material.mjs';
import { environmentResources } from './environment.mjs';
import { tileResources } from './tileset.mjs';
import { kitResources } from './game-kit.mjs';
import { motionSpriteDefinitions } from './actor-rig.mjs';

export const catalogFields = ['tags', 'license', 'origin', 'preset', 'width', 'height', 'fps', 'stems', 'bakeCamera', 'pixelsPerUnit', 'filter', 'compression'];
const rgbFields = ['from', 'to', 'color', 'fill', 'select', 'outlineColor', 'edgeLight', 'endColor', 'particleColorCurve'];

export function readAssetMetadata(block, settings, number, pack) {
  const values = settings(block.body, catalogFields);
  const tags = values.tags ? values.tags.split(',') : [];
  if (tags.length > 12 || new Set(tags).size !== tags.length || tags.some((value) => !/^[a-z][\w-]{0,31}$/i.test(value)))
    throw new SpecError(block.line, 'Use up to twelve distinct tags.');
  if (values.preset && !pack.presets.has(values.preset)) throw new SpecError(block.line, 'Choose an existing pack preset.');
  const config = { tags, ...(values.preset && { preset: values.preset }) };
  for (const [field, limit] of [['license', 120], ['origin', 260]]) if (values[field]) {
    if (values[field].length > limit || /[\u0000-\u001f]/u.test(values[field])) throw new SpecError(block.line, `Use single-line ${field} text up to ${limit} characters.`);
    config[field] = values[field];
  }
  for (const [field, unit, min, max] of [['width', 'px', 16, 4096], ['height', 'px', 16, 4096], ['fps', '', 1, 120]]) {
    if (values[field] === undefined) continue;
    const size = number(values[field], unit, min, max, block.line);
    if (!Number.isInteger(size)) throw new SpecError(block.line, 'Use whole export dimensions and FPS.');
    config[field] = size;
  }
  for (const key of ['stems', 'bakeCamera']) if (values[key] !== undefined) {
    if (!['true', 'false'].includes(values[key])) throw new SpecError(block.line, 'Use true or false for ' + key + '.');
    config[key] = values[key] === 'true';
  }
  if (values.pixelsPerUnit !== undefined) config.pixelsPerUnit = number(values.pixelsPerUnit, '', 1, 10000, block.line);
  for (const [key, options] of [['filter', ['point', 'linear', 'trilinear']], ['compression', ['lossless', 'normal', 'high']]]) {
    if (values[key] === undefined) continue;
    if (!options.includes(values[key])) throw new SpecError(block.line, 'Choose ' + options.join(', ') + ' for ' + key + '.');
    config[key] = values[key];
  }
  return config;
}

function colorRefs(item) {
  return rgbFields.flatMap((field) => typeof item?.[field] === 'string'
    ? [...item[field].matchAll(/\$([a-z][\w-]*)\.[a-z][\w-]*/gi)].map((match) => match[1]) : []);
}

function imageRefs(image) {
  return [...colorRefs(image), ...Object.values(image?.sources ?? {}).map((value) => value?.name),
    image?.emission, ...(image?.stops ?? []).flatMap(colorRefs),
    ...[...imageLayers(image?.layers)].flatMap((layer) => [layer.texture, layer.mask, layer.mapping?.from, layer.mapping?.to, ...colorRefs(layer)])];
}

function assetRefs(asset) {
  const { image, effect } = asset;
  if (image) return imageRefs(image);
  const cues = [...effect?.cues ?? [], ...motionSpriteDefinitions(effect ?? {}), ...(effect?.variants ?? []).map(({ overrides }) => overrides)];
  return [...cues.flatMap((cue) => [generatedSpriteName(cue.sprite), generatedSpriteName(cue.maskWith), generatedSpriteName(cue.areaStencil), ...colorRefs(cue)]),
    ...effect?.keyframes?.flatMap(({ value }) => colorRefs({ color: value })) ?? []];
}

export function catalogItems(pack) {
  const items = [...pack.assets.values()].map((asset) => ({ name: asset.name, kind: asset.kind, type: 'asset', refs: assetRefs(asset) }));
  for (const [type, collection, references] of [
    ['sequence', pack.sequences, ({ plays }) => plays.flatMap(({ asset, pool }) => pool
      ? pack.pools.get(pool)?.takes.map(({ asset }) => asset) ?? [] : asset ? [asset] : [])],
    ['atlas', pack.atlases, ({ cells }) => cells.map(({ sprite }) => sprite)],
    ['skin', pack.skins, (entry) => { const { images, timed } = skinResources(entry); return [...images, ...timed]; }],
    ['material', pack.materials, (entry) => [...materialResources(entry), entry.paletteFrom, entry.paletteTo]],
    ['tileset', pack.tilesets, (entry) => [...tileResources(entry).images]],
    ['environment', pack.environments, (entry) => { const value = environmentResources(entry); return [...value.static, ...value.timed]; }],
    ['gamekit', pack.gameKits, (entry) => [...kitResources(entry)]],
  ]) for (const entry of collection.values()) items.push({ name: entry.name, kind: type, type, refs: references(entry) });
  return items.map((entry) => {
    const { tags = [], license, origin } = pack.assetMetadata?.get(entry.name) ?? {};
    return { ...entry, key: entry.type + ':' + entry.name, line: pack.catalogLines?.get(entry.name),
      tags, license, origin, refs: [...new Set(entry.refs.filter(Boolean))] };
  });
}

export function referencedBy(items, name) {
  const found = new Set([name]);
  for (let i = 0; i < items.length; i++) {
    const size = found.size;
    for (const item of items) if (item.refs.some((ref) => found.has(ref))) found.add(item.name);
    if (found.size === size) break;
  }
  return items.filter((item) => item.name !== name && found.has(item.name));
}
