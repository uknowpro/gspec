import { cueFields } from './spec.mjs';
import { sourceRows } from './spec-structure.mjs';
import { uiWidgetFields } from './ui-skin.mjs';
import { spriteMaterialFields } from './sprite-material.mjs';
import { tileFields, tilesetFields, tilesetLayoutFields } from './tileset.mjs';
import { environmentBlocks, environmentFields } from './environment.mjs';
import { gameKitBlocks, gameKitFields } from './game-kit.mjs';
import { catalogFields } from './pack-catalog.mjs';

const geometry = ['shape', 'x', 'y', 'width', 'height', 'radius', 'fill', 'texture', 'points'];
const transform = ['offsetX', 'offsetY', 'rotate', 'opacity', 'blend', 'flipX', 'flipY', 'alignX', 'alignY', 'snap'];

export const packFields = Object.freeze({
  asset: ['path', 'kind', 'source'],
  texture: ['width', 'height', 'mode', 'from', 'to', 'seed', 'cells', 'angle', 'detail', 'roughness', 'warp', 'thickness', 'repeatX', 'repeatY', 'loop', 'fps', 'scrollX', 'scrollY', 'turns', 'r', 'g', 'b', 'a'],
  stop: ['at', 'color'],
  sprite: ['width', 'height', 'pivot', 'border', 'emission', 'silhouette'],
  layer: [...geometry, ...transform, 'png', 'thickness', 'outline', 'mapFrom', 'mapTo', 'mask', 'select', 'tolerance', 'brightness', 'hue', 'saturation'],
  group: transform,
  anchor: ['at'],
  atlas: ['trim', 'padding', 'alphaThreshold', 'deduplicate', 'limit'],
  cell: ['sprite'],
  mask: ['width', 'height', 'mode', 'expand', 'feather', 'spread', 'strength'],
  maskLayer: [...geometry, 'operation', 'channel', 'select', 'tolerance'],
  palette: ['colors', 'base'],
  shade: ['from', 'to', 'amount'],
  ramp: ['from', 'to', 'steps', 'positions'],
  sequence: ['length', 'voiceLimit', 'visualLimit', 'particleLimit', 'tileset', 'layout', 'ambient', 'ramp'],
  play: ['asset', 'at', 'after', 'on', 'offset', 'stop', 'material', 'gain', 'tune', 'cell'],
  pool: ['recent'],
  take: ['asset', 'material', 'weight', 'minImpact'],
  preset: ['inputs'],
  override: ['inputs', 'variant'],
});

export function formatPackSource(source) {
  const active = new Map(sourceRows(source).map(({ number, text }) => [number, text.trim()]));
  let depth = 0;
  return source.split(/\r?\n/).map((line, index) => {
    if (!line.trim()) return line;
    const code = active.get(index + 1);
    if (code === '}') depth = Math.max(0, depth - 1);
    const result = '  '.repeat(depth) + line.trimStart();
    if (code?.endsWith('{')) depth++;
    return result;
  }).join(source.includes('\r\n') ? '\r\n' : '\n');
}

export function packVersionPreview(source) {
  if (/^gspec\b/i.test(sourceRows(source)[0]?.text.trim() ?? '')) return null;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  return { added: 'gspec 1', source: 'gspec 1' + newline + source };
}

export function packFieldHint(source, caret) {
  const cursorLine = source.slice(0, caret).split('\n').length;
  const stack = [];
  for (const { number, text } of sourceRows(source)) {
    if (number > cursorLine) break;
    const line = text.trim();
    if (line === '}') stack.pop();
    if (line.endsWith('{')) stack.push(line.split(/\s/)[0]);
  }
  const type = stack.at(-1);
  if (stack.includes('gamekit') && Object.hasOwn(gameKitBlocks, type)) {
    return [...gameKitBlocks[type], ...(type === 'prefab' ? ['part', 'socket'] : [])].join(' · ');
  }
  if (stack.at(-2) === 'environment' && Object.hasOwn(environmentBlocks, type)) return environmentBlocks[type].join(' · ');
  if (type === 'layer' && stack.at(-2) === 'mask') return packFields.maskLayer.join(' · ');
  if (Object.hasOwn(packFields, type)) return packFields[type].join(' · ');
  if (type === 'meta') return catalogFields.join(' · ');
  if (type === 'effect' || type === 'sound') return 'timeline · input · marker · music · pattern · cue · variant · preset';
  if (type === 'motion') return 'timeline · motion · motionclip · cel · clipmark · pose · root · joint';
  if (type === 'ui') return 'button · panel · gauge · icon';
  if (type === 'material') return spriteMaterialFields.join(' · ');
  if (type === 'environment') return [...environmentFields, ...Object.keys(environmentBlocks)].join(' · ');
  if (type === 'gamekit') return [...gameKitFields, 'collider', 'hitbox', 'zone', 'prefab', 'scenario', 'mesh'].join(' · ');
  if (type === 'tileset') return [...tilesetFields, 'tile', 'layout'].join(' · ');
  if (type === 'tile' && stack.at(-2) === 'tileset') return tileFields.join(' · ');
  if (type === 'layout' && stack.at(-2) === 'tileset') return tilesetLayoutFields.join(' · ');
  if (stack.at(-2) === 'ui' && Object.hasOwn(uiWidgetFields, type)) return uiWidgetFields[type].join(' · ');
  if (['cue', 'visual', 'audio'].includes(type)) return cueFields(type === 'cue' ? undefined : type)
    .filter(({ key }) => !stack.includes('sound') || !['sprite', 'visual'].includes(key))
    .map(({ key, unit }) => unit ? `${key} (${unit})` : key).join(' · ');
  if (type === 'pack') return 'asset · effect · motion · sound · texture · sprite · mask · palette · atlas · material · tileset · environment · gamekit · ui · input · pool · sequence · preset · export';
  return '';
}
