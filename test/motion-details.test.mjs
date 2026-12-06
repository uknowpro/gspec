import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { motionFrameAt, motionPoint, motionPoseAt, poseAt } from '../runtime/motion.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite } from '../runtime/sprites.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { timingReport } from '../runtime/timing-report.mjs';

test('a root track preserves local poses and drives phase and reversal cues', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/motion_route_lab.gspec', import.meta.url), 'utf8'));
  const plan = planTimeline(effect);
  const carrier = plan.motionByName.get('carrier');
  assert.equal(carrier.root.length, 6);
  assert.deepEqual([poseAt(carrier, 185).x, poseAt(carrier, 185).y], [39, -30]);
  const inPlace = planTimeline(effect, { rootMotion: 'inPlace' }).motionByName.get('carrier');
  assert.deepEqual([poseAt(inPlace, 185).x, poseAt(inPlace, 185).y], [0, -8]);
  assert.deepEqual(plan.markers, [{ name: 'apex', timeMs: 185 }, { name: 'reverse', timeMs: 760 }, { name: 'brake', timeMs: 1070 }]);
  assert.equal(plan.events.find(({ name }) => name === 'approach_echo').stateEnd, 550);
  assert.equal(plan.events.find(({ name }) => name === 'reverse_glint').time, 760);
  const replay = planRuntime(JSON.parse(JSON.stringify(serializeRuntime(effect))));
  assert.deepEqual(replay.phases, plan.phases);
  assert.deepEqual(replay.markers, plan.markers);
});

test('speed-qualified branches preserve the outgoing pose during interrupted transitions', () => {
  const effect = parseSpec(`gspec 1
effect state_routes {
  timeline length=600ms
  motion name=idle
  pose motion=idle at=0ms x=20px
  motion name=slow
  pose motion=slow at=0ms x=90px
  motion name=fast
  pose motion=fast at=0ms x=80px
  pose motion=fast at=40ms x=140px
  motion name=finish
  pose motion=finish at=0ms x=180px
  machine initial=idle
  state name=idle motion=idle
  state name=slow motion=slow
  state name=fast motion=fast
  state name=finish motion=finish
  transition fromState=idle toState=slow when=run minSpeed=15px/s priority=1
  transition fromState=idle toState=fast when=run minSpeed=100px/s priority=10 enterAt=40ms blendTime=100ms
  transition fromState=fast toState=finish when=stop windows=20ms:95ms blendTime=80ms
}`);
  const motionSignals = [{ at: 2, event: 'walk' }, { at: 10, event: 'run', speed: 5 }, { at: 80, event: 'run', speed: 130 },
    { at: 94, event: 'stop' }, { at: 135, event: 'stop' }];
  const plan = planTimeline(effect, { motionSignals });
  const fast = plan.motionByName.get('fast');
  const finish = plan.motionByName.get('finish');
  assert.deepEqual(plan.states.map(({ state, start }) => [state, start]), [['idle', 0], ['fast', 80], ['finish', 135]]);
  assert.equal(plan.states[1].enterAt, 40);
  assert.equal(motionPoseAt(fast, 80).x, 20);
  assert.ok(Math.abs(motionPoseAt(fast, 135 - 1e-6).x - motionPoseAt(finish, 135).x) < 1e-6);
  assert.ok(motionPoseAt(finish, 135).x < 140);
  assert.deepEqual(plan.transitionDecisions.map(({ reason }) => reason), ['event', 'speed', 'accepted', 'window', 'accepted']);
  assert.ok(timingReport(plan).some(({ type }) => type === 'transition_window'));
  assert.ok(!parseSpec(`effect old {\n timeline length=600ms\n motion name=regular\n pose motion=regular at=0ms\n}`).roots);
});

test('stride advances by distance and selects the opposite socket on mirror', () => {
  const sprite = 'sprites/runner.sprite.json';
  const anchors = { left: [2, 4], right: [13, 10] };
  const clip = normalizeSprite({ version: 1, name: 'runner', pages: [{ width: 20, height: 20 }],
    frames: Array.from({ length: 4 }, () => ({ page: 0, x: 0, y: 0, width: 20, height: 20, duration: 25, anchors })) });
  const effect = parseSpec(`gspec 1
effect footsteps {
  timeline length=300ms
  motion name=runner sprite=${sprite} stride=80px size=20px flip=true
  pose motion=runner at=0ms
  root motion=runner at=0ms x=0px
  root motion=runner at=80ms x=20px
  root motion=runner at=100ms x=40px
  root motion=runner at=200ms x=80px
  joint name=foot motion=runner anchor=left mirrorAnchor=right
}`);
  const plan = planTimeline(effect, { origin: { x: 0, y: 0 } }, {}, { spriteClips: { [sprite]: clip } });
  const runner = plan.motionByName.get('runner');
  assert.equal(motionFrameAt(runner, 79), clip.frames[0]);
  assert.equal(motionFrameAt(runner, 80), clip.frames[1]);
  assert.equal(motionFrameAt(runner, 100), clip.frames[2]);
  assert.equal(motionFrameAt(runner, 200), clip.frames[0]);
  assert.equal(motionPoint(runner, 100, plan.joints.get('foot')).x, 37);
});
