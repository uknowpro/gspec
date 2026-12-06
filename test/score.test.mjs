import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { serializeRuntime, planRuntime } from '../runtime/runtime.mjs';
import { scoreAlignment } from '../runtime/score.mjs';
import { parseSpec } from '../runtime/spec.mjs';

const read = (name) => readFileSync(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8');
const relay = serializeRuntime(parseSpec(read('relay_score')));
const rate = 8000;

test('musical changes quantize to the chosen boundary while visual cues follow the shared beat', () => {
  for (const [quantize, start] of [['beat', 4500], ['bar', 6000], ['end', 8000]]) {
    const event = { musicChanges: [{ at: 4370, state: 'battle', quantize }] };
    const plan = planEngineEvent(relay, { event });
    assert.equal(plan.music.sections[1].start, start);
    assert.equal(plan.events.find(({ name }) => name === 'hats').timeMs, start);
    assert.equal(plan.events.find(({ name }) => name === 'switch_wave').timeMs, 6000);
    const notes = plan.events.filter(({ name }) => name === 'relay_keys');
    assert.notEqual(notes.find(({ timeMs }) => timeMs === 0).pitch, notes.find(({ timeMs }) => timeMs === 2000).pitch);
  }
  const jingles = serializeRuntime(parseSpec(read('jingle_signals')), { channels: 'audio' });
  const voices = ['success', 'failure', 'reward'].map((state) => {
    const plan = planRuntime(jingles, { event: { musicChanges: [{ at: 0, state }] } });
    assert.deepEqual(plan.music.meter, [6, 8]);
    assert.ok(plan.events.some(({ name }) => name === `${state}_keys`));
    return mixTimelineChannels(plan, rate).left;
  });
  assert.notDeepEqual(voices[0], voices[1]);
  assert.notDeepEqual(voices[0], voices[2]);
});

test('fractional tempos keep long stems within half a sample of the beat grid', () => {
  const effect = parseSpec(`gspec 1
effect long_meter {
  timeline length=100000ms loop=true
  music bpm=123.47 meter=7/8 rootNote=C3 mode=minor
  pattern name=key instrument=chime notes=0~70,-,4*2~40,-,-,-,2~42
  pattern name=pulse instrument=kick notes=x,-,-,-,x,-,-
}`);
  const plan = planRuntime(serializeRuntime(effect));
  const { left, stems } = mixTimelineChannels(plan, rate, new Map(), { includeStems: true });
  const alignment = scoreAlignment(plan.music, rate, left.length, stems);
  assert.equal(left.length, 800000);
  assert.ok(alignment.maximumErrorSamples <= 0.500001);
  assert.deepEqual(alignment.stemEndOffsets, { key: 0, pulse: 0 });
  assert.ok(left.some((sample) => sample !== 0));
});
