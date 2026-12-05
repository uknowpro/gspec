import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { sampleScene } from '../web/samples.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';

test('runtime JSON replays the baked selection and accepts fresh scene bindings', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/projectile_lab.gspec', import.meta.url), 'utf8'));
  const scene = { ...sampleScene(effect, 15), material: 'metal' };
  const inputs = { strength: 20 };
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect, { variant: 'steel', scene, inputs })));
  const replay = planRuntime(payload);
  const original = planTimeline(effect, scene, inputs, { variant: 'steel' });
  assert.deepEqual(replay.events, original.events.map(({ line, ...event }) => ({
    ...event,
    curves: event.curves && Object.fromEntries(Object.entries(event.curves).map(([name, keys]) => [
      name, keys.map(({ line, ...key }) => key),
    ])),
  })));
  assert.deepEqual(mixTimelineChannels(replay, 8000), mixTimelineChannels(original, 8000));
  const override = planRuntime(payload, {
    variant: 'base', scene: { event: 'hit', material: 'metal', strength: 51, impact: { x: 24, y: 60 } },
  });
  const fragments = override.events.find(({ name }) => name === 'fragments');
  assert.deepEqual([fragments.x, fragments.y, fragments.amount, fragments.color], [24, 60, 51, '#F5AF69']);
  assert.ok(override.events.every(({ when }) => when === 'hit'));
  assert.throws(() => planRuntime(payload, { variant: 'missing' }), /Unknown GSpec variant/);
});

test('version 1 runtime payloads still compile', () => {
  const payload = {
    version: 1, name: 'old', timeline: { length: 500, seed: 1, loop: false }, inputs: {},
    cues: [{ name: 'wave', at: 10, every: 0, count: 1, lifetime: 150, visual: 'ring',
      audio: 'none', size: 12, opacity: 100, color: '#ABCDEF', gain: 80 }],
  };
  const [event] = planRuntime(payload).events;
  assert.deepEqual([event.time, event.x, event.y, event.visual], [10, 180, 122, 'ring']);
});

test('equipment presets carry their variant and inputs through portable runtime JSON', () => {
  const text = readFileSync(new URL('../examples/projectile_lab.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(text);
  const scene = { event: 'hit', material: 'metal', impact: { x: 37, y: 81 } };
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect, { preset: 'reinforced', scene })));
  const fragments = (options) => {
    const { amount, color, x, y } = planRuntime(payload, options).events.find(({ name }) => name === 'fragments');
    return [amount, color, x, y];
  };
  assert.equal(payload.selection.preset, 'reinforced');
  assert.deepEqual(fragments(), [64, '#78D3F3', 37, 81]);
  assert.deepEqual(fragments({ preset: 'training', event: { strength: 50 } }), [18, '#F5AF69', 37, 81]);
  assert.deepEqual(fragments({ preset: 'training', inputs: { strength: 27 }, variant: 'ember' }), [27, '#F77A43', 37, 81]);
  assert.throws(() => planRuntime(payload, { preset: 'unknown' }), /Unknown GSpec preset/);
  assert.throws(() => parseSpec(text.replace('variant=steel inputs=', 'variant=missing inputs=')), /프리셋의 변형/);
  assert.throws(() => parseSpec(text.replace('inputs=strength:64', 'inputs=other:64')), /프리셋의 입력/);
  assert.throws(() => parseSpec(text.replace('inputs=strength:64', 'inputs=strength:81,strength:20')), /한 번만 입력/);
  assert.throws(() => parseSpec(text.replace('inputs=strength:64', 'inputs=strength:90')), /6–84 범위/);
});

test('game event input binds source identity, a named anchor, and a relative direction', () => {
  const effect = parseSpec(`effect attach {
    timeline length=600ms
    cue name=muzzle at=10ms when=fire visual=flash target=attached anchor=tip facing=relative
  }`);
  const event = { event: 'fire', sourceId: 'robot.7', direction: -90, anchors: { tip: { x: 17, y: 24 } } };
  const [mapped] = planRuntime(serializeRuntime(effect), { event }).events;
  assert.deepEqual([mapped.x, mapped.y, mapped.entity, mapped.facingOffset, mapped.sourceId], [17, 24, 'tip', 270, 'robot.7']);
  assert.notEqual(mapped.seed, planRuntime(serializeRuntime(effect), { event: { ...event, sourceId: 'robot.9' } }).events[0].seed);
});

test('physical contact chooses cues by speed and stress and rotates around the normal', () => {
  const effect = parseSpec(`effect contact {
    input name=friction default=0.2 min=0 max=1
    timeline length=500ms
    cue name=slam at=10ms audio=impact contact=impact minImpact=300px/s
    cue name=drag at=10ms contact=slide visual=particles facing=surface offsetX=9px minStress=75% opacity=$friction
  }`);
  const payload = serializeRuntime(effect);
  const event = { contact: 'slide', impactSpeed: 80, stressRatio: 0.9, friction: 0.5, surfaceNormal: { x: 0, y: -2 }, origin: { x: 20, y: 20 } };
  const [drag] = planRuntime(payload, { event }).events;
  assert.deepEqual([drag.name, drag.x, drag.y, drag.facingOffset, drag.opacity], ['drag', 20, 11, -90, 0.005]);
  assert.equal(planRuntime(payload, { event: { ...event, stressRatio: 0.6 } }).events.length, 0);
});
