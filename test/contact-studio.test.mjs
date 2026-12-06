import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mixTimelineChannels, synthStageSamples } from '../runtime/audio.mjs';
import { auditSound } from '../runtime/audio-processing.mjs';
import { parseComposedSpec } from '../runtime/components.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { footwearKinds, soundSurfaces, surfaceCoverage } from '../runtime/sound-materials.mjs';
import { parseSpec } from '../runtime/spec.mjs';

const project = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, project), 'utf8');
const recipe = serializeRuntime(parseComposedSpec(read('examples/contact_studio.gspec'), read));
const rate = 16000;

test('contact presets keep visual motion markers and variations in the exported runtime', () => {
  const plan = planRuntime(recipe);
  const event = (name) => plan.events.find((candidate) => candidate.name === name);
  assert.equal(event('heel').time, 430);
  assert.equal(event('toe').time - event('heel').time, 68);
  assert.deepEqual(plan.events.filter(({ audio }) => audio === 'mechanism').map(({ propAction }) => propAction), ['open', 'slide', 'close']);
  const takes = (timeline) => timeline.events.filter(({ name }) => name === 'stride').map(({ soundTake }) => soundTake);
  assert.deepEqual(takes(plan), takes(planRuntime(recipe)));
  assert.ok(takes(plan).every((take, index, ordered) => index === 0 || take !== ordered[index - 1]));
  for (const shoe of footwearKinds) for (const surface of soundSurfaces) {
    assert.ok(surfaceCoverage(surface, shoe));
    assert.ok(!auditSound(synthStageSamples({ ...event('stride'), footwear: shoe, soundMaterial: surface }, 'full', rate), rate).silent);
  }
  const quiet = planRuntime(recipe, { preset: 'taps' });
  const strong = planRuntime(recipe, { preset: 'fractures' });
  const glassTail = ({ events }) => auditSound(synthStageSamples(events.find(({ name }) => name === 'glass'), 'tail', rate), rate);
  assert.equal(glassTail(quiet).silent, true);
  assert.equal(glassTail(strong).silent, false);
  const { left, right } = mixTimelineChannels(strong, rate);
  assert.ok(right);
  assert.equal(auditSound(left, rate).clipped, 0);
});

test('host contact conditions and movement change the synthesized footstep', () => {
  const runtime = serializeRuntime(parseSpec(`gspec 1
effect host_step {
  timeline length=400ms
  cue at=12ms audio=step soundMaterial=scene surfaceState=scene footwear=rubber lifetime=300ms
}`));
  const wet = planRuntime(runtime, { event: { material: 'wood', surfaceState: 'wet', motionSpeed: 180 } }).events[0];
  const dry = planRuntime(runtime, { event: { material: 'wood', surfaceState: 'dry', motionSpeed: 80 } }).events[0];
  assert.equal(wet.stepSpeed, 180);
  assert.equal(wet.soundMaterial, 'wood');
  assert.equal(wet.surfaceState, 'wet');
  assert.notDeepEqual(synthStageSamples(wet, 'full', rate), synthStageSamples(dry, 'full', rate));
});
