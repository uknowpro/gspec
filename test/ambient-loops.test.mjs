import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeWav, eventAudioDuration, mixTimelineChannels } from '../runtime/audio.mjs';
import { encodeWav } from '../runtime/effect.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { serializeRuntime, planRuntime } from '../runtime/runtime.mjs';
import { audioLoopMetadata, inspectLoop, readSample, sampleWindow } from '../runtime/sample-loop.mjs';
import { parseSpec } from '../runtime/spec.mjs';

const rate = 8000;
const uri = 'ambience.wav';
const sample = Float32Array.from({ length: 8000 }, (_, index) => Math.sin(index * Math.PI / 40) * (index < 6000 ? 0.34 : 0.15));
const bounds = { start: 800, end: 6000 };
const source = decodeWav(encodeWav(sample, rate, null, 'pcm24', bounds));
const assets = new Map([[uri, source]]);
const recipe = serializeRuntime(parseSpec(`gspec 1
effect room_loop {
  timeline length=2300ms
  cue name=bed at=0ms audio=sample sample=${uri} sampleLoop=true sampleLoopFade=96 sampleResume=true
    sampleReleaseAt=1700ms ambientCurve=0:0.3/1:1 lifetime=2250ms gain=100% attack=0ms release=15ms
}`));

test('PCM loop frames round-trip and retain an intro, a repeat, and a release tail', () => {
  assert.deepEqual(source.loop, bounds);
  const plan = planRuntime(recipe);
  const [bed] = plan.events;
  const window = sampleWindow(bed, source);
  assert.deepEqual([window.loopIn, window.loopOut, window.crossfade], [800, 6000, 96]);
  assert.ok(Math.abs(readSample(source.samples, window, 6026, true) - source.samples[922]) < 1e-6);
  assert.equal(readSample(source.samples, window, 2400, true, 0, 400), source.samples[6400]);
  assert.equal(eventAudioDuration(bed, assets, plan), 1950);
  const output = mixTimelineChannels(plan, rate, assets).left;
  assert.ok(output.slice(13600, 15598).some(Boolean));
  assert.equal(output.slice(15600).some(Boolean), false);
  const metadata = audioLoopMetadata(plan, output, rate, assets);
  assert.deepEqual([metadata.sources[0].introSamples, metadata.sources[0].tailSamples], [800, 2000]);
  assert.equal(inspectLoop(Float32Array.of(0.8, 0.77, -0.7, -0.8), 0, 4, rate).clickRisk, true);
});

test('host clock restores a sustained sample position and keeps independent wall sounds running', () => {
  const plain = mixTimelineChannels(planRuntime(recipe), rate, assets).left;
  const elapsedMs = 1220;
  const resumed = planRuntime(recipe, { event: { ambience: { elapsedMs } } });
  const restarted = mixTimelineChannels(resumed, rate, assets).left;
  assert.deepEqual(restarted.slice(200, 520), plain.slice(200 + elapsedMs * 8, 520 + elapsedMs * 8));
  const control = { ambience: { elapsedMs, paused: true, rate: 0.5, releaseAtMs: 700, activity: 80 } };
  const state = planEngineEvent(recipe, { event: control }).events[0].sampleLoop;
  assert.deepEqual([state.paused, state.elapsedMs, state.rate, state.releaseMs], [true, 1220, 0.5, 350]);
  const stopped = mixTimelineChannels(planRuntime(recipe, { event: control }), rate, assets).left;
  assert.equal(stopped.length, 0);
  const wall = serializeRuntime(parseSpec(`gspec 1
effect wall {
  timeline length=400ms
  cue at=60ms audio=bell ambientCurve=0:1/1:1 audioClock=wall lifetime=330ms
}`));
  assert.ok(mixTimelineChannels(planRuntime(wall, { event: control }), rate).left.some(Boolean));
});

test('ambient variations have uneven intervals and remain bounded during three minutes of playback', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
  const ambient = parseSpec(read('examples/reservoir_loop.gspec').toString('utf8'));
  const room = { anchors: { vent: { x: 242, y: 100 }, pump: { x: 195, y: 117 }, relay: { x: 110, y: 85 } } };
  const payload = serializeRuntime(ambient, { scene: room });
  const tiles = new Map(['kiln_air', 'reservoir_rotor', 'lichen_relay'].map((name) => {
    const path = `examples/media/${name}.wav`;
    const data = read(path);
    return [path, decodeWav(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))];
  }));
  const quiet = planRuntime(payload, { event: { ambience: { activity: 7 } } });
  const busy = planRuntime(payload, { event: { ambience: { activity: 92 } } });
  assert.ok(quiet.events.find(({ name }) => name === 'kiln').gainScale > busy.events.find(({ name }) => name === 'kiln').gainScale);
  assert.ok(quiet.events.find(({ name }) => name === 'relay').gainScale < busy.events.find(({ name }) => name === 'relay').gainScale);
  const detail = busy.events.filter(({ name }) => name === 'bird').map(({ time }) => time);
  assert.ok(new Set(detail.slice(1).map((time, index) => Math.round(time - detail[index]))).size > 1);
  const mix = mixTimelineChannels(busy, rate, tiles);
  assert.equal(mix.clipped, 0);
  assert.equal(audioLoopMetadata(busy, mix.left, rate, tiles).sources.length, 3);
  const repeated = Float32Array.from({ length: 180 * rate }, (_, index) => mix.left[index % mix.left.length]);
  let peak = 0;
  for (const frame of repeated) peak = Math.max(peak, Math.abs(frame));
  assert.ok(peak > 0.07 && peak < 0.91);
  assert.ok(repeated.every(Number.isFinite));
});
