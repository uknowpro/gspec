import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { hitEnvelope } from '../runtime/hit-feedback.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { impactAt, visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/surface_response.gspec', import.meta.url), 'utf8'));
const scene = sampleScene(effect, 15);

test('hit wash can repeat while the surface history and camera reduction stay independent', () => {
  const runtime = serializeRuntime(effect, { scene });
  const plan = planRuntime(runtime);
  const wash = plan.events.find(({ name }) => name === 'wash');
  assert.equal(wash.flashRepeat, 2);
  assert.ok(hitEnvelope(wash, 235) > hitEnvelope(wash, 200));
  const decals = visibilityAt(plan, 1310).visible.filter(({ event }) => event.visual === 'decal');
  assert.deepEqual(decals.map(({ event }) => event.time), [880, 1220]);
  assert.ok(decals.every(({ event }) => event.surfaceAligned));
  const reduced = planRuntime(serializeRuntime(effect, { scene, preset: 'reduced_motion' }));
  assert.equal(impactAt(reduced, 1230).offsetY, 0);
  assert.notEqual(impactAt(plan, 1230).offsetY, 0);
  assert.equal(reduced.events.find(({ name }) => name === 'wash').washKind, 'rim');
  const lowFlash = planRuntime(serializeRuntime(effect, { scene, preset: 'low_flash' }));
  assert.equal(lowFlash.events.find(({ name }) => name === 'main_flash').opacity, 0);
  const payload = planEngineEvent(runtime);
  assert.equal(payload.events.find(({ name }) => name === 'screen_hint').feedback.kind, 'direction');
  assert.equal(payload.events.find(({ name }) => name === 'surface_mark').feedback.direction, 0);
  assert.equal(payload.events.find(({ name }) => name === 'wash').feedback.motion, 'shield');
});
