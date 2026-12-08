import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodePCM16Wav, mixTimelineChannels } from '../runtime/audio.mjs';
import { parseComposedSpec } from '../runtime/components.mjs';
import { encodeWav } from '../runtime/effect.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';

const rate = 8000;
const spec = (body) => `gspec 1\neffect sound {\n  timeline length=1100ms seed=191\n${body}\n}`;
const peak = (samples) => samples.reduce((value, sample) => Math.max(value, Math.abs(sample)), 0);

test('four independently configurable sound families replay from the runtime payload', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const effect = parseComposedSpec(read('examples/element_sound_lab.gspec'), read);
  const plan = planTimeline(effect);
  assert.equal(plan.events.length, 12);
  assert.ok(plan.events.every(({ visual }) => visual === 'none'));
  assert.deepEqual([...new Set(plan.events.map(({ audio }) => audio))], ['force', 'fire', 'frost', 'lightning']);
  assert.deepEqual(plan.events.filter(({ audio }) => audio === 'lightning')
    .map(({ time, soundStage }) => [time, soundStage]), [[3190, 'body'], [3362, 'attack'], [3390, 'tail']]);
  const runtime = serializeRuntime(effect);
  assert.equal(runtime.version, 3);
  const mix = mixTimelineChannels(plan, rate);
  assert.ok(mix.rms > 0.01);
  assert.deepEqual(mixTimelineChannels(planRuntime(JSON.parse(JSON.stringify(runtime))), rate), mix);
  const recipes = ['force', 'fire', 'frost', 'lightning'].map((audio) =>
    mixTimelineChannels(planTimeline(parseSpec(spec(`  cue at=0ms audio=${audio} drive=62% pitch=240Hz lifetime=1000ms`))), rate));
  assert.ok(recipes.every(({ left }) => peak(left) > 0.08));
  for (const first of recipes) for (const second of recipes) if (first !== second) assert.notDeepEqual(first.left, second.left);
});

test('sample editing preserves stereo and smooths a trimmed loop seam', () => {
  const left = Float32Array.from({ length: 800 }, (_, index) => index / 800 * 0.8 - 0.4);
  const right = left.map((value) => -value);
  const asset = decodePCM16Wav(encodeWav(left, rate, right));
  const assets = new Map([['audio/loop.wav', asset]]);
  const cue = '  cue at=0ms audio=sample sample=audio/loop.wav gain=100% sampleStart=10ms sampleEnd=90ms sampleLoop=true lifetime=300ms';
  const mono = mixTimelineChannels(planTimeline(parseSpec(spec(cue))), rate, assets);
  assert.equal(mono.right, null);
  assert.ok(peak(mono.left) < 0.00004);
  const stereo = (options) => mixTimelineChannels(planTimeline(parseSpec(spec(`${cue} sampleChannels=stereo ${options}`))), rate, assets);
  const raw = stereo('');
  const faded = stereo('sampleCrossfade=14ms');
  assert.ok(raw.left[400] > 0 && raw.right[400] < 0);
  assert.ok(Math.abs(raw.left[640] - raw.left[639]) > 0.5);
  assert.ok(Math.abs(faded.left[640] - faded.left[639]) < 0.02);
  assert.ok(Math.abs(faded.left[1168] - faded.left[1167]) < 0.02);
  assert.ok(Math.abs(faded.left[200] + faded.right[200]) < 0.0001);
  assert.throws(() => parseSpec(spec(cue.replace('sampleLoop=true', 'sampleCrossfade=10ms'))), /sampleCrossfade/);
});

test('seeded take rotation avoids immediate duplicates and reports excess amplitude', () => {
  const choices = 'audio/a.wav,audio/b.wav,audio/c.wav';
  const source = spec(`  cue at=0ms audio=sample sampleSet=${choices} sampleRepeat=avoid count=15 every=40ms gainJitter=10% pitchJitter=1st`);
  const plan = planTimeline(parseSpec(source));
  assert.equal(plan.events.length, 15);
  assert.ok(plan.events.every(({ sample }, index, events) => !index || sample !== events[index - 1].sample));
  assert.deepEqual(plan.events, planTimeline(parseSpec(source)).events);
  const stacks = parseSpec(spec('  cue at=0ms audio=force gain=100% count=12 lifetime=400ms'));
  const mix = mixTimelineChannels(planTimeline(stacks), rate);
  assert.ok(mix.clipped > 0 && mix.peak > 1 && mix.rms > 0);
  assert.ok(peak(mix.left) <= 0.901);
});
