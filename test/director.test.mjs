import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { cameraAt } from '../runtime/camera.mjs';
import { activeCaptions, directorExport } from '../runtime/director.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { lightsAt } from '../runtime/lighting.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/beacon_director.gspec', import.meta.url), 'utf8'));
const scene = sampleScene(effect, 15);

test('grouped camera rotation, captions and independently keyed lights share authored markers', () => {
  const runtime = serializeRuntime(effect, { scene });
  const plan = planRuntime(runtime);
  const camera = cameraAt(plan, 1180);
  assert.ok(Math.abs(camera.angle - (5 * 100 - 14 * 52) / 152) < 1e-9);
  assert.ok(camera.scale > 130 && camera.opacity > 0);
  assert.deepEqual(activeCaptions(plan, 1180).map(({ text }) => text), ['Lantern online.']);
  assert.ok(!activeCaptions(plan, 2000).length);
  const lights = lightsAt(plan, 1340);
  assert.deepEqual(lights.map(({ role }) => role), ['background', 'foreground']);
  assert.ok(lights[1].intensity > 100);
  assert.notEqual(lights[1].x, lightsAt(plan, 2100)[1].x);
  const engine = planEngineEvent(runtime, { sampleAtMs: 1340 });
  assert.deepEqual(engine.director.lights, lights);
  assert.equal(engine.events.find(({ name }) => name === 'searchlight').light.anchor, 'lens');
  assert.deepEqual(directorExport([plan], false), { camera: 'runtime', lights: 'png-and-runtime', captions: 'runtime' });
  assert.equal(directorExport([plan], true).camera, 'baked');
});

test('skipping a cutscene clips lights, captions, motion effects and deferred audio', () => {
  const runtime = serializeRuntime(effect, { scene });
  const event = { directorSignals: [{ name: 'skip', at: 1345 }] };
  const plan = planRuntime(runtime, { event });
  assert.equal(plan.interruption.reason, 'skip');
  assert.deepEqual(plan.interruption.restore, ['camera', 'lights', 'captions']);
  assert.ok(plan.events.every(({ time, stateEnd }) => time < 1345 && stateEnd <= 1345));
  assert.equal(cameraAt(plan, 1700), undefined);
  assert.deepEqual(activeCaptions(plan, 1450), []);
  assert.deepEqual(visibilityAt(plan, 1450).visible, []);
  assert.deepEqual(planEngineEvent(runtime, { event, sampleAtMs: 1450 }).director.lights, []);
});
