import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { packImageRenderer, parsePack, renamePackAsset } from '../runtime/pack.mjs';
import { environmentResources, lightMaps, phaseAt } from '../runtime/environment.mjs';
import { motionExport } from '../web/export-assets.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';

const source = readFileSync(new URL('../examples/aurora_switchyard.gspec', import.meta.url), 'utf8');
const pack = parsePack(source);
const scene = pack.environments.get('north_station');

test('sky and ambient palettes blend between authored time and weather phases', () => {
  assert.deepEqual(phaseAt(scene, 0), phaseAt(scene, scene.duration));
  assert.equal(phaseAt(scene, 2800).weather, 'fog');
  assert.equal(phaseAt(scene, 6000).weather, 'snow');
  assert.equal(phaseAt(scene, -1000).weather, 'rain');
  assert.deepEqual(phaseAt(scene, 1400).zenith, [72, 108, 145]);
  assert.deepEqual(phaseAt(scene, 1400).ambient, [244, 231, 205]);
  assert.deepEqual(scene.layers.map(({ depth, repeat }) => [depth, repeat]),
    [[.03, 'tile'], [.13, 'tile'], [.2, 'tile'], [.42, 'tile'], [.54, 'tile'], [.81, 'tile'], [0, 'fixed']]);
});

test('environment sockets declare reusable resources and produce sharp shadows with colored cookies', () => {
  assert.deepEqual([...environmentResources(scene).timed], ['signal_spark', 'turbine_hum']);
  assert.deepEqual([...environmentResources(scene).static], ['steel_vanes']);
  const spark = pack.assets.get('signal_spark');
  assert.deepEqual(motionExport(planRuntime(serializeRuntime(spark.effect))), {});
  assert.equal(parsePack(renamePackAsset(source, 'steel_vanes', 'vanes')).environments.get(scene.name).lights[2].blocker, 'vanes');
  const light = scene.lights.find(({ name }) => name === 'window');
  const maps = lightMaps(light, packImageRenderer(pack));
  const at = (x, y) => (y * maps.width + x) * 4;
  assert.equal(maps.cookie[at(0, 0) + 3], 0);
  assert.deepEqual([...maps.cookie.slice(at(56, 56), at(56, 56) + 3)], light.color);
  assert.ok(maps.cookie[at(56, 56) + 3] > 200);
  assert.equal(maps.shadow[at(56, 56) + 3], 255);
  assert.equal(maps.shadow[at(4, 4) + 3], 0);
  const alpha = new Set(maps.shadow.filter((_, index) => index % 4 === 3));
  assert.deepEqual([...alpha], [0, 255]);
});

test('environment rejects invalid phase timelines and missing socket resources', () => {
  assert.throws(() => parsePack(source.replace('at = 0ms', 'at = 1ms')), /phase at 0ms/);
  assert.throws(() => parsePack(source.replace('at = 2800ms', 'at = 0ms')), /unique phase times/);
  assert.throws(() => parsePack(source.replace('light = amber', 'light = missing')), /light defined/);
  assert.throws(() => parsePack(source.replace('sound = turbine_hum', 'sound = signal_spark')), /valid sound/);
});
