import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { alphaEdgeReport, auditScene, frameTimingReport } from '../runtime/quality.mjs';
import { sequenceVisibility } from '../runtime/pack-runtime.mjs';
import { particleStates } from '../runtime/particles.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { layoutFrames, packStableAtlas } from '../web/export-assets.mjs';
import { createRenderQueue } from '../web/render-work.mjs';
import { sampleScene } from '../web/samples.mjs';

test('equal-priority instances share the budget left after a boss tell', () => {
  const packInstance = (labels) => ({ at: 0, end: 500, plan: { duration: 500, width: 360, height: 200,
    events: labels.map(([name, priority]) => ({ time: 0, lifetime: 500, name, priority,
      visual: 'particles', amount: 20, size: 8, x: 50, y: 50 })) } });
  const [boss, left, right] = [packInstance([['warning', 5]]), packInstance([['a', 0], ['b', 0]]), packInstance([['c', 0], ['d', 0]])];
  const result = sequenceVisibility({ instances: [boss, left, right], visualLimit: 3, particleLimit: 30 }, 140);
  assert.deepEqual(result.groups.map(({ visibility }) => visibility.particles), [20, 5, 5]);
  assert.equal(result.active, 3);
});

test('particle births remain deterministic on independent runs and backward seeks', () => {
  const event = { emitterTime: 200, amount: 72, size: 8, color: '#ffffff', seed: 9, lifetime: 500, particleLife: 80 };
  const first = particleStates(event, .4);
  particleStates(event, .92);
  const again = particleStates(event, .4);
  assert.deepEqual(again, first);
  assert.deepEqual(first, particleStates({ ...event }, .4));
  assert.ok(first.length > 0);
});

test('render queue stays within its budget and queued cancellation releases tasks', async () => {
  const queue = createRenderQueue(130);
  const cancel = new AbortController();
  let done;
  const first = queue.render(72, () => new Promise((resolve) => { done = resolve; }));
  const next = queue.render(72, () => assert.fail('cancelled draw started'), cancel.signal);
  await Promise.resolve();
  assert.deepEqual(queue.stats(), { used: 72, peak: 72, limit: 130, pending: 1 });
  cancel.abort();
  await assert.rejects(next, { name: 'AbortError' });
  done();
  await first;
  await queue.render(72, () => {});
  assert.equal(queue.stats().used, 0);
  assert.equal(queue.stats().peak, 72);
  await assert.rejects(queue.render(131, () => {}), RangeError);
});

test('a local bounding-box edit preserves image slots and all unrelated page names', () => {
  const options = { name: 'stable', width: 28, height: 28, padding: 2, fps: 15, duration: 1, mode: 'stable-atlas', pivot: { x: 5, y: 8 } };
  const baseline = layoutFrames(options);
  const edited = layoutFrames(options);
  edited.frames[4].width = 17;
  edited.frames[4].height = 12;
  const pages = (layout) => packStableAtlas(layout, 64).map(({ file, width, height, frames }) =>
    ({ file, width, height, slots: frames.map(({ x, y }) => [x, y]) }));
  assert.deepEqual(pages(edited), pages(baseline));
  assert.equal(edited.frames[4].width, 17);
});

test('30, 60 and variable timing retain the exposure sum, including the final short frame', () => {
  const options = { name: 'timing', width: 22, height: 22, duration: .241, mode: 'sheet', pivot: { x: 5, y: 8 } };
  for (const sequence of [{ fps: 30 }, { fps: 60 }, { fps: 60, frameTimesMs: [0, 22, 79, 126, 200, 223] }]) {
    const report = frameTimingReport(layoutFrames({ ...options, ...sequence }));
    assert.ok(report.driftMs <= .01 && report.largestGapMs <= .002);
  }
});

test('readiness catches missing media, unresolved anchors and a repeating sound in a single pass', () => {
  const cue = { name: 'pulse', line: 17, sprite: 'actor.png', sample: 'loop.wav', beamTo: 'lost-anchor', sampleLoop: true };
  const report = auditScene({ cues: [cue] }, { loop: true });
  assert.deepEqual(report.map(({ type }) => type), ['missing-image', 'missing-audio', 'unresolved-anchor', 'continuous-audio']);
  assert.ok(report.every(({ line }) => line === 17));
});

test('light and dark matte comparison detects transparent-edge damage', () => {
  const original = new Uint8Array([232, 128, 20, 70, 255, 240, 36, 150]);
  const damaged = new Uint8Array([232, 128, 20, 70, 210, 227, 30, 132]);
  const report = alphaEdgeReport(original, damaged);
  assert.equal(report.alphaDifference, 1);
  assert.ok(report.haloDark > report.haloLight && report.haloLight > 0);
  assert.equal(alphaEdgeReport(original, original).haloDark, 0);
});

test('representative game effects stay populated and visible with min/max authored input combinations', () => {
  for (const name of ['energy_arena', 'guided_fireball', 'flame_breath_spell', 'violet_enclosure']) {
    const source = readFileSync(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8');
    const effect = parseSpec(source);
    const ranges = Object.entries(effect.inputs ?? {}).filter(([, { min, max, type }]) => Number.isFinite(min) && Number.isFinite(max) &&
      (type == null || ['integer', 'number'].includes(type)));
    for (const end of ['min', 'max']) {
      const inputs = Object.fromEntries(ranges.map(([key, declaration]) => [key, declaration[end]]));
      const plan = planTimeline(effect, sampleScene(effect, 7, inputs), inputs);
      assert.ok(plan.events.some(({ visual, x, y, size }) => visual !== 'none' && x + size >= 0 && x - size <= plan.width &&
        y + size >= 0 && y - size <= plan.height), `${name} ${end}`);
    }
  }
});
