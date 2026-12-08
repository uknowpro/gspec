import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parsePack, packPNGReferences } from '../runtime/pack.mjs';
import { canonicalTileMask, fillTerrainRegion, pickTerrainTile, terrainAtlas, terrainMasks } from '../runtime/tileset.mjs';

const source = readFileSync(new URL('../examples/bastion_tiles.gspec', import.meta.url), 'utf8');
const pack = parsePack(source);
const terrain = pack.tilesets.get('spillway');

test('canonical terrain masks join cardinals and only available diagonals', () => {
  assert.equal(terrainMasks.length, 47);
  assert.equal(canonicalTileMask(255), 255);
  assert.equal(canonicalTileMask(243), 19);
  const grid = [['moss', 'wall', 'moss'], ['wall', 'moss', 'wall'], ['moss', 'wall', 'fall']];
  assert.equal(pickTerrainTile(terrain, grid, 1, 1).mask, 223);
  grid[0][1] = 'fall';
  assert.equal(pickTerrainTile(terrain, grid, 1, 1).mask, 78);
  assert.deepEqual(pickTerrainTile(terrain, grid, 1, 1), pickTerrainTile(terrain, grid, 1, 1));
  const large = Array.from({ length: 16 }, () => Array(16).fill('moss'));
  assert.deepEqual([...new Set(large.flatMap((row, y) => row.map((_, x) => pickTerrainTile(terrain, large, x, y).variant)))].sort(),
    [0, 1, 2, 3, 4]);
});

test('tiles export aligned animation, non-overlapping padded cells, layouts, and collision metadata', () => {
  assert.deepEqual([...packPNGReferences(pack)], ['sprite-samples/relay_core.png']);
  const sheet = { width: 40, height: 40, pixels: new Uint8ClampedArray(40 * 40 * 4) };
  for (let y = 0; y < sheet.height; y++) for (let x = 0; x < sheet.width; x++) {
    sheet.pixels.set([x, y, 104, 255], (y * sheet.width + x) * 4);
  }
  const atlas = terrainAtlas(terrain, (name, png) => {
    assert.equal(name, 'sprite-samples/relay_core.png');
    assert.equal(png, true);
    return sheet;
  });
  const { entries, padding, stride, layouts, tiles } = atlas.metadata;
  const cell = (name, mask = 0) => entries.find(({ tile, mask: bits }) => tile === name && bits === mask);
  const pixel = ({ column, row }, x, y, frame = 0) => {
    const at = ((row * stride + padding + y) * atlas.width + (column + frame) * stride + padding + x) * 4;
    return [...atlas.pixels.subarray(at, at + 4)];
  };
  assert.deepEqual(layouts.map(({ view, width, height }) => [view, width, height]), [['topdown', 11, 7], ['side', 11, 7]]);
  assert.deepEqual(tiles.find(({ name }) => name === 'grate').polygon, [0, 0, 20, 0, 20, 4, 0, 4]);
  assert.equal(tiles.find(({ name }) => name === 'wall').collision, 'wall');
  assert.equal(tiles.find(({ name }) => name === 'fall').sound, 'splash');
  assert.deepEqual(pixel(cell('inlay'), 0, 0), [4, 20, 104, 255]);
  assert.deepEqual(pixel(cell('inlay'), -2, -2), pixel(cell('inlay'), 0, 0));
  assert.notDeepEqual(pixel(cell('moss'), 0, 0), pixel(cell('moss', 255), 0, 0));
  assert.notDeepEqual(pixel(cell('moss', 15), 0, 0), pixel(cell('moss', 255), 0, 0));
  for (const name of ['fall', 'vent', 'live']) {
    assert.ok(cell(name).frames >= 5);
    const art = (frame) => Array.from({ length: 20 }, (_, x) => pixel(cell(name), x, 4, frame));
    assert.notDeepEqual(art(0), art(1));
  }
  const occupied = entries.flatMap(({ column, row, frames }) => Array.from({ length: frames }, (_, i) => row + '/' + (column + i)));
  assert.equal(new Set(occupied).size, occupied.length);
  assert.throws(() => terrainAtlas(terrain, () => ({ width: 16, height: 16 })), /sheet bounds/);
});

test('tileset authoring rejects bad sources, malformed collisions, and partial rows', () => {
  assert.throws(() => parsePack(source.replace('20,4;0,4', '0,4;20,4')), /convex polygon/);
  assert.throws(() => parsePack(source.replace('sprite-samples/relay_core.png', '../relay_core.png')), /pack image or a project PNG/);
  assert.throws(() => parsePack(source.replace('fall fall vent', 'fall vent')), /layout rows/);
  assert.throws(() => parsePack(source.replace('collision = platform', 'collision = pass')), /colliding tile/);
});

test('rotated imported tiles align corner masks, pixels, padding, and collision geometry', () => {
  const authored = [
    'pack test {', '  tileset corners {', '    size = 4', '    padding = 1',
    '    tile slope {', '      sheet = sprite-samples/relay_core.png', '      connect = road',
    '      rotate = 90', '      flipX = true', '      collision = solid', '      polygon = "0,0;4,0;0,2"',
    '    }', '    layout topdown {', '      rows = "slope slope . / . slope . / . . ."', '    }', '  }', '}',
  ].join('\n');
  const spec = parsePack(authored).tilesets.get('corners');
  const sheet = { width: terrainMasks.length * 4, height: 4, pixels: new Uint8ClampedArray(terrainMasks.length * 4 * 4 * 4) };
  for (let y = 0; y < sheet.height; y++) for (let x = 0; x < sheet.width; x++) {
    sheet.pixels.set([terrainMasks[x >> 2], x % 4, y, 255], (y * sheet.width + x) * 4);
  }
  const atlas = terrainAtlas(spec, () => sheet);
  const { entries, layouts, stride, padding } = atlas.metadata;
  const corner = entries.find(({ mask }) => mask === 38);
  const pixel = (x, y) => {
    const offset = ((corner.row * stride + padding + y) * atlas.width + corner.column * stride + padding + x) * 4;
    return [...atlas.pixels.subarray(offset, offset + 4)];
  };
  assert.deepEqual(pixel(0, 0), [137, 3, 3, 255]);
  assert.deepEqual(pixel(-1, -1), pixel(0, 0));
  assert.deepEqual(atlas.metadata.tiles[0].polygon, [4, 4, 4, 0, 2, 4]);
  assert.deepEqual([layouts[0].width, layouts[0].height, layouts[0].cells.length], [3, 3, 9]);
  assert.deepEqual(terrainAtlas(spec, () => sheet), atlas);
  assert.throws(() => parsePack(authored.replace('rotate = 90', 'rotate = 89')), /tile rotation/);
});

test('connected terrain fill leaves separate groups and diagonal neighbors untouched', () => {
  const grid = [['path', 'path', 'wall', 'path'], ['path', 'wall', 'path', 'path'], [null, 'path', 'wall', 'wall']];
  assert.equal(fillTerrainRegion(grid, 0, 0, 'grass'), 3);
  assert.deepEqual(grid, [['grass', 'grass', 'wall', 'path'], ['grass', 'wall', 'path', 'path'], [null, 'path', 'wall', 'wall']]);
  assert.equal(fillTerrainRegion(grid, 0, 2, 'grass'), 1);
  assert.equal(fillTerrainRegion(grid, -1, 0, 'grass'), 0);
});
