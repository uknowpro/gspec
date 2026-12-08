import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { areaContains } from '../runtime/area-shapes.mjs';
import { boundarySegments, domainBounds, domainCenter, domainShapesAt } from '../runtime/domains.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { namedPreset, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/violet_enclosure.gspec', import.meta.url), 'utf8'));
const compile = (preset) => {
  const values = namedPreset(effect, preset).inputs;
  const host = sampleScene(effect, 14, values);
  return { plan: planTimeline(effect, host, values), host };
};
const scoped = compile('bounded_domain');
const resolve = (plan, name, time, viewport) => domainShapesAt(plan.domainTimeline.domains[name], time, plan.domainScene, viewport);
const domainEvent = (plan, name) => plan.events.find((event) => event.name === name);

test('screen, world, and actor scope preserve their respective coordinate bases at different aspect ratios and camera offsets', () => {
  const screen = compile('screen_domain').plan;
  const arena = compile('arena_domain').plan;
  assert.deepEqual([screen, arena, scoped.plan].map((plan) => plan.domainTimeline.domains.main.space), ['screen', 'world', 'actor']);
  const viewport = { x: 37, y: 12, width: 190, height: 88 };
  const stage = domainBounds(resolve(screen, 'main', 670));
  const framed = domainBounds(resolve(screen, 'main', 670, viewport));
  assert.ok(Math.abs(stage.width / 360 - framed.width / viewport.width) < 1e-9);
  assert.ok(Math.abs(stage.height / 200 - framed.height / viewport.height) < 1e-9);
  assert.deepEqual(resolve(arena, 'main', 670), resolve(arena, 'main', 670, viewport));
  const tracked = domainCenter(domainBounds(resolve(scoped.plan, 'main', 950)));
  const moved = domainCenter(domainBounds(resolve(scoped.plan, 'main', 1030)));
  assert.notDeepEqual(tracked, moved);
});

test('world particles remain in the world and following particles keep their own birth-relative pivot', () => {
  const { plan } = scoped;
  const fixed = domainEvent(plan, 'world_motes');
  const following = plan.events.filter(({ name }) => name === 'carried_motes');
  assert.equal(fixed.domainOrigin, undefined);
  assert.ok(following.length > 1 && following.every(({ domainOrigin }) => domainOrigin));
  for (const { time, domainOrigin } of following) {
    assert.deepEqual(domainOrigin, domainCenter(domainBounds(resolve(plan, 'main', time))));
  }
});

test('reveals follow the polygon order, and fractures travel outward from the selected boundary', () => {
  const [shape] = resolve(scoped.plan, 'main', 550);
  const forward = boundarySegments(shape, 0.15);
  const backward = boundarySegments(shape, 0.15, { reverse: true });
  assert.deepEqual(forward[0][0], backward[0][0]);
  assert.notDeepEqual(forward[0][1], backward[0][1]);
  const earlier = domainBounds(resolve(scoped.plan, 'main', 110));
  const grown = domainBounds([shape]);
  assert.ok(grown.width > earlier.width);
  assert.ok(areaContains(shape, domainCenter(grown)));
  const fragments = boundarySegments(shape, 0.6, { fracture: 1, direction: -55 });
  assert.ok(fragments.length > 0 && fragments.length < shape.points.length);
  assert.notDeepEqual(fragments, boundarySegments(shape, 0.6, { fracture: 1, direction: 65 }));
});

test('room links start only reachable masks, and a safe forecast and overlap priorities remain independent', () => {
  const { plan } = scoped;
  assert.equal(domainEvent(plan, 'west_room').time, 550);
  assert.equal(domainEvent(plan, 'east_room').time, 850);
  assert.equal(domainEvent(plan, 'isolated_room'), undefined);
  assert.equal(resolve(plan, 'isolated', 1200).length, 0);
  assert.notDeepEqual(resolve(plan, 'safe', 320), resolve(plan, 'safe-preview', 320));
  assert.deepEqual(resolve(plan, 'safe', 820), resolve(plan, 'safe-preview', 820));
  assert.ok(plan.domainTimeline.domains['overlap-zone'].priority > plan.domainTimeline.domains.main.priority);
  assert.equal(plan.domainTimeline.domains['overlap-zone'].blend, 'replace');
  assert.equal(compile('additive_domain').plan.domainTimeline.domains['overlap-zone'].blend, 'add');
});

test('listener and projectile crossings schedule a matching position and only their own reactions', () => {
  const { plan, host } = scoped;
  assert.deepEqual(plan.domainTimeline.crossings.map(({ subject, kind }) => [subject, kind]),
    [['projectile', 'enter'], ['projectile', 'exit'], ['listener', 'enter'], ['listener', 'exit']]);
  for (const crossing of plan.domainTimeline.crossings) {
    const cues = plan.events.filter(({ domainCrossing }) => domainCrossing === crossing);
    assert.equal(cues.length, 1);
    const [cue] = cues;
    assert.equal(cue.time, crossing.at);
    if (crossing.subject === 'projectile') assert.deepEqual([cue.x, cue.y], [crossing.x, crossing.y]);
    else assert.ok(cue.audio !== 'none' && cue.opacityCurve.length > 2 && cue.gainCurve.length > 2);
  }
  const schedule = planEngineEvent(serializeRuntime(effect), { event: host });
  assert.equal(schedule.domainCrossings.length, 4);
});

test('offscreen culling preserves the domain clock and a split-and-merge retains interpolated geometry', () => {
  const { plan } = scoped;
  const sample = 1120;
  const inside = visibilityAt(plan, sample, plan.camera, sample, undefined, {
    profile: 'economy', viewport: { x: 0, y: 0, width: 360, height: 200 }, countParticles: true,
  });
  const outside = visibilityAt(plan, sample, plan.camera, sample, undefined, {
    profile: 'economy', viewport: { x: 800, y: 900, width: 360, height: 200 }, countParticles: true,
  });
  assert.ok(inside.particles > outside.particles);
  assert.ok(outside.culled > 0);
  const growing = resolve(plan, 'main', 1200).find(({ id }) => id === 'outer-cell');
  const largest = resolve(plan, 'main', 1340).find(({ id }) => id === 'outer-cell');
  const receding = resolve(plan, 'main', 1530).find(({ id }) => id === 'outer-cell');
  assert.ok(growing.radius < largest.radius && receding.radius < largest.radius);
  assert.deepEqual(resolve(plan, 'main', 1720).map(({ id }) => id), ['edge']);
});

test('the host cannot silently reinterpret a polygon ID as a circle', () => {
  assert.throws(() => sceneFromGameEvent({ domains: { main: { frames: [
    { at: 0, shapes: [{ id: 'A', x: 10, y: 10, width: 12, height: 12 }] },
    { at: 120, shapes: [{ id: 'A', type: 'circle', x: 12, y: 12, radius: 7 }] },
  ] } } }), /shape type/);
});
