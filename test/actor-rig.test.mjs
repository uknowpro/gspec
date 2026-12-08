import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { motionPoint, motionPoseAt, motionZonesAt, poseAt } from '../runtime/motion.mjs';
import { activeMotionTime } from '../runtime/motion-state.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite } from '../runtime/sprites.mjs';
import { sampleScene } from '../web/samples.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const effect = parseSpec(read('examples/field_operator.gspec'));
const paths = new Set([...(effect.motions ?? []), ...effect.equipment, ...effect.actorViews].map(({ sprite }) => sprite).filter(Boolean));
const spriteClips = Object.fromEntries([...paths].map((path) => [path, normalizeSprite(JSON.parse(read(path)).clip)]));
const payload = serializeRuntime(effect, { spriteClips });
const shooter = sampleScene(effect, 15, { scene_type: 'shooter' });

test('air recovery blends from an authored exit pose and lets attached parts finish hitstop independently', () => {
  const recovery = parseSpec(read('examples/air_recovery.gspec'));
  const scene = sampleScene(recovery, 15);
  const plan = planTimeline(recovery, scene);
  assert.deepEqual(plan.states.map(({ state }) => state), ['idle', 'move', 'air', 'hit', 'recovery']);
  const [lift, stagger, antenna] = ['lift', 'stagger', 'antenna'].map((name) => plan.motionByName.get(name));
  for (const at of [783, 798]) {
    const pose = motionPoseAt(stagger, at);
    const exit = poseAt(lift, 210);
    assert.deepEqual([pose.x, pose.y, pose.angle], [exit.x, exit.y, exit.angle]);
  }
  assert.equal(activeMotionTime(antenna, 883), activeMotionTime(antenna, 795));
  assert.ok(activeMotionTime(stagger, 883) > activeMotionTime(stagger, 795));
  assert.ok(activeMotionTime(antenna, 892) > activeMotionTime(antenna, 883));
  const loaded = planRuntime(JSON.parse(JSON.stringify(serializeRuntime(recovery, { scene }))));
  assert.deepEqual(loaded.states, plan.states);
  assert.deepEqual(loaded.events.map(({ name, time }) => [name, time]), [['air-hit', 783], ['landing', 1125]]);
});

test('state transitions retain equipment attachment and cancel queued effects and sound', () => {
  const source = planEngineEvent(payload, { scene: shooter, sampleAtMs: 810 });
  const differentTool = planEngineEvent(payload, { scene: shooter, event: { equipment: { tool: 'probe' } }, sampleAtMs: 810 });
  const part = (plan) => plan.actor.parts.find(({ name }) => name === 'tool_arm');
  const transform = ({ x, y, angle, scale }) => [x, y, angle, scale];
  assert.equal(source.actor.facing, 'w');
  assert.equal(part(source).equipment, 'coolant');
  assert.notEqual(part(source).sprite, part(differentTool).sprite);
  assert.deepEqual(transform(part(source)), transform(part(differentTool)));
  assert.ok(part(source).layer < 0);
  assert.ok(part(planEngineEvent(payload, { scene: shooter, sampleAtMs: 830 })).layer > 0);
  assert.equal(source.events.find(({ name }) => name === 'tool_impulse').durationMs, 75);
  assert.ok(!source.events.some(({ name }) => name === 'tool_echo'));
  assert.ok(source.states.some(({ state }) => state === 'dodge'));
  assert.deepEqual(source.actor.coverage.body.missing, ['se', 'sw', 'nw', 'ne']);
});

test('movement speed, direction, and state blends work with platformer and puzzle sample inputs', () => {
  const platform = sampleScene(effect, 15, { scene_type: 'platform' });
  const puzzle = sampleScene(effect, 15, { scene_type: 'puzzle' });
  const first = planRuntime(payload, { scene: platform, event: { motionSpeed: 45 } });
  const fast = planRuntime(payload, { scene: platform, event: { motionSpeed: 180 } });
  assert.equal(first.motions.find(({ name }) => name === 'travel_body').playbackRate, 0.5);
  assert.equal(fast.motions.find(({ name }) => name === 'travel_body').playbackRate, 2);
  assert.deepEqual(first.states.slice(0, 4).map(({ state }) => state), ['idle', 'travel', 'jump', 'ground']);
  const before = planEngineEvent(payload, { scene: platform, sampleAtMs: 1051.9 }).actor.parts.find(({ name }) => name === 'tool_arm');
  const after = planEngineEvent(payload, { scene: platform, sampleAtMs: 1052.1 }).actor.parts.find(({ name }) => name === 'tool_arm');
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 4);
  const prop = planEngineEvent(payload, { scene: puzzle, sampleAtMs: 804 });
  assert.equal(prop.actor.parts.find(({ name }) => name === 'tool_arm').equipment, 'signal');
  assert.ok(prop.events.some(({ name }) => name === 'tool_echo'));
});

test('equipment swaps keep a hit zone attached to the tool socket', () => {
  const fixture = read('examples/field_operator.gspec').replace('    joint "tool_tip" {', [
    '    zone "tool_zone" {',
    '      role = sensor', '      x = 12px', '      y = -2px', '      radius = 8px', '      lifetime = 1500ms',
    '    }', '    joint "tool_tip" {',
  ].join('\n'));
  const program = serializeRuntime(parseSpec(fixture), { spriteClips });
  for (const tool of ['coolant', 'probe']) {
    const plan = planRuntime(program, { scene: shooter, event: { equipment: { tool } } });
    const joint = plan.joints.get('tool_tip');
    const point = motionPoint(plan.motionByName.get(joint.motion), 810, joint);
    const zone = motionZonesAt(plan, 810).find(({ name }) => name === 'tool_zone');
    assert.deepEqual([zone.x, zone.y, zone.radius], [point.x, point.y, 8 * point.scale]);
  }
});
