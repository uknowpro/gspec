import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { attachmentAt } from '../runtime/anchor-track.mjs';
import { breathBands } from '../runtime/beam-path.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { opticsAt } from '../runtime/optics.mjs';
import { particleStates } from '../runtime/particles.mjs';
import { namedPreset, planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const example = async (name) => parseSpec(await readFile(new URL('../examples/' + name + '.gspec', import.meta.url), 'utf8'));
const ground = await example('elemental_proving_ground');
const scene = sampleScene(ground, 14);
const plan = planTimeline(ground, scene);
const find = (name, current = plan) => current.events.find((event) => event.name === name);

test('a two-layer flame changes width, fades its center first, and splits around a wall', () => {
  const jet = find('layered_breath');
  const bands = breathBands(jet, 0.45);
  assert.ok(bands.coreWidth(0.24) > bands.coreWidth(0.79));
  assert.ok(bands.rimWidth(0.79) > bands.rimWidth(0.24));
  assert.equal(bands.backOpacity, 0.31);
  assert.ok(bands.coreOpacity > 0);
  assert.equal(breathBands(jet, 0.74).coreOpacity, 0);
  const clipped = opticsAt(plan, 520).find(({ name }) => name === 'layered_breath');
  const open = opticsAt(planTimeline(ground, { ...scene, beamObstacles: [] }), 520)[0];
  assert.equal(clipped.contact.material, 'stone');
  assert.ok(open.length > 2 * clipped.length);
  const [up, down] = clipped.branches;
  assert.ok(up[1].y < 82 && down[1].y > 113);
  assert.ok(up[2].x > 151 && down[2].x > 151);
  assert.equal(open.branches, undefined);
});

test('smoke lags the ember spray and wind slices transition from dust to drifting leaves', () => {
  const smoke = find('lagging_smoke'), embers = find('fast_embers');
  assert.ok(smoke.time > embers.time && smoke.lifetime > embers.lifetime);
  assert.equal(smoke.windX, embers.windX);
  assert.ok(smoke.drag > embers.drag && smoke.speedMax < embers.speedMin);
  const razor = find('air_razor'), dust = find('quick_dust'), leaves = find('late_leaves');
  assert.ok(razor.time < dust.time && dust.time < leaves.time && dust.lifetime < leaves.lifetime / 3);
  assert.equal(razor.visual, 'arc');
  const small = { ...leaves, vortexRadius: 45, vortexHeight: 90 };
  const wide = { ...small, vortexRadius: 90 };
  assert.equal(particleStates(wide, 0.45).length, particleStates(small, 0.45).length * 2);
  const unscaled = particleStates(wide, 0.45);
  const higher = particleStates({ ...wide, vortexProfile: [[0, 0], [1, 0]] }, 0.45);
  assert.notDeepEqual(higher.map(({ x }) => x), unscaled.map(({ x }) => x));
  assert.equal(unscaled.length, higher.length);
});

test('fireballs change the charge, impact, and residual flames independently', async () => {
  const effect = await example('guided_fireball');
  const make = (inputs) => planTimeline(effect, { origin: { x: 55, y: 110 }, target: { x: 234, y: 125 } }, { field: 4, ...inputs });
  const base = make({}), tuned = make({ charge_duration: 123, charge_level: 42, burst_duration: 657, impact_alpha: 84,
    fire_duration: 1470, fire_level: 59 });
  for (const [name, age, opacity] of [['charge', 123, 0.42], ['burst', 657, 0.84], ['ember_field', 1470, 0.59]]) {
    assert.notEqual(find(name, base).lifetime, age);
    assert.deepEqual([find(name, tuned).lifetime, find(name, tuned).opacity], [age, opacity]);
  }
  const swift = namedPreset(effect, 'swift'), sustained = namedPreset(effect, 'ember_field');
  assert.ok(swift.inputs.fire_duration < sustained.inputs.fire_duration);
});

test('a fire arrow rotates its flame with the shaft and drops smoke at its prior positions', async () => {
  const effect = await example('guided_fire_arrow');
  const current = planTimeline(effect, { origin: { x: 55, y: 110 }, target: { x: 234, y: 125 } }, { route: 'arc', arrow_speed: 340 });
  const flame = find('shaft_fire', current);
  const smoke = current.events.filter(({ name }) => name === 'flight_smoke');
  assert.ok(flame.follows && smoke.length > 4 && smoke.every(({ follows }) => !follows));
  assert.ok(smoke.at(-1).x > smoke[0].x);
  assert.ok(find('shaft_fire', current).facing === 'socket');
  const a = opticsAt(current, 410).find(({ name }) => name === 'shaft_fire');
  const b = opticsAt(current, 575).find(({ name }) => name === 'shaft_fire');
  assert.ok(a && b && a.angle !== b.angle && a.points[0].x !== b.points[0].x);
  const isolated = planTimeline(effect, { origin: { x: 55, y: 110 }, target: { x: 234, y: 125 } }, { shaft_flame: 0, flight_smoke: 88 });
  assert.equal(find('shaft_fire', isolated).opacity, 0);
  assert.equal(find('flight_smoke', isolated).opacity, 0.88);
});

test('lightning has three rhythms and the host can replace chain order and conductive branches', () => {
  const leader = find('downward_leader'), main = find('main_strike'), arcs = find('branching_arcs');
  assert.ok(leader.time < main.time && main.time < arcs.time && main.trailLength > leader.trailLength);
  assert.ok(arcs.lifetime > main.lifetime);
  const host = planRuntime(serializeRuntime(ground, { scene }), { event: {
    chain: { rule: 'sequence', branches: 2, range: 96, order: ['far', 'left', 'near'] },
  } });
  const first = host.events.filter(({ name }) => name === 'branching_arcs').slice(0, 2);
  assert.deepEqual(first.map(({ entity }) => entity), ['far', 'left']);
  assert.ok(first.every(({ time, fromX, fromY }) => time === first[0].time && fromX === scene.impact.x && fromY === scene.impact.y));
  const floor = plan.events.filter(({ name }) => name === 'floor_current');
  assert.ok(floor.some(({ entity }) => entity === 'west') && floor.some(({ entity }) => entity === 'far-drain'));
  assert.ok(!floor.some(({ entity }) => ['insulator', 'unpowered'].includes(entity)));
  assert.ok(find('floor_current').opacity > floor.find(({ entity }) => entity === 'far-east').opacity);
  assert.throws(() => sceneFromGameEvent({ chain: { order: ['near', 'near'] } }), /chain routing/);
});

test('poison leaves a short actor-bound trace and named reactions run at host contact points', () => {
  const fog = find('low_poison'), bubbles = find('buoyant_bubbles'), exit = find('poison_after_exit');
  assert.equal(fog.weatherKind, 'fog');
  assert.ok(bubbles.gravity < 0 && bubbles.shape === 'ring' && exit.follows);
  assert.ok(exit.domainCrossing.kind === 'exit' && exit.lifetime < fog.lifetime);
  assert.ok(attachmentAt(plan, 'runner', undefined, exit.time + 280).x > exit.x);
  assert.equal(find('flash_steam').elementContact.reaction, 'evaporation');
  assert.equal(find('surface_discharge').elementContact.reaction, 'electrified_water');
  const replace = planRuntime(serializeRuntime(ground, { scene }), { event: {
    elementContacts: [{ at: 2270, reaction: 'evaporation', point: { x: 82, y: 123 } }],
  } });
  assert.deepEqual([find('flash_steam', replace).x, find('flash_steam', replace).time], [82, 2270]);
  assert.equal(find('surface_discharge', replace), undefined);
});
