import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileDocument, packImageRenderer } from '../runtime/pack.mjs';
import { materialSupport, paintSpriteMaterial } from '../runtime/sprite-material.mjs';

const source = readFileSync(new URL('../examples/ion_materials.gspec', import.meta.url), 'utf8');
const pack = compileDocument(source);
const image = packImageRenderer(pack);

const pixel = (sample, x, y) => [...sample.pixels.subarray((x + y * sample.width) * 4, (x + y * sample.width) * 4 + 4)];

test('sprite materials preserve transparency while drawing their palette and outline', () => {
  const material = pack.materials.get('polarity_rim');
  const original = image('ion_core');
  const painted = paintSpriteMaterial(material, image);
  assert.equal(pixel(original, 16, 48)[3], 0);
  assert.ok(pixel(painted, 16, 48)[3] > 80);
  assert.equal(pixel(painted, 4, 4)[3], 0);
  assert.notDeepEqual(pixel(painted, 48, 48), pixel(original, 48, 48));
  assert.deepEqual(materialSupport(material).shader, ['outline', 'color', 'feedback']);
  assert.throws(() => compileDocument(source.replace('normalMap = crown_normal', 'normalMap = core_emission')), /normal mask/);
});

test('dissolve, glow, time and background can be changed and baked independently', () => {
  const material = pack.materials.get('fractured_core');
  const intact = paintSpriteMaterial(material, image, { dissolve: 0 });
  const gone = paintSpriteMaterial(material, image, { dissolve: 100 });
  assert.ok(pixel(intact, 48, 48)[3] > 220);
  assert.equal(gone.pixels.some(Boolean), false);
  const broken = paintSpriteMaterial(material, image);
  assert.ok(broken.pixels.some((value, offset) => offset % 4 === 3 && value === 255));
  assert.notDeepEqual(broken.pixels, intact.pixels);
  const glass = pack.materials.get('hot_glass');
  const old = paintSpriteMaterial(glass, image, { time: 0 });
  const later = paintSpriteMaterial(glass, image, { time: 400 });
  const transparent = paintSpriteMaterial(glass, image, { time: 400, background: false });
  assert.notDeepEqual(old.pixels, later.pixels);
  assert.equal(pixel(later, 0, 0)[3], 255);
  assert.equal(pixel(transparent, 0, 0)[3], 0);
  assert.deepEqual(materialSupport(glass).background, { browser: true, unity: 'opaque-texture', godot: 'screen-texture' });
});
