import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { clockElapsed, planClocks, wallDuration } from '../runtime/clocks.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { motionPoint, motionZonesAt, poseAt } from '../runtime/motion.mjs';
import { activeMotionTime, scheduledPoses } from '../runtime/motion-state.mjs';
import { planRuntime, runtimeMarkers, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite, spriteFrameAt } from '../runtime/sprites.mjs';
import { impactAt, planTimeline, visibleEvents } from '../runtime/timeline.mjs';
import { timingCSV, timingReport } from '../runtime/timing-report.mjs';
import { writeStatementSetting } from '../web/editor-tools.mjs';
import { sourceHistory } from '../web/source-history.mjs';

const demo = await readFile(new URL('../examples/signal_relay.gspec', import.meta.url), 'utf8');
const portable = (value) => JSON.parse(JSON.stringify(value, (key, item) => key === 'line' ? undefined : item));

test('one revised contact marker moves pose, visual cue, audio and impact in preview and runtime export', () => {
  const first = parseSpec(demo);
  const line = first.markers[0].line;
  const revised = parseSpec(writeStatementSetting(demo, line, 'at', '1000ms'));
  const scene = { impact: { x: 191, y: 107 } };
  const variant = 'backup';
  for (const [effect, time] of [[first, 920], [revised, 1000]]) {
    const plan = planTimeline(effect, scene, {}, { variant });
    const payload = JSON.parse(JSON.stringify(serializeRuntime(effect, { variant, scene })));
    const exported = planRuntime(payload);
    assert.deepEqual(portable(exported.events), portable(plan.events));
    assert.deepEqual(portable(exported.motions), portable(plan.motions));
    assert.deepEqual(runtimeMarkers(exported), [{ name: 'contact', timeMs: time }]);
    assert.equal(poseAt(exported.motions[0], time).x, 0);
    assert.ok(poseAt(exported.motions[0], time - 1).x < 0);
    assert.equal(exported.events.find(({ name }) => name === 'core').time, time);
    assert.equal(exported.events.find(({ name }) => name === 'contact_tone').time, time);
    assert.equal(exported.events.find(({ name }) => name === 'contact_tone').pitch, 860);
    assert.equal(impactAt(exported, time + 10).time, time);
    const zone = motionZonesAt(exported, time)[0];
    const joint = motionPoint(exported.motions[0], time, exported.joints.get('probe_tip'));
    const indicator = exported.events.find(({ name }) => name === 'indicator');
    assert.equal(zone.x, joint.x);
    assert.equal(zone.y, joint.y);
    assert.equal(indicator.x, joint.x);
    assert.equal(indicator.y, joint.y);
    assert.equal(indicator.entity, 'probe_tip');
    assert.equal(motionZonesAt(exported, time + 72).length, 0);
    const report = timingReport(exported);
    assert.ok(timingCSV(report).includes(`"marker","contact","${time}","${time}"`));
    assert.equal(report.find(({ type, name }) => type === 'audio' && name === 'contact_tone').start, time);
    const { stems } = mixTimelineChannels(exported, 44100, new Map(), { includeStems: true });
    const stem = stems.get('contact_tone').left;
    const sample = Math.round(time * 44.1);
    assert.ok(stem.subarray(0, sample).every((value) => value === 0));
    assert.ok(stem.subarray(sample, sample + 25).some((value) => value !== 0));
  }
});

test('recording a new edit after undo discards redo and opening a different document resets history', () => {
  const history = sourceHistory('first');
  history.record('second');
  history.record('third');
  assert.equal(history.undo(), 'second');
  assert.equal(history.redo(), 'third');
  assert.equal(history.undo(), 'second');
  history.record('fourth');
  assert.equal(history.canRedo(), false);
  assert.equal(history.undo(), 'second');
  history.reset('other');
  assert.equal(history.canUndo(), false);
  assert.equal(history.canRedo(), false);
});

test('ping-pong sprites preserve unequal frame durations and do not repeat either endpoint', () => {
  const frames = [10, 20, 30, 40].map((duration, x) => ({ page: 0, x, y: 0, width: 1, height: 1, duration }));
  const clip = normalizeSprite({ version: 1, name: 'probe', playback: 'pingpong', pages: [{ width: 4, height: 1 }], frames });
  assert.deepEqual([0, 10, 30, 60, 100, 129, 130, 149, 150].map((time) => spriteFrameAt(clip, time).x), [0, 1, 2, 3, 2, 2, 1, 1, 0]);
});

test('rejects missing markers and marker-linked poses outside the timeline', () => {
  assert.throws(() => parseSpec(demo.replace('marker name=contact', 'marker name=other')), /마커를 찾을 수 없습니다/);
  assert.throws(() => parseSpec(demo.replace('marker name=contact at=920ms', 'marker name=contact at=400ms')), /포즈가 타임라인 범위를/);
  assert.throws(() => parseSpec(demo.replace('offset=-430ms', 'offset=-180ms')), /같은 시점에 포즈/);
});

test('local clocks stretch cues without moving contact, and the same ramps replay from exported JSON', () => {
  const source = demo.replace('  marker name=', `  clock channel=visual at=900ms length=400ms rate=50%
  clock channel=audio at=900ms length=600ms rate=50% ramp=20ms
  clock channel=motion at=780ms length=340ms rate=45% ramp=60ms
  clock channel=camera at=940ms length=200ms rate=35% ramp=30ms
  marker name=`);
  const effect = parseSpec(source);
  const plan = planTimeline(effect);
  const replay = planRuntime(JSON.parse(JSON.stringify(serializeRuntime(effect))));
  assert.deepEqual(plan.clocks, replay.clocks);
  for (const track of [plan, replay]) {
    assert.equal(poseAt(track.motions[0], 920).x, 0);
    const flash = visibleEvents(track, 1120).find(({ event }) => event.name === 'core');
    assert.equal(flash.event.time, 920);
    assert.equal(flash.age, 100);
    const { stems } = mixTimelineChannels(track, 10000, new Map(), { includeStems: true });
    const stem = stems.get('contact_tone').left;
    assert.ok(stem.subarray(0, 9200).every((value) => value === 0));
    assert.ok(stem.subarray(13000, 13200).some((value) => value !== 0));
    assert.notEqual(impactAt(track, 1040).offsetX, impactAt(planTimeline(parseSpec(demo)), 1040).offsetX);
  }
  assert.throws(() => parseSpec(source.replace('  marker name=', '  clock channel=audio at=1100ms length=200ms rate=200%\n  marker name=')), /겹칠 수 없습니다/);
});

test('clock ramps integrate across neutral intervals and repeat with a loop', () => {
  const { audio } = planClocks([{ channel: 'audio', at: 100, length: 400, rate: 50, ramp: 100 }]);
  assert.equal(clockElapsed(audio, 0, 100), 100);
  assert.equal(clockElapsed(audio, 100, 200), 75);
  assert.equal(clockElapsed(audio, 100, 500), 250);
  assert.equal(clockElapsed(audio, 500, 700), 200);
  assert.equal(clockElapsed(audio, 700, 1020, 800), 285);
  assert.ok(Math.abs(wallDuration(audio, 100, 250, 600) - 400) < .00001);
});

test('trimmed samples and authored group levels survive export while group solo only auditions that mix', () => {
  const effect = parseSpec(`gspec 1
effect trim_mix {
  timeline length=100ms
  bus audioGroup=fx gain=50%
  bus audioGroup=ambience mute=true
  cue name=trim at=10ms audio=sample sample=chirp.wav sampleStart=2ms sampleEnd=5ms gain=100% attack=0ms release=0ms
  cue name=bed at=0ms audio=bell audioGroup=ambience
  cue name=hint at=20ms audio=bell audioGroup=ui
}`);
  const assets = new Map([['chirp.wav', { rate: 1000, samples: Float32Array.of(0.1, 0.1, 0.4, 0.6, 0.8, 0.1) }]]);
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect)));
  const plan = planRuntime(payload);
  const audition = mixTimelineChannels(plan, 1000, assets, { group: 'fx', includeStems: true });
  const full = mixTimelineChannels(plan, 1000, assets, { includeStems: true });
  assert.equal(full.stems.has('bed'), false);
  assert.equal(full.stems.has('hint'), true);
  assert.equal(audition.stems.has('hint'), false);
  assert.deepEqual([...audition.left.subarray(9, 15)].map((value) => Math.round(value * 100)), [0, 20, 30, 40, 0, 0]);
  assert.deepEqual(full.stems.get('trim').left, audition.stems.get('trim').left);
});

test('motion transitions respect signal speed, state locks, and buffered windows in exported plans', async () => {
  const file = new URL('../examples/inspection_cycle.gspec', import.meta.url);
  const source = parseSpec(await readFile(file, 'utf8'));
  const event = { motionSignals: [
    { at: 0, event: 'approach', speed: 29 }, { at: 300, event: 'approach', speed: 60 },
    { at: 320, event: 'scan' }, { at: 570, event: 'scan' }, { at: 1530, event: 'reset' },
  ] };
  const plan = planRuntime(serializeRuntime(source), { event });
  assert.deepEqual(plan.states.map(({ state, start }) => [state, start]), [['idle', 0], ['approach', 300], ['scan', 740], ['idle', 1530]]);
  const scan = plan.motions.find(({ name }) => name === 'scan_probe');
  assert.equal(activeMotionTime(scan, 739), undefined);
  assert.equal(activeMotionTime(scan, 740), 0);
  assert.deepEqual(scheduledPoses(scan), [740, 890, 1260]);
  assert.equal(motionZonesAt(plan, 739).length, 0);
  assert.equal(motionZonesAt(plan, 740)[0].role, 'sensor');
  assert.throws(() => sceneFromGameEvent({ motionSignals: [{ at: -1, event: 'scan' }] }), /Invalid motion signal/);
  assert.equal(planRuntime(serializeRuntime(source), { event: { motionSignals: event.motionSignals.slice(0, 3) } }).states.at(-1).state, 'approach');
});
