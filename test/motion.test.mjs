import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { sampleOutline, triangulateOutline } from '../runtime/area.mjs';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { clockElapsed, planClocks, wallDuration } from '../runtime/clocks.mjs';
import { cameraAt } from '../runtime/camera.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { motionContactsAt, motionPoint, motionZonesAt, poseAt } from '../runtime/motion.mjs';
import { activeMotionTime, scheduledPoses } from '../runtime/motion-state.mjs';
import { planRuntime, runtimeMarkers, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite, resolveSpriteEdit, spriteFrameAt } from '../runtime/sprites.mjs';
import { impactAt, planTimeline, seededRandom, visibilityAt, visibleEvents } from '../runtime/timeline.mjs';
import { particleStates } from '../runtime/visuals.mjs';
import { timingCSV, timingReport } from '../runtime/timing-report.mjs';
import { writeStatementSetting } from '../web/editor-tools.mjs';
import { sampleScene } from '../web/samples.mjs';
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
    const probe = exported.motionByName.get('probe');
    assert.equal(poseAt(probe, time).x, 0);
    assert.ok(poseAt(probe, time - 1).x < 0);
    assert.equal(exported.events.find(({ name }) => name === 'core').time, time);
    assert.equal(exported.events.find(({ name }) => name === 'contact_tone').time, time);
    assert.equal(exported.events.find(({ name }) => name === 'contact_tone').pitch, 860);
    assert.equal(impactAt(exported, time + 10).time, time);
    const zone = motionZonesAt(exported, time)[0];
    const joint = motionPoint(probe, time, exported.joints.get('probe_tip'));
    const indicator = exported.events.find(({ name }) => name === 'indicator');
    assert.equal(zone.x, joint.x);
    assert.equal(zone.y, joint.y);
    assert.equal(indicator.x, joint.x);
    assert.equal(indicator.y, joint.y);
    assert.equal(indicator.entity, 'probe_tip');
    assert.equal(motionZonesAt(exported, time + 72).length, 0);
    const [contact] = motionContactsAt(exported, time);
    assert.equal(contact.source, 'probe_sensor');
    assert.equal(contact.target, 'relay_socket');
    assert.ok(contact.depth > 0 && contact.normal.x > 0.9);
    assert.equal(motionContactsAt(exported, time - 1).length, 0);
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
  assert.throws(() => parseSpec(demo.replace('marker "contact"', 'marker "other"')), /마커를 찾을 수 없습니다/);
  assert.throws(() => parseSpec(writeStatementSetting(demo, parseSpec(demo).markers[0].line, 'at', '400ms')), /포즈가 타임라인 범위를/);
  assert.throws(() => parseSpec(demo.replace(/(offset\s*=\s*)-430ms/, '$1-180ms')), /같은 시점에 포즈/);
});

test('local clocks stretch cues without moving contact, and the same ramps replay from exported JSON', () => {
  const source = demo.replace('  marker "contact"', `  clock channel=visual at=900ms length=400ms rate=50%
  clock channel=audio at=900ms length=600ms rate=50% ramp=20ms
  clock channel=motion at=780ms length=340ms rate=45% ramp=60ms
  clock channel=camera at=940ms length=200ms rate=35% ramp=30ms
  marker "contact"`);
  const effect = parseSpec(source);
  const plan = planTimeline(effect);
  const replay = planRuntime(JSON.parse(JSON.stringify(serializeRuntime(effect))));
  assert.deepEqual(plan.clocks, replay.clocks);
  for (const track of [plan, replay]) {
    assert.equal(poseAt(track.motionByName.get('probe'), 920).x, 0);
    const flash = visibleEvents(track, 1120).find(({ event }) => event.name === 'core');
    assert.equal(flash.event.time, 920);
    assert.equal(flash.age, 100);
    const { stems } = mixTimelineChannels(track, 10000, new Map(), { includeStems: true });
    const stem = stems.get('contact_tone').left;
    assert.ok(stem.subarray(0, 9200).every((value) => value === 0));
    assert.ok(stem.subarray(13000, 13200).some((value) => value !== 0));
    assert.notEqual(impactAt(track, 1040).offsetX, impactAt(planTimeline(parseSpec(demo)), 1040).offsetX);
  }
  assert.throws(() => parseSpec(source.replace('  marker "contact"', '  clock channel=audio at=1100ms length=200ms rate=200%\n  marker "contact"')), /겹칠 수 없습니다/);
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
  assert.deepEqual(plan.events.map(({ name, time }) => [name, time]), [['scan_start', 740], ['scan_trace', 770]]);
  assert.throws(() => sceneFromGameEvent({ motionSignals: [{ at: -1, event: 'scan' }] }), /Invalid motion signal/);
  const noScan = planRuntime(serializeRuntime(source), { event: { motionSignals: event.motionSignals.slice(0, 3) } });
  assert.equal(noScan.states.at(-1).state, 'approach');
  assert.equal(noScan.events.length, 0);
  assert.deepEqual(noScan.transitionWindows.map(({ start, end }) => [start, end]), [[740, 830], [920, 1040]]);
  for (const [signalAt, expected] of [[829, 829], [830, 920], [1039, 1039], [1040, undefined]]) {
    const replay = planRuntime(serializeRuntime(source), { event: { motionSignals: [
      { at: 300, event: 'approach', speed: 60 }, { at: signalAt, event: 'scan' },
    ] } });
    assert.equal(replay.states.find(({ state }) => state === 'scan')?.start, expected);
  }
  assert.ok(timingCSV(timingReport(noScan)).includes('"transition_window","approach.scan","920","1040"'));
  const shifted = planRuntime(serializeRuntime(source), {
    event: { motionSignals: event.motionSignals.map((signal) => ({ ...signal, at: signal.at + 100 })) },
  });
  assert.deepEqual(shifted.events.map(({ time }) => time), [840, 870]);
  assert.equal(motionZonesAt(shifted, 839).length, 0);
  assert.equal(motionZonesAt(shifted, 840)[0].role, 'sensor');
  const payload = serializeRuntime(source);
  const left = planRuntime(payload, { event: { ...event, sourceId: 'courier-a', anchors: { actor: { x: 20, y: 32 } } } });
  const right = planRuntime(payload, { event: { ...event, sourceId: 'courier-b', anchors: { actor: { x: 115, y: 55 } } } });
  assert.deepEqual(left.states, right.states);
  for (const [index, original] of left.events.entries()) {
    const other = right.events[index];
    assert.equal(other.time, original.time);
    assert.ok(Math.abs(other.x - original.x - 95) < 1e-9);
    assert.ok(Math.abs(other.y - original.y - 23) < 1e-9);
    assert.notEqual(original.seed, other.seed);
  }
  const stationaryEvent = { ...event, rootMotion: 'inPlace', anchors: { actor: { x: 20, y: 32 } } };
  const stationary = planRuntime(payload, { event: stationaryEvent });
  assert.deepEqual(stationary.states, left.states);
  const movingPose = poseAt(left.motionByName.get('scan_probe'), 150);
  assert.deepEqual(poseAt(stationary.motionByName.get('scan_probe'), 150), { ...movingPose, x: 0, y: 0 });
  assert.deepEqual(stationary.events.map(({ name, time, pitch }) => [name, time, pitch]),
    left.events.map(({ name, time, pitch }) => [name, time, pitch]));
  const [movingJoint, fixedJoint] = [left, stationary].map((plan) =>
    motionPoint(plan.motionByName.get('scan_probe'), 890, plan.joints.get('scanner')));
  assert.ok(Math.abs(movingJoint.x - fixedJoint.x - movingPose.x) < 1e-9);
  assert.ok(Math.abs(movingJoint.y - fixedJoint.y - movingPose.y) < 1e-9);
  const baked = serializeRuntime(source, { scene: sceneFromGameEvent(stationaryEvent) });
  assert.deepEqual(planRuntime(JSON.parse(JSON.stringify(baked))).motions, stationary.motions);
  assert.throws(() => sceneFromGameEvent({ rootMotion: 'unknown' }), /Invalid root motion mode/);
});

test('state entries reschedule audiovisual cues, cap their tails, and replay defense, failure, and success', async () => {
  const effect = parseSpec(await readFile(new URL('../examples/recovery_drill.gspec', import.meta.url), 'utf8'));
  const scene = sampleScene(effect, 15);
  const plan = planTimeline(effect, scene);
  const replay = planRuntime(JSON.parse(JSON.stringify(serializeRuntime(effect, { scene }))));
  assert.deepEqual(portable(plan), portable(replay));
  assert.deepEqual(plan.states.map(({ state, start }) => [state, start]),
    [['idle', 0], ['guard', 370], ['recoil', 650], ['idle', 1080], ['failure', 1370], ['idle', 1880], ['guard', 2160], ['success', 2400], ['idle', 2920]]);
  assert.deepEqual(plan.impacts.map(({ at, hold }) => [at, hold]), [[650, 42]]);
  const shields = plan.events.filter(({ name }) => name === 'shield');
  assert.notEqual(shields[0].id, shields[1].id);
  assert.deepEqual(shields.map(({ time, stateEnd }) => [time, stateEnd]), [[390, 650], [2180, 2400]]);
  const { stems } = mixTimelineChannels(plan, 10000, new Map(), { includeStems: true });
  for (const [name, start, end] of [['shield', 390, 650], ['shield', 2180, 2400], ['power_loss', 1370, 1880]]) {
    const isVisible = (time) => visibleEvents(plan, time).some(({ event }) => event.name === name);
    const stem = stems.get(name).left;
    assert.equal(isVisible(start - 1), false);
    assert.equal(isVisible(end - 1), true);
    assert.equal(isVisible(end), false);
    assert.equal(stem[start * 10 - 1], 0);
    assert.ok(stem.subarray(end * 10 - 20, end * 10).some((sample) => sample !== 0));
    assert.ok(stem.subarray(end * 10, end * 10 + 20).every((sample) => sample === 0));
  }
  assert.equal(motionZonesAt(plan, 649)[0].name, 'guard_field');
  assert.equal(motionZonesAt(plan, 650).length, 0);
  assert.equal(plan.events.find(({ name }) => name === 'restored').time, 2500);
  assert.equal(visibilityAt(plan, 640, undefined, 655).visible.some(({ event }) => event.name === 'shield'), false);
  assert.deepEqual(timingReport(plan).filter(({ name, type }) => name === 'shield' && type === 'audio')
    .map(({ start, end }) => [start, Math.round(end)]), [[390, 650], [2180, 2400]]);
  assert.equal(planRuntime(serializeRuntime(effect)).events.length, 0);
});

test('state-local sprite markers repeat on entry and safely fall back when a state exits early', () => {
  const source = `gspec 1
effect state_marker {
  timeline length=700ms
  motion name=probe
  pose motion=probe at=0ms
  machine initial=idle
  state name=idle motion=probe
  state name=scan motion=probe
  transition fromState=idle toState=scan when=start
  transition fromState=scan toState=idle when=reset
  cue name=clip onState=scan stopWithState=true at=10ms visual=sprite sprite=sprites/probe.sprite.json
  cue name=ping onState=scan at=20ms sync=clip.peak audio=bell
  cue name=delayed onState=scan stopWithState=true at=0ms audio=bell delay=100ms
}`;
  const effect = parseSpec(source);
  const scene = { motionSignals: [
    { at: 100, event: 'start' }, { at: 140, event: 'reset' }, { at: 280, event: 'start' }, { at: 540, event: 'reset' },
  ] };
  const clips = { 'sprites/probe.sprite.json': { markers: [{ name: 'peak', time: 45 }] } };
  const plan = planTimeline(effect, scene, {}, { spriteClips: clips });
  assert.deepEqual(plan.events.filter(({ name }) => name === 'ping').map(({ time }) => time), [120, 335]);
  assert.deepEqual(runtimeMarkers(plan, clips).map(({ timeMs }) => timeMs), [335]);
  assert.deepEqual(timingReport(plan).filter(({ name }) => name === 'delayed').map(({ start }) => start), [380]);
  assert.throws(() => parseSpec(source.replace('name=ping onState=scan', 'name=ping onState=idle')), /같은 상태/);
  assert.throws(() => parseSpec(source.replace('name=clip onState=scan ', 'name=clip ')), /stopWithState에는 onState/);
  assert.throws(() => parseSpec(source.replace('name=clip onState=scan', 'name=clip onState=missing')), /상태를 찾을 수 없습니다/);
  assert.throws(() => parseSpec(source.replace('sync=clip.peak', 'sync=@global')), /전역 마커/);
  assert.throws(() => parseSpec(source.replace('  cue name=delayed', '  variant name=other cue=clip onState=idle\n  cue name=delayed')), /같은 상태/);
});

test('wide-area samples stay within their oriented shapes and camera keys align to the shared arrival marker', async () => {
  const file = new URL('../examples/pressure_front.gspec', import.meta.url);
  const effect = parseSpec(await readFile(file, 'utf8'));
  const scene = { origin: { x: 50, y: 110 }, anchors: { bank: { x: 195, y: 96 } } };
  const plan = planRuntime(serializeRuntime(effect, { scene }));
  const sectors = plan.events.filter(({ name }) => name === 'warning_sector');
  assert.equal(sectors.length, 38);
  for (const { x, y } of sectors) {
    assert.ok(Math.hypot(x - 50, y - 110) <= 192);
    assert.ok(Math.abs(Math.atan2(y - 110, x - 50)) <= 38 * Math.PI / 180);
  }
  const boxes = plan.events.filter(({ name }) => name === 'arrival_wave');
  assert.equal(boxes.length, 24);
  const angle = 12 * Math.PI / 180;
  for (const { x, y } of boxes) {
    assert.ok(Math.abs((x - 195) * Math.cos(angle) + (y - 96) * Math.sin(angle)) <= 146);
    assert.ok(Math.abs((y - 96) * Math.cos(angle) - (x - 195) * Math.sin(angle)) <= 31);
  }
  assert.equal(cameraAt(plan, 990).scale, 118);
  assert.equal(cameraAt(plan, 990).x, 34);
  assert.equal(cameraAt(plan, 2800).opacity, 0);
  const shifted = parseSpec(writeStatementSetting(await readFile(file, 'utf8'),
    effect.markers.find(({ name }) => name === 'arrival').line, 'at', '1010ms'));
  const row = timingReport(planRuntime(serializeRuntime(shifted))).find(({ type, name }) => type === 'camera' && name === '3');
  assert.deepEqual(row, { type: 'camera', name: '3', start: 1010, end: 1010, x: 34, y: -3 });
});

test('the relay intercept demo joins braking, surface feedback, reflection, and a four-node cascade', async () => {
  const source = await readFile(new URL('../examples/relay_intercept.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const scene = { ...sampleScene(effect, 15), material: 'metal' };
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect, { scene })));
  const normal = planRuntime(payload);
  const slow = planRuntime(payload, { variant: 'slow' });
  assert.equal(normal.clocks, undefined);
  assert.deepEqual(Object.keys(slow.clocks), ['motion', 'visual', 'camera', 'audio']);
  assert.equal(slow.clocks.audio.keepPitch, true);
  assert.deepEqual(runtimeMarkers(normal), runtimeMarkers(slow));
  for (const plan of [normal, slow]) {
    const cue = (name) => plan.events.find((event) => event.name === name);
    const drone = plan.motionByName.get('drone');
    assert.equal(poseAt(drone, 535).x, -107);
    assert.equal(poseAt(drone, 800).scale, 86);
    assert.equal(cue('braking').time, 535);
    assert.equal(cue('ground_wave').time, 800);
    const pulse = plan.motionByName.get('pulse');
    assert.ok(poseAt(pulse, 1690).x > 0 && poseAt(pulse, 1730).x > 0);
    assert.deepEqual([poseAt(pulse, 1710).x, poseAt(pulse, 1710).y], [0, 0]);
    assert.deepEqual([1709, 1710, 1745, 1746].map((time) => activeMotionTime(pulse, time)), [1709, 1710, 1710, 1746]);
    assert.equal(activeMotionTime(drone, 1730), 1730);
    assert.equal(impactAt(plan, 1730).time, 1730);
    assert.notEqual(impactAt(plan, 1730).offsetX, 0);
    const core = plan.joints.get('pulse_core');
    assert.deepEqual(motionPoint(pulse, 1710, core), motionPoint(pulse, 1745, core));
    assert.notDeepEqual(motionPoint(pulse, 1710, core), motionPoint(pulse, 1746, core));
    assert.match(timingCSV(timingReport(plan)), /"hold","pulse","1710","1746"/);
    assert.deepEqual([cue('redirect_flash').x, cue('redirect_flash').y], [cue('rebound_core').x, cue('rebound_core').y]);
    assert.equal(cue('redirect_snap').time, 1710);
    assert.equal(cue('receiver_ping').time, 2220);
    assert.deepEqual(plan.events.filter(({ name }) => name === 'chain').map(({ time, entity }) => [time, entity]),
      [[2380, 'relay-a'], [2522, 'relay-b'], [2664, 'relay-c'], [2806, 'relay-d']]);
    const field = plan.events.filter(({ name }) => name === 'field_light');
    assert.ok(Math.max(...field.map(({ x }) => x)) - Math.min(...field.map(({ x }) => x)) >= 200);
    const { voices, stems } = mixTimelineChannels(plan, 8000, new Map(), { includeStems: true });
    assert.ok(voices <= plan.voiceLimit);
    assert.ok(stems.get('redirect_snap').left.slice(13680, 13950).some(Boolean));
  }
  assert.ok(slow.events.find(({ name }) => name === 'redirect_halo').visualDuration > 390);
  assert.notEqual(poseAt(slow.motionByName.get('pulse'), 1550).x, poseAt(normal.motionByName.get('pulse'), 1550).x);
  assert.notEqual(cameraAt(slow, 1500).scale, cameraAt(normal, 1500).scale);
  const differentMaterials = new Set();
  for (const [material, response] of [['metal', 'metal_debris'], ['glass', 'glass_debris'], ['water', 'water_splash']]) {
    const plan = planRuntime(payload, { event: { material } });
    const landing = plan.events.filter(({ name }) => ['metal_debris', 'glass_debris', 'water_splash'].includes(name));
    assert.deepEqual(landing.map(({ name, time, x, y }) => [name, time, x, y]), [[response, 800, 184, 143]]);
    assert.ok(mixTimelineChannels(plan, 8000, new Map(), { includeStems: true }).stems.get(response).left.slice(6400, 6500).some(Boolean));
    differentMaterials.add(landing[0].shape);
  }
  assert.equal(differentMaterials.size, 3);
  const feedback = ['quiet_kit', 'power_kit', 'shield_kit'].map((preset) => {
    const plan = planRuntime(payload, { preset });
    const flash = plan.events.find(({ name }) => name === 'redirect_flash');
    const snap = plan.events.find(({ name }) => name === 'redirect_snap');
    const halo = plan.events.find(({ name }) => name === 'redirect_halo');
    assert.deepEqual(plan.motions, normal.motions);
    assert.equal(flash.flashShape, 'directional');
    return [snap.gain, halo.opacity, flash.size];
  });
  assert.deepEqual(feedback, [[0.35, 0.35, 35], [0.88, 0.88, 35], [0.42, 0.57, 24]]);
  const stop = effect.impacts.find(({ motion }) => motion === 'pulse');
  assert.throws(() => parseSpec(writeStatementSetting(source, stop.line, 'motion', 'missing')), /모션을 찾을 수 없습니다/);
  const planted = parseSpec(source.replace('  cue "rebound_wake"',
    '  cue name=contact_linger at=1730ms count=2 every=16ms target=attached anchor=pulse_core follow=false visual=glow\n  cue "rebound_wake"'));
  const emissions = planTimeline(planted, scene).events.filter(({ name }) => name === 'contact_linger');
  assert.deepEqual(emissions.map(({ time }) => time), [1730, 1746]);
  assert.equal(emissions[0].x, normal.motionByName.get('pulse').origin.x);
  assert.ok(emissions[1].x > emissions[0].x);
  const motionClock = effect.clocks.find(({ channel }) => channel === 'motion');
  assert.throws(() => parseSpec(writeStatementSetting(source, motionClock.line, 'variant', 'missing')), /clock의 변형/);
  const overlap = '  clock channel=visual at=1400ms length=50ms rate=80%\n  motion "drone"';
  assert.throws(() => parseSpec(source.replace('  motion "drone"', overlap)), /겹칠 수 없습니다/);
  assert.doesNotThrow(() => parseSpec(source.replace('  motion "drone"', overlap.replace('clock channel', 'clock variant=base channel'))));
});

test('platformer footsteps emit at the moving joints and leave their effect at the plant position', async () => {
  const source = await readFile(new URL('../examples/landing_profile.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const payload = serializeRuntime(effect, { scene: sampleScene(effect, 15) });
  for (const material of ['dirt', 'water']) {
    const plan = planRuntime(payload, { event: { material } });
    const runner = plan.motionByName.get('runner');
    assert.equal(poseAt(runner, 1490).x, poseAt(runner, 1560).x);
    assert.equal(plan.events.find(({ name }) => name === 'stop_wave').time, 1490);
    const { stems } = mixTimelineChannels(plan, 8000, new Map(), { includeStems: true });
    for (const [step, time] of [['approach', 130], ['recovery', 1260]]) {
      const name = `${material}_${step}`;
      const event = plan.events.find((item) => item.name === name);
      const joint = plan.joints.get(event.entity);
      const point = motionPoint(runner, time, joint);
      assert.deepEqual([event.time, event.x, event.y, event.follows], [time, point.x, point.y, false]);
      assert.notEqual(motionPoint(runner, time + 40, joint).x, event.x);
      assert.ok(stems.get(name).left.slice(time * 8, time * 8 + 100).some(Boolean));
    }
    if (material === 'dirt') {
      const planted = plan.events.find(({ name }) => name === 'dirt_approach_mark');
      assert.equal(planted.follows, false);
      assert.ok(visibleEvents(plan, 469).some(({ event }) => event === planted));
      assert.ok(!visibleEvents(plan, 470).some(({ event }) => event === planted));
    }
  }
  const cue = effect.cues.find(({ name }) => name === 'dirt_approach');
  const repeated = parseSpec(writeStatementSetting(writeStatementSetting(source, cue.line, 'count', '2'), cue.line, 'every', '55ms'));
  const plan = planRuntime(serializeRuntime(repeated, { scene: sampleScene(effect, 15) }), { event: { material: 'dirt' } });
  const strides = plan.events.filter(({ name }) => name === 'dirt_approach');
  assert.deepEqual(strides.map(({ time }) => time), [130, 185]);
  assert.notEqual(strides[0].x, strides[1].x);
});

test('the landing cue uses the actual contact tile for its mark and material sound', async () => {
  const source = await readFile(new URL('../examples/landing_profile.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const contactFor = (origin) => {
    const scene = sampleScene(effect, origin);
    const plan = planRuntime(serializeRuntime(effect, { scene }));
    const event = plan.events.find(({ name }) => name === 'surface_contact');
    const { stems } = mixTimelineChannels(plan, 8000, new Map(), { includeStems: true });
    assert.deepEqual([event.time, event.x, event.y], [980, scene.impact.x, scene.impact.y]);
    assert.ok(stems.get(event.name).left.slice(980 * 8).some(Boolean));
    return event;
  };
  const stone = contactFor(5);
  const dirt = contactFor(14);
  const water = contactFor(24);
  assert.deepEqual([stone.soundMaterial, dirt.soundMaterial, water.soundMaterial], ['stone', 'dirt', 'water']);
  assert.equal(new Set([stone.color, dirt.color, water.color]).size, 3);
  assert.ok(stone.gainScale > water.gainScale && water.lifetime < dirt.lifetime);
});

test('concave emission outlines exclude their notch and reject crossing edges', () => {
  const outline = triangulateOutline('0:0,40:0,40:10,10:10,10:40,0:40');
  const points = sampleOutline(outline, 200, { x: 0, y: 0 }, 0, seededRandom(130));
  assert.equal(points.length, 200);
  assert.ok(points.every(({ x, y }) => x >= 0 && y >= 0 && x <= 40 && y <= 40 && (x <= 10 || y <= 10)));
  assert.throws(() => triangulateOutline('0:0,10:10,10:0,0:10'), /intersect/);
});

test('sprite attachment positions survive editing, cropping, cel selection, and flip', () => {
  const original = normalizeSprite({ version: 1, name: 'probe', pages: [{ width: 24, height: 16 }], frames: [
    { page: 0, x: 0, y: 0, width: 12, height: 16, duration: 120, pivot: [6, 8], anchors: { tip: [9, 6] } },
    { page: 0, x: 12, y: 0, width: 12, height: 16, duration: 120, pivot: [6, 8], anchors: { tip: [10, 4] } },
  ] });
  const clip = resolveSpriteEdit(original, { frames: [{ source: 0 }, { source: 1, crop: [1, 2, 10, 12], flipX: true, anchors: { tip: [9, 5] } }] });
  assert.deepEqual(clip.frames[1].anchors.tip, [8, 3]);
  const effect = parseSpec(`gspec 1
effect sprite_joint {
  timeline length=500ms
  motion name=drone sprite=sprites/probe.sprite.json size=16px
  pose motion=drone at=0ms frame=1
  pose motion=drone at=100ms frame=2
  joint name=tip_peer motion=drone anchor=tip x=1px
  cue name=echo at=100ms visual=afterimage motion=drone lifetime=100ms
  cue name=spark at=100ms visual=flash flashShape=directional target=attached anchor=tip_peer facing=relative offsetX=5px
}`);
  const spriteClips = { 'sprites/probe.sprite.json': clip };
  const plan = planTimeline(effect, { origin: { x: 20, y: 20 }, direction: 0 }, {}, { spriteClips });
  const joint = plan.joints.get('tip_peer');
  const motion = plan.motionByName.get('drone');
  assert.deepEqual(motionPoint(motion, 0, joint), { x: 24, y: 18, scale: 1 });
  assert.deepEqual(motionPoint(motion, 100, joint), { x: 18, y: 17, scale: 1 });
  const spark = plan.events.find(({ name }) => name === 'spark');
  assert.deepEqual([spark.x, spark.y, spark.anchorX, spark.facingOffset], [23, 17, 18, 0]);
  const mirrored = { ...effect, motions: effect.motions.map((track) => ({ ...track, flip: true })) };
  const reverse = planTimeline(mirrored, { origin: { x: 20, y: 20 }, direction: 180 }, {}, { spriteClips });
  const left = reverse.events.find(({ name }) => name === 'spark');
  assert.deepEqual([left.x, left.y, left.anchorX, left.facingOffset], [17, 17, 22, 180]);
  assert.equal(plan.events.find(({ name }) => name === 'echo').motion, 'drone');
});

test('material variants can vary particle bounce and friction without passing through the floor', () => {
  const event = { size: 10, seed: 1, amount: 1, cone: 0, direction: 30, speedMin: 100, speedMax: 100, lifetime: 1200,
    gravity: 260, floor: 15, bounce: 70, friction: 25 };
  const travel = Array.from({ length: 60 }, (_, index) => particleStates(event, index / 60)[0]);
  assert.ok(travel.every((point) => point.y <= 15 + 1e-9));
  assert.ok(travel.slice(17, 30).some((point) => point.y < 14));
  assert.ok(particleStates({ ...event, friction: 100 }, 0.6)[0].x < particleStates(event, 0.6)[0].x);
});

test('floor contacts emit repeatable sparks from each bounce inside the frame particle budget', () => {
  const source = `effect floor_sparks {
    timeline length=1400ms particleLimit=3
    cue at=0ms visual=particles amount=1 cone=0deg direction=30deg speedMin=100px/s lifetime=1200ms
      gravity=260px/s2 floor=15px bounce=70% friction=0% impactSparks=6
  }`;
  const payload = JSON.parse(JSON.stringify(serializeRuntime(parseSpec(source))));
  const plan = planRuntime(payload);
  const [event] = plan.events;
  const sample = (ms, friction = 0) => particleStates({ ...event, friction }, ms / 1200);
  assert.deepEqual([100, 225, 400, 765].map((time) => sample(time).length), [1, 4, 1, 3]);
  assert.equal(sample(225, 100).length, 7);
  assert.deepEqual(sample(765), sample(765));
  assert.ok(sample(765).slice(1).every(({ y, alpha }) => y < 15 && alpha > 0 && alpha < 1));
  const frame = visibilityAt(plan, 225);
  assert.equal(frame.particles, 3);
  assert.equal(frame.omittedParticles, 1);
  assert.deepEqual(frame.visible[0].particlePoints, sample(225).slice(0, 3));
  assert.throws(() => parseSpec(source.replace('floor=15px ', '')), /impactSparks/);
});

test('splitting a cue preserves its seeded render and PCM continuity until a segment is muted', () => {
  const definition = `gspec 1
effect segment_line {
  timeline length=600ms voiceLimit=1
  cue name=charged at=120ms visual=ring audio=bell gain=20% lifetime=300ms
}`;
  const source = definition.replace('\n}', '\n  segment cue=charged at=0ms length=100ms\n  segment cue=charged at=100ms length=200ms\n}');
  const base = planTimeline(parseSpec(definition));
  const split = planRuntime(serializeRuntime(parseSpec(source)));
  assert.equal(visibleEvents(base, 242)[0].age, visibleEvents(split, 242)[0].age);
  assert.deepEqual(mixTimelineChannels(base, 10000).left, mixTimelineChannels(split, 10000).left);
  const cut = planTimeline(parseSpec(source.replace('length=200ms', 'length=200ms active=false')));
  assert.equal(visibleEvents(cut, 242).length, 0);
  assert.equal(visibleEvents(cut, 160).length, 1);
  assert.ok(mixTimelineChannels(cut, 10000).left.subarray(2200).every((value) => value === 0));
});

test('an audio clock can slow a sample while preserving its pitch', () => {
  const source = `gspec 1
effect pitch_audition {
  timeline length=700ms
  clock channel=audio at=0ms length=700ms rate=50%
  cue name=tone at=0ms audio=sample sample=tone.wav gain=70% attack=0ms release=0ms lifetime=300ms
}`;
  const rate = 8000;
  const wave = Float32Array.from({ length: 2400 }, (_, i) => Math.sin(i * 220 * 2 * Math.PI / rate));
  const assets = new Map([['tone.wav', { rate, samples: wave }]]);
  const follow = mixTimelineChannels(planTimeline(parseSpec(source)), rate, assets).left;
  const keep = mixTimelineChannels(planTimeline(parseSpec(source.replace('rate=50%', 'rate=50% pitchMode=keep'))), rate, assets).left;
  const crossings = (values) => values.subarray(1000, 4000).reduce((n, value, i, span) => n + Number(i > 0 && span[i - 1] <= 0 && value > 0), 0);
  assert.ok(crossings(follow) >= 40 && crossings(follow) <= 43);
  assert.ok(crossings(keep) >= 78 && crossings(keep) <= 87);
});
