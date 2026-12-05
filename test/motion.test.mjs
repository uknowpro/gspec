import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { motionPoint, motionZonesAt, poseAt } from '../runtime/motion.mjs';
import { planRuntime, runtimeMarkers, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite, spriteFrameAt } from '../runtime/sprites.mjs';
import { impactAt, planTimeline } from '../runtime/timeline.mjs';
import { writeStatementSetting } from '../web/editor-tools.mjs';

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
    const { stems } = mixTimelineChannels(exported, 44100, new Map(), { includeStems: true });
    const stem = stems.get('contact_tone').left;
    const sample = Math.round(time * 44.1);
    assert.ok(stem.subarray(0, sample).every((value) => value === 0));
    assert.ok(stem.subarray(sample, sample + 25).some((value) => value !== 0));
  }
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
