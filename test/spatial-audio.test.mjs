import assert from 'node:assert/strict';
import test from 'node:test';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { stereoFoldReport } from '../runtime/audio-processing.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';

const recipe = serializeRuntime(parseSpec(`gspec 1
effect valve {
  timeline length=740ms
  cue at=40ms audio=sample sample=near.wav farSample=far.wav audioDistance=10px:110px
    gain=100% lifetime=100ms spatialPan=28% farWidth=20% occlusion=100% occlusionCutoff=700Hz audioSpace=scene reverbSend=80%
}`));
const rate = 8000;
const assets = new Map(['near.wav', 'far.wav'].map((name, index) => [name, { rate,
  samples: Float32Array.from({ length: 800 }, (_, sample) => Math.sin(sample * (index ? 0.083 : 0.3)) * 0.31) }]));

test('near and far audio remains continuous at the midpoint and responds to doors and room reflections', () => {
  const pose = (distance, extras) => ({ event: { listener: { x: 180 - distance, y: 122 }, ...extras } });
  const plan = (distance, extras) => planRuntime(recipe, pose(distance, extras));
  const render = (distance, extras) => mixTimelineChannels(plan(distance, extras), rate, assets);
  const left = render(59.99).left, right = render(60.01).left;
  assert.ok(left.every((sample, index) => Math.abs(sample - right[index]) < 0.001));
  const dry = render(60);
  const cave = render(60, { audioSpace: 'cave' });
  assert.equal(dry.left.slice(rate * 0.17).some(Boolean), false);
  assert.equal(cave.left.slice(rate * 0.17).some(Boolean), true);
  const door = { x: 142, y: 103, width: 5, height: 39, transmission: 0.04 };
  const closed = planEngineEvent(recipe, pose(60, { audioObstacles: [door], audioSpace: 'cave' })).events[0];
  const opened = planEngineEvent(recipe, pose(60, { audioObstacles: [{ ...door, openness: 1 }] })).events[0];
  assert.ok(closed.gain < opened.gain && closed.spatial.lowPassHz < opened.spatial.lowPassHz);
  assert.equal(closed.spatial.room, 'cave');
  assert.deepEqual(closed.sampleBlend, { near: 'near.wav', far: 'far.wav', mix: 0.5 });
  assert.ok(closed.spatial.panStrength < 0.28);
  assert.throws(() => plan(60, { audioObstacles: [{ ...door, openness: 1.1 }] }), /openness/);
});

test('distance settles equal-priority voice contention and stereo analysis detects cancellation', () => {
  const crowded = serializeRuntime(parseSpec(`gspec 1
effect crowd {
  timeline length=500ms
  bus audioGroup=fx voiceLimit=1 gain=100% ceiling=20%
  cue name=distant at=0ms audio=bell target=attached anchor=far audioDistance=10px:150px gain=100% lifetime=300ms
  cue name=close at=0ms audio=bell target=attached anchor=near audioDistance=10px:150px gain=100% lifetime=300ms
}`));
  const plan = planRuntime(crowded, { event: { listener: { x: 0, y: 0 }, anchors: { far: { x: 140, y: 0 }, near: { x: 5, y: 0 } } } });
  const mix = mixTimelineChannels(plan, rate, assets, { includeStems: true, includeGroupStems: true });
  assert.equal(mix.dropped, 1);
  assert.deepEqual([...mix.stems.keys()], ['close']);
  assert.ok(mix.busLevels.fx.before > 0.2);
  assert.ok(mix.busLevels.fx.limitedFrames > 0);
  const signal = Float32Array.of(0.2, -0.2, 0.5, -0.5);
  assert.deepEqual(stereoFoldReport(signal, signal.map((sample) => -sample)), { correlation: -1, retainedEnergy: 0, cancellation: true });
});
