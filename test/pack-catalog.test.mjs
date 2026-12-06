import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogItems, referencedBy } from '../runtime/pack-catalog.mjs';
import { packImageRenderer, parsePack, renamePackAsset, resolvePackAsset } from '../runtime/pack.mjs';
import { batchPackMetadata, replacePackField } from '../web/catalog-source.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('examples/palette_foundry.gspec');

test('catalog usage spans images, color references, and containing sequences', () => {
  const pack = parsePack(source, read);
  const items = catalogItems(pack);
  assert.deepEqual(referencedBy(items, 'theme').map(({ key }) => key), ['asset:emblem', 'asset:signal', 'sequence:activate']);
  assert.deepEqual(referencedBy(items, 'indices').map(({ key }) => key), ['asset:emblem']);
  assert.equal(items.find(({ name }) => name === 'emblem').line, 21);
});

test('batch metadata resizes native images and sets timed output profiles atomically', () => {
  const changed = batchPackMetadata(source, ['signal', 'emblem', 'signal'], {
    tags: 'winter,signal', preset: 'moonlight', width: '48px', height: '44px', fps: '24', stems: 'true',
  });
  const pack = parsePack(changed, read);
  assert.deepEqual(pack.assetMetadata.get('signal'), {
    tags: ['winter', 'signal'], preset: 'moonlight', width: 48, height: 44, fps: 24, stems: true,
  });
  assert.equal(pack.assetMetadata.get('emblem').width, undefined);
  const image = packImageRenderer(pack)('emblem');
  assert.deepEqual([image.width, image.height], [48, 44]);
  const selection = resolvePackAsset(pack, 'signal');
  assert.equal(selection.inputs.theme.ember, '#71BAFC');
  const cleared = batchPackMetadata(changed, ['signal'], { fps: null, tags: 'alert' });
  assert.deepEqual(parsePack(cleared, read).assetMetadata.get('signal').tags, ['alert']);
  assert.equal(parsePack(cleared, read).assetMetadata.get('signal').fps, undefined);
  assert.equal(parsePack(renamePackAsset(cleared, 'signal', 'pulse'), read).assetMetadata.get('pulse').preset, 'moonlight');
  assert.throws(() => parsePack(batchPackMetadata(changed, ['signal'], { preset: 'missing' }), read), /existing pack preset/);
});

test('source rewrites retain comments, children, and CRLF formatting', () => {
  const source = 'pack "probe" {\r\n  texture "plate" {\r\n    width = 32 // pixel size\r\n    height = 32\r\n    mode = linear\r\n  }\r\n}\r\n';
  const result = replacePackField(source, 2, 'width', '64');
  assert.equal(result, source.replace('width = 32', 'width = 64'));
  const nested = read('examples/walkway_control.gspec');
  const kit = parsePack(nested).gameKits.get('walkway');
  const edit = replacePackField(nested, kit.hitboxes[1].line, 'box', '"15,-20,40,17"');
  assert.equal(parsePack(edit).gameKits.get('walkway').hitboxes[1].box.height, 17);
});
