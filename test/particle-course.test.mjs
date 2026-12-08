import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { spacedEmissions } from '../runtime/particle-scheduling.mjs';
import { particleForceAt, particleSurfacePose, traceWorldParticle } from '../runtime/particle-world.mjs';
import { particleSignals, particleStates, particleTrace } from '../runtime/particles.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { weatherFrame } from '../runtime/weather.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/particle_contact_course.gspec', import.meta.url), 'utf8'));
const scene = sampleScene(effect, 12);
const plan = planTimeline(effect, scene);
const find = (name) => plan.events.find((event) => event.name === name);
const collisions = (event) => particleSignals(event, true).filter(({ kind }) => kind === 'collision');

test('continuous sweeps catch thin angled surfaces and apply material friction and restitution', () => {
  const travel = (surfaces, elapsed, initial) => {
    const hits = [];
    const point = traceWorldParticle({ x: 10, y: 50, time: 0, particleEnvironment: { surfaces } }, 0, elapsed, 260,
      { angle: 0, radius: 0.4, gravity: 0, ...initial }, { contact: (hit) => hits.push(hit) });
    return { point, hits };
  };
  const wall = { name: 'edge', x: 37, y: 53, angle: 86, length: 37, depth: 0.25, bounce: 0.75, friction: 0.2, material: 'metal' };
  const sweep = travel([wall], 30, { vx: 1970, vy: 0 });
  assert.ok(sweep.hits[0].at > 11 && sweep.hits[0].at < 14.5);
  assert.ok(sweep.hits[0].normal.x < -0.97);
  assert.ok(sweep.point.x < 26);
  const slick = travel([{ ...wall, friction: 0 }], 46, { vx: 1500, vy: 170 });
  const rough = travel([{ ...wall, friction: 1, bounce: 0.28 }], 46, { vx: 1500, vy: 170 });
  assert.ok(slick.point.y > rough.point.y && slick.point.x < rough.point.x);
  const recollisions = collisions(find('tile_edge_debris'));
  assert.ok(recollisions.some(({ hit }) => hit === 2));
  assert.ok(collisions(find('rotating_wall_hit')).some(({ material }) => material === 'metal'));
});

test('moving platforms and walls furnish contact velocity and can carry stuck particles', () => {
  const motion = find('moving_platform_hit');
  const track = particleTrace(motion, 0);
  const contact = track.find(({ kind }) => kind === 'collision');
  assert.ok(contact && contact.velocity.x > 35 && contact.surface === 'moving-platform');
  const after = track.find(({ kind, at }) => kind === 'force' && at > contact.at + 120);
  const surface = scene.particleSurfaces.find(({ name }) => name === contact.surface);
  const displacement = particleSurfacePose(surface, motion.time + after.at).x - particleSurfacePose(surface, motion.time + contact.at).x;
  assert.ok(Math.abs(after.x - contact.x - displacement) < 0.01);
  const wall = collisions(find('rotating_wall_hit')).filter(({ surface }) => surface === 'rotating-wall');
  assert.ok(wall.some(({ velocity, normal }) => Math.hypot(velocity.x, velocity.y) > 11 && Math.abs(normal.y) > 0.1));
  const pool = particleTrace(find('pool_contact'), 0);
  assert.equal(pool.at(-1).cause, 'contact');
  const hit = pool.find(({ kind }) => kind === 'collision');
  assert.equal(hit.material, 'water');
  const sparks = particleStates(find('pool_contact'), (hit.at + 18) / find('pool_contact').lifetime);
  assert.ok(sparks.some(({ kind, color, angle }) => kind === 'contact' && color === '#A6D6FF' && Math.sin(angle) < 0));
});

test('wind edges fade and attraction and repulsion add where their regions overlap', () => {
  const wind = { kind: 'wind', x: 0, y: 0, width: 90, height: 65, fade: 10, force: { x: 200, y: -30 } };
  assert.deepEqual(particleForceAt([wind], { x: 0, y: 25 }), { x: 0, y: 0 });
  assert.deepEqual(particleForceAt([wind], { x: 5, y: 25 }), { x: 100, y: -15 });
  assert.equal(particleForceAt([wind], { x: 0.1, y: 25 }).x < 0.1, true);
  const attract = { kind: 'radial', x: 21, y: 40, radius: 90, strength: -400 };
  const repel = { kind: 'radial', x: 71, y: 60, radius: 90, strength: 450 };
  const point = { x: 49, y: 50 };
  assert.ok(particleForceAt([attract, repel], point).x < particleForceAt([repel], point).x);
  assert.ok(particleForceAt([attract, repel], point).y < 0);
});

test('moving emitters sample distance along the path independently of frame rate and broaden at bends', () => {
  const location = (time) => time <= 90 ? { x: time, y: 0 } : { x: 90, y: time - 90 };
  const cue = { every: 240, emitterSpacing: 8, spread: 0 };
  const dry = spacedEmissions(0, 180, 42, cue, location, () => 1);
  assert.ok(dry.length > 20);
  assert.ok(dry.every((point, i) => i === 0 || Math.hypot(point.x - dry[i - 1].x, point.y - dry[i - 1].y) <= 8.00001));
  const narrow = spacedEmissions(0, 180, 42, { ...cue, spread: 12, emitterWidthCurve: [[0, 0], [1, 1]] }, location, () => 1);
  const wide = spacedEmissions(0, 180, 42, { ...cue, spread: 12, emitterCurvature: 210, emitterWidthCurve: [[0, 0], [1, 1]] }, location, () => 1);
  assert.ok(wide.find(({ at }) => at > 90).x < narrow.find(({ at }) => at > 90).x);
  const wake = plan.events.filter(({ name }) => name === 'moving_wake');
  assert.ok(wake.length > 40 && wake.every(({ follows }) => !follows));
  assert.ok(wake[1].time - wake[0].time < 52);
});

test('loop seams keep seeded particle age and position stable and budgeted spawns preserve each response', () => {
  const loop = parseSpec([
    'effect seam {', '  timeline length=1000ms loop=true seed=83',
    '  cue name=carry at=900ms visual=particles lifetime=420ms particleWorld=true amount=3 gravity=310px/s2', '}',
  ].join('\n'));
  const repeated = planTimeline(loop, {});
  const at = (time) => visibilityAt(repeated, time % 1000, undefined, time, undefined, { countParticles: true }).visible[0];
  assert.deepEqual(at(995).particlePoints, at(1995).particlePoints);
  assert.deepEqual(at(5).particlePoints, at(1005).particlePoints);
  assert.ok(Math.abs(at(5).particlePoints[0].x - at(995).particlePoints[0].x) < 12);
  const secondary = plan.events.filter(({ secondary }) => secondary);
  assert.equal(secondary.length, 24);
  assert.deepEqual(new Set(secondary.map(({ secondary: event }) => event.group)), new Set(['immediate', 'rebound', 'delayed']));
  assert.ok(secondary.some(({ name }) => name === 'pool_ripple'));
});

test('under a tight budget contact and warning effects win and spent simulation ends', () => {
  const loaded = visibilityAt({ ...plan, particleLimit: 28 }, 501, plan.camera, 501, undefined, { countParticles: true, profile: 'economy' });
  assert.ok(loaded.visible.some(({ event }) => event.name === 'impact_guide'));
  assert.ok(loaded.visible.find(({ event }) => event.name === 'tile_edge_debris').particlePoints.length > 10);
  assert.equal(loaded.visible.find(({ event }) => event.name === 'fine_ash').event.amount, 0);
  assert.ok(loaded.omittedParticles > 100);
  const drained = visibilityAt(plan, 4380, { x: 230, y: 83 }, 4380, undefined, { countParticles: true, profile: 'economy' });
  assert.equal(drained.particles, 0);
  assert.equal(drained.visible.length, 0);
});

test('rain, ash and dust stay inside their density bands on a long-running scene', () => {
  for (const kind of ['bounded_rain', 'bounded_ash', 'bounded_dust']) {
    const cue = find(kind);
    for (let i = 0; i <= 30; i++) {
      const frame = weatherFrame(cue, { ...plan, loop: true }, i / 30, 51170 + i * 18220);
      assert.ok(frame.points.length >= Math.round(cue.weatherCount * cue.weatherDensityMin / 100));
      assert.ok(frame.points.length <= Math.round(cue.weatherCount * cue.weatherDensityMax / 100));
    }
  }
  assert.throws(() => sceneFromGameEvent({ particleSurfaces: [{ name: 'bad', x: 2, y: 3, length: 0 }] }), /particle surface/);
});
