import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { audioOnsets, frameCoverage, summarizeCoverage } from '../runtime/quality.mjs';
import { planRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { impactAt, planTimeline } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

test('release examples cover shooters, wide spells, weather, and audio-only authoring', async () => {
  for (const name of ['prism_repeater', 'aurora_bastion', 'dusk_rainline', 'soft_ui_sound']) {
    const spec = parseSpec(await readFile(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8'));
    const plan = planTimeline(spec, sampleScene(spec, 6));
    assert.ok(plan.events.length > 5);
    if (name === 'soft_ui_sound') {
      assert.equal(plan.visualEvents.length, 0);
      const mix = mixTimelineChannels(plan, 8000);
      const onsets = audioOnsets(mix.left, mix.right, 8000, { threshold: 0.014 });
      for (const mark of [140, 610, 1370, 2170]) assert.ok(onsets.some((onset) => onset >= mark && onset < mark + 85));
    } else assert.ok(plan.visualEvents.length > 5);
    if (name === 'aurora_bastion' || name === 'dusk_rainline') assert.equal(plan.areaPhases.length, 3);
  }
});

test('legacy runtime JSON retains its original cue timing, positions, hit stop, and audio onset', async () => {
  const file = await readFile(new URL('./fixtures/legacy/replay-v1.json', import.meta.url), 'utf8');
  const payload = JSON.parse(file);
  const plan = planRuntime(payload);
  assert.equal(payload.version, 1);
  assert.deepEqual(plan.events.map(({ time, x, y }) => [time, x, y]), [[125, 142, 82]]);
  assert.equal(impactAt(plan, 138).time, 125);
  const mix = mixTimelineChannels(plan, 8000);
  const onsets = audioOnsets(mix.left, mix.right, 8000);
  assert.ok(onsets[0] >= 125 && onsets[0] < 130);
});

test('render coverage reports original cells consistently', () => {
  const first = frameCoverage(new Uint8ClampedArray([0, 0, 0, 0, 100, 20, 12, 170]));
  const second = frameCoverage(new Uint8ClampedArray([100, 100, 0, 255, 11, 20, 12, 170]));
  assert.deepEqual(summarizeCoverage([first, second]), { frames: 2, nonempty: 2, peakCoverage: 1, meanCoverage: 0.75, meanOpaque: 0.25 });
});

test('chain lightning preserves independent warning, strike and residual timing', async () => {
  const file = await readFile(new URL('../examples/arc_circuit.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(file);
  const scene = { ...sampleScene(effect, 4), origin: { x: 48, y: 117 } };
  const plan = planTimeline(effect, scene, { lead: 265, flash_span: 155, linger: 610 });
  const first = (name) => plan.events.find((event) => event.name === name);
  assert.deepEqual(plan.markers.map(({ name, timeMs }) => [name, timeMs]), [['strike', 325]]);
  assert.equal(first('charge').lifetime, 345);
  assert.equal(first('chain').time, 325);
  assert.equal(first('chain').lifetime, 155);
  assert.equal(first('residue').time, 345);
  assert.equal(first('residue').lifetime, 610);
});
