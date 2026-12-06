import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { particleStates } from '../runtime/particles.mjs';
import { sampleMask } from '../runtime/mask.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { parsePack } from '../runtime/pack.mjs';
import { planPackSequence, sequenceVisibility } from '../runtime/pack-runtime.mjs';
import { ribbonPoints } from '../runtime/visuals.mjs';

test('particle drag, material responses, lifecycle curves, and sequence budgets are independent', async () => {
  const source = await readFile(new URL('../examples/particle_pressure.gspec', import.meta.url), 'utf8');
  const pack = parsePack(source);
  const effect = pack.assets.get('embers').effect;
  const origin = { x: 150, y: 110 };
  const stone = planTimeline(effect, { origin, material: 'stone' });
  const water = planTimeline(effect, { origin, material: 'water' });
  const event = stone.events[0];
  assert.equal(water.events[0].surfaceMode, 'vanish');
  assert.ok(stone.events.some(({ facingOffset }) => facingOffset !== 0));
  assert.deepEqual(event, { ...planRuntime(serializeRuntime(effect, { scene: { origin, material: 'stone' } })).events[0], line: event.line });
  const points = particleStates(event, 0.23);
  const unchanged = particleStates({ ...event, drag: 0, windX: 0, speedBias: 0 }, 0.23);
  assert.ok(points[0].x !== unchanged[0].x && points[0].y !== unchanged[0].y);
  assert.ok(points[0].alpha > 0 && points[0].alpha < 1 && points[0].color.startsWith('rgb('));
  assert.notEqual(points[0].angle, particleStates({ ...event, particleSpinCurve: undefined }, 0.23)[0].angle);
  assert.ok(particleStates(water.events[0], 0.80).length < particleStates(event, 0.80).length);
  const local = visibilityAt(stone, 90, origin, 90, undefined, { viewport: { width: 360, height: 200 } });
  const wide = visibilityAt(stone, 90, origin, 90, undefined, { viewport: { width: 2000, height: 1200 } });
  assert.ok(wide.particles < local.particles);
  const sequence = planPackSequence(pack, 'load_test', { scene: { origin, material: 'stone' } });
  const frame = sequenceVisibility(sequence, 370);
  assert.equal(sequence.instances.length, 24);
  assert.equal(frame.particles, 420);
  assert.ok(frame.omittedParticles > 0);
  const only = sequenceVisibility({ ...sequence, visualLimit: 2, particleLimit: 32 }, 370);
  assert.ok(only.groups.flatMap(({ visibility }) => visibility.visible).every(({ event }) => event.priority === 10));
  assert.equal(only.particles, 32);
});

test('a sprite alpha mask confines the seeded burst and survives runtime export', () => {
  const source = `gspec 1
effect glyph {
  timeline length=800ms seed=9
  cue at=110ms target=mask sprite=sprites/glyph.sprite.json areaWidth=40px areaHeight=24px
    count=5 emission=pulse burstSize=2 every=30ms visual=ring
}`;
  const effect = parseSpec(source);
  const scene = { origin: { x: 100, y: 100 } };
  const spriteMasks = { 'sprites/glyph.sprite.json': { width: 2, height: 2, alpha: [0, 255, 0, 0] } };
  const plan = planTimeline(effect, scene, {}, { spriteMasks });
  assert.deepEqual(plan.events.map(({ time }) => time), [110, 110, 140, 140, 170]);
  assert.ok(plan.events.every(({ x, y }) => x >= 100 && x <= 120 && y >= 88 && y <= 100));
  assert.deepEqual(planRuntime(JSON.parse(JSON.stringify(serializeRuntime(effect, { scene, spriteMasks })))).events,
    plan.events.map(({ line, ...event }) => event));
});

test('density, life controls, and wind curl can be tuned separately and replay deterministically', () => {
  const source = (mode) => `gspec 1
effect area_test {
  timeline length=800ms seed=9
  cue at=20ms target=area spread=80px density=${mode} count=80 visual=particles
    color=#001020 endColor=#A0B0C0 endOpacity=20% endScale=60% amount=2
    swirl=18px swirlRate=3Hz emission=single lifetime=600ms
}`;
  const center = { x: 100, y: 100 };
  const average = (mode) => planTimeline(parseSpec(source(mode)), { origin: center }).events
    .reduce((sum, { x, y }) => sum + Math.hypot(x - center.x, y - center.y), 0) / 80;
  assert.ok(average('center') < average('even'));
  assert.ok(average('edge') > average('even'));
  const [event] = planTimeline(parseSpec(source('even'))).events;
  const particles = particleStates(event, 0.5);
  assert.deepEqual(particleStates(event, 0.5), particles);
  assert.notDeepEqual(particleStates({ ...event, swirl: 0 }, 0.5), particles);
  assert.equal(particles[0].scale, 0.8);
  assert.equal(particles[0].alpha, 0.6);
  assert.equal(particles[0].color, 'rgb(80 96 112)');
});

test('a ribbon samples the moving attachment before and after a fast frame boundary', async () => {
  const source = await readFile(new URL('../examples/guided_fire_arrow.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const plan = planTimeline(effect, { origin: { x: 20, y: 100 }, target: { x: 220, y: 100 } });
  const trail = plan.events.find(({ visual }) => visual === 'ribbon');
  const first = ribbonPoints(plan, trail, 474);
  const next = ribbonPoints(plan, trail, 490);
  assert.equal(first.length, 22);
  assert.ok(next.at(-1).x > first.at(-1).x);
  assert.ok(next.every((point, i) => !i || (point.x - next[i - 1].x > 0 && point.x - next[i - 1].x < 6)));
  assert.deepEqual(ribbonPoints(plan, trail, plan.flight.end + 500), []);
});

test('emitter curves, traveling vortices, contacts, and expiration replay independently', async () => {
  const source = await readFile(new URL('../examples/particle_foundry.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const plan = planTimeline(effect);
  const event = plan.events.find(({ name }) => name === 'hot_metal');
  const early = particleStates(event, 0.04);
  assert.ok(early.length > 0 && early.length < 14);
  assert.ok(particleStates(event, 0.35).some(({ kind }) => kind === 'contact'));
  assert.ok(particleStates(event, 0.57).some(({ kind }) => kind === 'expire'));
  assert.notDeepEqual(particleStates(event, 0.35), particleStates({ ...event, vortexVX: -100 }, 0.35));
  assert.notDeepEqual(particleStates(event, 0.35), particleStates({ ...event, surfaceMode: 'stick' }, 0.35));
  assert.deepEqual(particleStates(event, 0.35), particleStates(event, 0.35));
  assert.ok(plan.events.some(({ flashFallback }) => flashFallback === 'outline'));
});

test('colored mask subtraction and contour weights exclude masked or interior pixels', () => {
  const mask = { width: 3, height: 3, alpha: Array(9).fill(255), green: Array(9).fill(120) };
  const other = { width: 3, height: 3, alpha: [255, 255, 255, 255, 0, 255, 255, 255, 255], green: Array(9).fill(255) };
  const draw = (options, random = () => 0.5) => sampleMask(mask, 1, { x: 0, y: 0 }, 3, 3, 0, random, options);
  assert.deepEqual(draw({ channel: 'green', other, operation: 'subtract' }), [{ x: 0, y: 0 }]);
  assert.deepEqual(draw({ channel: 'blue' }), []);
  assert.notDeepEqual(draw({ channel: 'green', mode: 'edge' }), draw({ channel: 'green' }));
  assert.deepEqual(draw({ channel: 'green', threshold: 90 }), []);
});
