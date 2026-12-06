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
