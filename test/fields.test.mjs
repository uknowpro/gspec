import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { beamAt } from '../runtime/fields.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const source = await readFile(new URL('../examples/fieldcraft_lab.gspec', import.meta.url), 'utf8');
const spec = parseSpec(source);

test('a field keeps the safe area clear, times its front, and ends each phase', () => {
  const preview = sampleScene(spec, 4);
  const plan = planTimeline(spec, { ...preview, origin: { x: 90, y: 105 } });
  assert.deepEqual(plan.areaPhases.map(({ phase, start, end }) => [phase, start, end]),
    [['warning', 170, 510], ['active', 510, 1340], ['linger', 1340, 1935]]);
  const warmup = plan.events.filter(({ name }) => name === 'warning');
  assert.ok(warmup.length >= 20);
  assert.ok(warmup.every(({ x, y, time }) => Math.hypot(x - 189, y - 102) >= 21 &&
    (x < 168 || x > 210 || y < 83 || y > 123) && time >= 170 && time < 510));
  const front = plan.events.filter(({ name }) => name === 'wide');
  assert.ok(front.length > 60 && front.at(-1).time - front[0].time > 300);
  assert.ok(front.at(-1).x > front[0].x + 125);
  assert.ok(visibilityAt(plan, 1340).visible.every(({ event }) => event.fieldPhase === 'linger'));
  assert.equal(visibilityAt(plan, 1935).visible.length, 0);
});

test('live beam endpoints move with poses and both authored and host obstacles apply', () => {
  const preview = sampleScene(spec, 4);
  const runtime = serializeRuntime(spec, { scene: preview });
  const base = planRuntime(runtime);
  const beam = base.events.find(({ name }) => name === 'beam');
  const first = beamAt(base, beam, 550);
  assert.ok(first.blocked);
  assert.equal(first.to.y, 113);
  const next = beamAt(base, beam, 930);
  assert.ok(next.to.y < first.to.y - 10);
  const updated = planRuntime(runtime, { event: { beamObstacles: [{ x: 181, y: 106, width: 5, height: 3 }] } });
  assert.equal(beamAt(updated, beam, 550).to.y, 106);
  assert.equal(beamAt(updated, { ...beam, beamMode: 'pass' }, 550).blocked, undefined);
});

test('chain order, surface response, wave merging and swept breath use independent controls', () => {
  const scene = { ...sampleScene(spec, 4), origin: { x: 92, y: 102 } };
  const nearest = planTimeline(spec, scene);
  const farthest = planTimeline(spec, scene, { order: 'farthest', sweep: -70 });
  const chain = (plan) => plan.events.find(({ name }) => name === 'chain');
  assert.notEqual(chain(nearest).entity, chain(farthest).entity);
  assert.equal(farthest.events.find(({ name }) => name === 'breath').breathSweep, -70);
  const waves = nearest.events.filter(({ waveGroup }) => waveGroup === 'resonance');
  assert.ok(waves.length >= 12);
  assert.equal(new Set(waves.map(({ entity }) => entity)).size, waves.length);
  const dirt = waves.find(({ color }) => color === '#FFB383');
  assert.ok(dirt.time >= 582 && dirt.gainScale === 0.78);
});
