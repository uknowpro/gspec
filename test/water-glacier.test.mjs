import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { areaContains } from '../runtime/area-shapes.mjs';
import { crystalFacets } from '../runtime/crystal.mjs';
import { particleStates } from '../runtime/particles.mjs';
import { ribbonMesh } from '../runtime/ribbon.mjs';
import { namedPreset } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { bendGain, planTimeline } from '../runtime/timeline.mjs';
import { weatherFrame, weatherWakeAt } from '../runtime/weather.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/water_glacier.gspec', import.meta.url), 'utf8'));
const plan = (preset, material = 'water') => {
  const defaults = preset && namedPreset(effect, preset);
  return planTimeline(effect, { ...sampleScene(effect, 14, defaults?.inputs), material }, defaults?.inputs, { variant: defaults?.variant });
};
const find = (current, name) => current.events.find((event) => event.name === name);

test('a width curve and asymmetric roll let a water blade swell at different points', () => {
  const points = [{ x: 0, y: 0 }, { x: 25, y: 0 }, { x: 50, y: 0 }];
  const base = ribbonMesh(points, 8, 8);
  const swell = ribbonMesh(points, 8, 8, { widthCurve: [[0, 1], [0.5, 2], [1, 1]], roll: 70 });
  assert.ok(Math.max(...swell[0].points.map(([, y]) => y)) > Math.max(...base[0].points.map(([, y]) => y)));
  assert.notEqual(Math.abs(swell[0].points[1][1]), Math.abs(swell[0].points[2][1]));
  assert.deepEqual(ribbonMesh(points, 8, 8), base);
});

test('foam increases at a bend and size-driven drops vary in fall and split count', () => {
  assert.equal(bendGain({ x: 4, y: 0 }, { x: 5, y: 0 }, 175), 1);
  assert.ok(bendGain({ x: 4, y: 0 }, { x: 2, y: 3 }, 175) > 2);
  const foam = plan().events.filter(({ name }) => name === 'white_foam');
  assert.ok(foam.some(({ amount }) => amount > 3));
  const base = { seed: 47261, size: 12, lifetime: 430, particleLife: 230, amount: 44, expireEmit: 2,
    gravity: 200, speedMin: 24, speedMax: 24, direction: 0, cone: 0 };
  const heavy = particleStates({ ...base, dropletGravity: 130 }, 0.4);
  assert.ok(new Set(heavy.map(({ y }) => y.toFixed(3))).size > 35);
  const plain = particleStates(base, 0.6);
  const biased = particleStates({ ...base, dropletSplit: 100 }, 0.6);
  assert.ok(biased.length > 1 && biased.length < plain.length);
});

test('water profiles, depths and underwater cues can change independently', () => {
  const calm = plan('water_screen'), blade = plan('water_cutter'), surf = plan('breaking_wave');
  assert.ok(find(calm, 'flowing_water').trailWidth > find(blade, 'flowing_water').trailWidth);
  assert.ok(find(blade, 'flowing_water').ribbonRoll < 0 && find(surf, 'flowing_water').ribbonRoll > 0);
  const wet = find(surf, 'wet_surface'), ring = find(surf, 'surface_ripple');
  assert.equal(wet.decalKind, 'wet');
  assert.deepEqual([wet.x, wet.y, wet.surfaceAligned], [ring.x, ring.y, true]);
  assert.equal(ring.ringAspect, 22);
  const deep = plan('submerged');
  assert.ok(find(deep, 'rising_bubbles').opacity > 0 && find(deep, 'underwater_tint').opacity > 0);
  assert.ok(find(deep, 'surface_ripple').opacity < ring.opacity && find(deep, 'white_foam').speedMax < find(surf, 'white_foam').speedMax);
});

test('crystal growth has independently lit branches and material-specific contact', () => {
  const current = plan();
  const ice = find(current, 'ice_water_contact');
  const projectile = find(current, 'ice_projectile');
  assert.equal(projectile.time + projectile.lifetime, ice.time);
  assert.notEqual(projectile.x, ice.x);
  assert.equal(find(current, 'ice_stone_shatter'), undefined);
  assert.equal(find(plan(undefined, 'stone'), 'ice_water_contact'), undefined);
  assert.ok(find(plan(undefined, 'stone'), 'ice_stone_shatter'));
  const early = crystalFacets(ice, 0.04);
  const grown = crystalFacets(ice, 0.55);
  const movedLight = crystalFacets({ ...ice, crystalShine: 82 }, 0.55);
  assert.equal(early.length, 1);
  assert.ok(grown.length > early.length);
  assert.deepEqual(grown.map(({ outline }) => outline), movedLight.map(({ outline }) => outline));
  assert.notEqual(grown[0].brightness, movedLight[0].brightness);
  assert.ok(grown[0].face.length > grown[0].edge.length);
});

test('ice damage is confined to the bank and melting overlaps early wet marks', () => {
  const current = plan();
  const cracks = current.events.filter(({ name }) => name === 'spreading_cracks');
  assert.ok(cracks.length > 3 && cracks.at(-1).time > cracks[0].time);
  assert.ok(cracks.every((event) => areaContains(current.areaShapes['ice-bank'][0], event)));
  const drops = find(current, 'thaw_drops'), puddle = find(current, 'thaw_puddle');
  assert.ok(drops.time < puddle.time && drops.time + drops.lifetime > puddle.time);
});

test('horizontal snow and accumulating haze respond to the downwind side of a ledge', () => {
  const current = plan('snowfield');
  const snow = find(current, 'sideways_snow'), fog = find(current, 'powder_haze');
  const ledge = current.weatherScene.surfaces[0];
  assert.ok(weatherWakeAt([ledge], ledge.x - 7, ledge.y + 10, snow.weatherWind, snow.weatherWake) > 0);
  assert.equal(weatherWakeAt([ledge], ledge.x + ledge.width + 7, ledge.y + 10, snow.weatherWind, snow.weatherWake), 0);
  const exposed = weatherFrame({ ...snow, weatherWake: 0 }, current, 0.52, 3200);
  const sheltered = weatherFrame(snow, current, 0.52, 3200);
  assert.notDeepEqual(sheltered.points, exposed.points);
  assert.ok(sheltered.points.some(({ trailX, trailY }) => Math.abs(trailX) > Math.abs(trailY) * 3));
  assert.ok(weatherFrame(fog, current, 0.56, 3200).points.length > weatherFrame(fog, current, 0.05, 2475).points.length);
});
