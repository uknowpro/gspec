import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileDocument, packImageRenderer } from '../runtime/pack.mjs';
import { materialOutlineThickness, materialSupport, paintSpriteMaterial } from '../runtime/sprite-material.mjs';
import { canvasBlur } from '../runtime/render-profile.mjs';
import { ribbonMesh } from '../runtime/ribbon.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { gradeFilters, ribbonPoints, ribbonTextureOffset } from '../runtime/visuals.mjs';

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

test('screen glow preserves core color and independent mask phases affect their own passes', () => {
  const prism = pack.materials.get('prismatic_breach');
  const paint = (settings, options = {}) => paintSpriteMaterial({ ...prism, ...settings }, image, { time: 600, background: false, ...options });
  const noGlow = paint({ emissionGain: 0, edgeGlow: 0, glowRegion: 'all' });
  const glow = paint({ glowRegion: 'all' });
  const additive = paint({ glowBlend: 'add', glowRegion: 'all' });
  const countClipped = (product) => product.pixels.filter((value, index) => index % 4 !== 3 && value === 255).length;
  assert.ok(countClipped(glow) < countClipped(additive));
  assert.notDeepEqual(glow.pixels, noGlow.pixels);
  assert.notDeepEqual(glow.pixels, paint({ glowRegion: 'padding' }).pixels);
  assert.notDeepEqual(paint({ glowPhase: 45, glowRegion: 'all' }).pixels, paint({ glowPhase: 140, glowRegion: 'all' }).pixels);
  const alpha = (product) => product.pixels.filter((_, index) => index % 4 === 3);
  assert.deepEqual(alpha(paint({ glowPhase: -36 })), alpha(paint({ glowPhase: 76 })));
  assert.notDeepEqual(alpha(paint({ dissolvePhase: 37 })), alpha(paint({ dissolvePhase: 132 })));
  assert.notDeepEqual(alpha(paint({ wavePhase: 0 })), alpha(paint({ wavePhase: 150 })));
  const padded = paint({ dissolveRegion: 'padding' }, { dissolve: 100 });
  const internal = paint({ dissolveRegion: 'interior' }, { dissolve: 100 });
  assert.notDeepEqual(alpha(padded), alpha(internal));
});

test('refraction can compose multiple passes with masked feathered boundaries', () => {
  const prism = pack.materials.get('prismatic_breach');
  const first = paintSpriteMaterial({ ...prism, refractionPasses: 1 }, image, { time: 600 });
  const several = paintSpriteMaterial(prism, image, { time: 600 });
  assert.notDeepEqual(first.pixels, several.pixels);
  assert.deepEqual(pixel(first, 0, 0), pixel(several, 0, 0));
  assert.deepEqual(pixel(several, 0, 0), pixel(image('bulkhead'), 0, 0));
  const painted = paintSpriteMaterial({ ...prism, distortionMap: undefined, refractionFeather: 0 }, image, { time: 600 });
  assert.notDeepEqual(several.pixels, painted.pixels);
  assert.equal(materialSupport(prism).profiles.find(({ target }) => target === 'unity-flat').blend, 'normal');
  assert.ok(materialSupport(prism).profiles.find(({ target }) => target === 'godot-4').backgroundSource.includes('BackBufferCopy'));
});

test('sprite-relative normals keep their lighting and alpha edge repair reduces a dark fringe', () => {
  const prism = pack.materials.get('prismatic_breach');
  const front = paintSpriteMaterial(prism, image, { background: false });
  const spun = paintSpriteMaterial({ ...prism, lightAngle: prism.lightAngle + 70, spriteAngle: prism.spriteAngle + 70 }, image, { background: false });
  const lightMoved = paintSpriteMaterial({ ...prism, lightAngle: prism.lightAngle + 70 }, image, { background: false });
  assert.deepEqual(front.pixels, spun.pixels);
  assert.notDeepEqual(front.pixels, lightMoved.pixels);
  const material = { ...pack.materials.get('contrast_blade'), outlineWidth: 0 };
  const rawImage = { width: 3, height: 1, pixels: new Uint8ClampedArray([0, 0, 0, 0, 20, 20, 20, 85, 180, 130, 90, 255]) };
  const authored = paintSpriteMaterial({ ...material, edgeRepair: 0 }, () => rawImage);
  const repaired = paintSpriteMaterial(material, () => rawImage);
  assert.ok(pixel(repaired, 1, 0)[0] > pixel(authored, 1, 0)[0] + 80);
  assert.equal(pixel(repaired, 1, 0)[3], pixel(authored, 1, 0)[3]);
  const lowContrast = new Uint8ClampedArray([235, 240, 246, 255]);
  const distinct = new Uint8ClampedArray([122, 123, 124, 255]);
  assert.ok(materialOutlineThickness(lowContrast, 96) > materialOutlineThickness(distinct, 96));
});

test('the three grade scopes are independent and ribbon stripes retain their world spacing', () => {
  const source = readFileSync(new URL('../examples/halo_composition_lab.gspec', import.meta.url), 'utf8');
  const plan = planTimeline(parseSpec(source), {});
  const at = (time) => gradeFilters(visibilityAt(plan, time).visible);
  assert.deepEqual(Object.keys(at(270)), ['background']);
  assert.deepEqual(Object.keys(at(480)), ['background', 'character']);
  assert.deepEqual(Object.keys(at(840)), ['background', 'character', 'effect']);
  const event = plan.events.find(({ name }) => name === 'striped_charge');
  const before = ribbonPoints(plan, event, 800), after = ribbonPoints(plan, event, 900);
  const a = ribbonTextureOffset(plan, event, before[0].sampleTime, 700);
  const b = ribbonTextureOffset(plan, event, after[0].sampleTime, 800);
  assert.notEqual(a, b);
  const geometry = [0, 19, 62, 91].map((x) => ({ x, y: 0 }));
  const full = ribbonMesh(geometry, 6, 14, { repeat: 11, offset: 7 });
  const trim = ribbonMesh(geometry.slice(1), 6, 14, { repeat: 11, offset: 26 });
  for (const face of trim) assert.ok(full.some((other) => Math.abs(other.uv[0][0] - face.uv[0][0]) < 1e-8));
  const context = (scale) => ({ getTransform: () => ({ a: scale, d: scale, b: 0, c: 0 }) });
  assert.equal(canvasBlur(context(1), 7), 7);
  assert.equal(canvasBlur(context(3), 7), 21);
  assert.equal(canvasBlur(context(3), 7, 4), 12);
});
