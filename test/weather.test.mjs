import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { areaContains } from '../runtime/area-shapes.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { weatherFrame } from '../runtime/weather.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/stormglass_weather.gspec', import.meta.url), 'utf8'));
const scene = sampleScene(effect, 15);

test('a blizzard retains deposited snow after the airborne layer has ended', async () => {
  const spell = parseSpec(await readFile(new URL('../examples/frost_spell.gspec', import.meta.url), 'utf8'));
  const plan = planRuntime(serializeRuntime(spell, { scene: sampleScene(spell, 15) }));
  const drift = plan.events.find(({ name }) => name === 'crystal-drift');
  const deposited = plan.events.find(({ name }) => name === 'settled-snow');
  assert.equal(drift.time + drift.lifetime, 2420);
  assert.equal(deposited.time + deposited.lifetime, 3180);
  const time = 2680;
  const ground = weatherFrame(deposited, plan, (time - deposited.time) / deposited.lifetime, time);
  assert.equal(ground.points.length, 0);
  assert.ok(ground.accumulation[0].height > 1);
  assert.equal(weatherFrame(deposited, plan, 1, 3180).accumulation[0].height, 0);
});

test('weather depth, shelter, accumulation and render density remain consistent across a loop', () => {
  const runtime = serializeRuntime(effect, { scene });
  const plan = planRuntime(runtime);
  const snow = plan.events.find(({ name }) => name === 'drift');
  const frame = weatherFrame(snow, plan, 0.5, 2600);
  assert.deepEqual(weatherFrame(snow, plan, 0.5, 2600), frame);
  assert.equal(new Set(frame.points.map(({ depth }) => depth)).size, 3);
  assert.ok(frame.points.every((point) => !areaContains(scene.effectAreas.shelter[0], point)));
  assert.ok(frame.accumulation.every(({ height }) => height > 0));
  const clear = weatherFrame(snow, plan, 0, 0);
  assert.ok(clear.accumulation.every(({ height }) => height === 0));
  const economy = weatherFrame(snow, plan, 0.5, 2600, undefined, 'economy');
  assert.ok(economy.points.length < frame.points.length / 2);
  assert.deepEqual(economy.points, frame.points.slice(0, economy.points.length));
  const nextCycle = weatherFrame(snow, plan, 0.5, 7800);
  assert.notDeepEqual(nextCycle.points, frame.points);
  const changedView = weatherFrame(snow, plan, 0.5, 2600, { x: 20, y: 10 });
  const near = frame.points.find(({ depth }) => depth === 1);
  const far = frame.points.find(({ depth }) => depth === 0.35);
  assert.ok(changedView.points.some(({ x, y, length }) => [x, y, length].every((value, index) => value === [near.x, near.y, near.length][index])));
  assert.ok(changedView.points.some(({ x, y, length }) => [x, y, length].every((value, index) => value === [far.x + 13, far.y + 6.5, far.length][index])));
});

test('rain builds water contact ripples and distance delays the rendered thunder cue', () => {
  const runtime = serializeRuntime(effect, { scene, preset: 'storm_rain' });
  const plan = planRuntime(runtime);
  const rain = plan.events.find(({ name }) => name === 'drift');
  const frames = Array.from({ length: 10 }, (_, index) => weatherFrame(rain, plan, 0.20 + index * 0.037, 1040 + index * 192));
  assert.ok(frames.some(({ contacts }) => contacts.length > 0));
  assert.ok(frames.every(({ accumulation }) => accumulation.length === 0));
  const result = planEngineEvent(runtime);
  const flash = result.events.find(({ name }) => name === 'light');
  const thunder = result.events.find(({ name }) => name === 'thunder');
  assert.equal(flash.timeMs, 1360);
  assert.ok(Math.abs(thunder.audioAtMs - flash.timeMs - 230000 / 343) < 1e-8);
});

test('blizzard gust, low-motion settings, and edge fade adjust separate parts of the weather field', () => {
  const plan = planRuntime(serializeRuntime(effect, { scene }));
  const snow = plan.events.find(({ name }) => name === 'drift');
  const mist = plan.events.find(({ name }) => name === 'low_mist');
  assert.equal(snow.weatherGust, 94);
  assert.equal(snow.weatherGustPeriod, 1920);
  const clear = { ...snow, areaExclude: undefined, weatherDensity: undefined, weatherVariation: 0, weatherEdgeFade: 0 };
  const frame = weatherFrame(clear, plan, 0.38, 1920 / 4);
  const noGust = weatherFrame({ ...clear, weatherGust: 0 }, plan, 0.38, 1920 / 4);
  assert.equal(frame.points.length, noGust.points.length);
  assert.ok(frame.points.some((point, i) => point.x !== noGust.points[i].x));
  assert.deepEqual(frame.points.map(({ y }) => y), noGust.points.map(({ y }) => y));
  assert.deepEqual(weatherFrame(clear, plan, 0.38, 1920 / 4), frame);
  const soft = weatherFrame({ ...clear, weatherEdgeFade: 60 }, plan, 0.38, 1920 / 4);
  assert.ok(soft.points.length < frame.points.length);
  assert.ok(soft.points.every(({ x, y, opacity }) => frame.points.some((point) => point.x === x && point.y === y && point.opacity >= opacity)));
  const low = planRuntime(serializeRuntime(effect, { scene, preset: 'low_motion_snow' }));
  const lowSnow = low.events.find(({ name }) => name === 'drift');
  assert.ok(lowSnow.weatherCount < snow.weatherCount && lowSnow.weatherGust < snow.weatherGust);
  assert.ok(low.events.find(({ name }) => name === 'low_mist').opacity < mist.opacity);
  assert.ok(weatherFrame({ ...clear, weatherAccumulation: 0 }, plan, 0.38, 900).accumulation.length === 0);
});

test('separate circle, sector and polygon weather layers share their authored boundaries', () => {
  const plan = planRuntime(serializeRuntime(effect, { scene }));
  const snow = plan.events.find(({ name }) => name === 'drift');
  const shapes = {
    circle: { type: 'circle', x: 132, y: 65, radius: 61 },
    sector: { type: 'sector', x: 132, y: 65, radius: 61, angle: 80, direction: 0 },
    polygon: { type: 'polygon', points: [{ x: 130, y: 30 }, { x: 280, y: 55 }, { x: 225, y: 140 }] },
  };
  const areaShapes = Object.fromEntries(Object.entries(shapes).map(([name, shape]) => [name, [shape]]));
  const layer = (name) => weatherFrame({ ...snow, areaInclude: [name], areaExclude: undefined }, { ...plan, areaShapes }, 0.5, 2250);
  for (const [name, shape] of Object.entries(shapes)) {
    const { points } = layer(name);
    assert.ok(points.length > 0 && points.every((point) => areaContains(shape, point)));
  }
  assert.ok(layer('sector').points.length < layer('circle').points.length);
  assert.notDeepEqual(layer('polygon').points, layer('circle').points);
});
