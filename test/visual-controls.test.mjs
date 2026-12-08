import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { particleReport, particleSignals, particleStates } from '../runtime/particles.mjs';
import { sampleMask } from '../runtime/mask.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { parsePack } from '../runtime/pack.mjs';
import { planPackSequence, sequenceVisibility } from '../runtime/pack-runtime.mjs';
import { drawCueEffects, ribbonPoints } from '../runtime/visuals.mjs';
import { ribbonMesh } from '../runtime/ribbon.mjs';
import { beamAt } from '../runtime/fields.mjs';
import { sampleScene } from '../web/samples.mjs';
import { beamPath, breathAxis } from '../runtime/beam-path.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { opticsAt } from '../runtime/optics.mjs';

test('ribbon turns cap the miter and address repeated bands by world distance', async () => {
  const turn = [{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: 16 }];
  const points = ribbonMesh(turn, 8, 8, { join: 'bevel', repeat: 10 });
  const corner = points.find(({ corner }) => corner);
  assert.deepEqual(corner.points, [[20, 4], [24, -4], [28, 0]]);
  assert.ok(corner.uv.every(([u]) => Math.abs(u + 1.6) < .0001));
  assert.equal(points[0].uv[0][0], -4);
  assert.equal(points.at(-1).uv[1][0], 0);
  assert.ok(points.filter(({ corner }) => !corner).every(({ uv }) => uv[1][0] - uv[0][0] <= 1 / 3 + .0001));
  assert.equal(ribbonMesh(turn, 8, 8, { join: 'miter' }).some(({ corner }) => corner), false);
  const reversal = [{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: .2, y: .2 }];
  const capped = ribbonMesh(reversal, 8, 8, { join: 'miter' }).find(({ corner }) => corner);
  assert.ok(capped.points.every(([x, y]) => Math.hypot(x - 24, y) <= 4.001));
  const source = await readFile(new URL('../examples/refracted_breath.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const scene = sampleScene(effect);
  const plan = planRuntime(serializeRuntime(effect, { scene }));
  const ribbon = plan.events.find(({ visual }) => visual === 'ribbon');
  assert.deepEqual([ribbon.ribbonJoin, ribbon.ribbonRepeat], ['bevel', 16]);
});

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

test('the breath wall sound and residual mark share the reflected beam contact', async () => {
  const effect = parseSpec(await readFile(new URL('../examples/refracted_breath.gspec', import.meta.url), 'utf8'));
  const runtime = serializeRuntime(effect, { scene: sampleScene(effect, 15) });
  const plan = planRuntime(runtime);
  const beam = plan.events.find(({ name }) => name === 'refraction');
  const residue = plan.events.find(({ name }) => name === 'wall-sizzle');
  const hit = beamAt(plan, beam, residue.time).contacts.find(({ reflected, material }) => reflected && material === 'metal');
  assert.ok(Math.hypot(hit.point.x - residue.x, hit.point.y - residue.y) < 0.001);
  assert.equal(residue.time, beam.time + 24);
  assert.equal(residue.audio, 'fire');
  assert.ok(residue.pan > 0);
  assert.equal(residue.visual, 'decal');
  assert.equal(planRuntime(runtime, { inputs: { silent: true } }).events.find(({ name }) => name === 'wall-sizzle').mute, true);
});

test('breaths clip their moving plume and beams reflect, pass, and branch on live material data', async () => {
  const source = await readFile(new URL('../examples/refracted_breath.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const origin = { x: 60, y: 103 };
  const obstacles = [
    { x: 145, y: 45, width: 9, height: 85, material: 'glass' },
    { x: 196, y: 65, width: 12, height: 57, material: 'metal' },
    { x: 30, y: 40, width: 9, height: 110, material: 'stone' },
  ];
  const packed = serializeRuntime(effect, { scene: { origin }, preset: 'ice_waves' });
  const event = { anchors: { prism: { x: 275, y: 103 } }, beamObstacles: obstacles };
  const plan = planRuntime(packed, { event });
  const stream = plan.events.find(({ name }) => name === 'stream');
  assert.equal(stream.breathProfile, 'frost');
  assert.equal(stream.breathTipWidth, 19);
  const breath = breathAxis({ ...stream, direction: 0, breathSweep: 0 }, 0.5, { x: 82, y: 103 }, obstacles);
  assert.ok(breath.end < 1 && breath.contact.point.x === 145 && breath.contact.material === 'glass');
  const wide = breathAxis({ ...stream, direction: 0, breathSweep: 0, breathTipWidth: 34 }, 0.5, { x: 82, y: 103 }, obstacles);
  assert.equal(wide.end, breath.end);
  assert.equal(wide.width, breath.width);
  assert.equal(wide.tipWidth, 34);
  assert.ok(breathAxis({ ...stream, breathCone: 30 }, 0.5, { x: 82, y: 103 }, obstacles).width > breath.width);
  const reflected = beamAt(plan, plan.events.find(({ name }) => name === 'refraction'), 1920);
  assert.ok(reflected.contacts.some(({ material, reflected }) => material === 'metal' && reflected));
  assert.ok(!reflected.contacts.some(({ material }) => material === 'glass'));
  assert.equal(reflected.segments.filter(({ branch }) => branch).length, 2);
  const [{ segments, thickness }] = planEngineEvent(packed, { event, sampleAtMs: 1920 }).optics;
  assert.deepEqual(segments, reflected.segments);
  assert.ok(thickness > 2 && thickness <= 6);
  const direct = beamPath({ x: 10, y: 5 }, { x: 120, y: 5 }, { beamMode: 'reflect', beamRange: 220, beamBounces: 3,
    beamMaterialRules: { metal: 'reflect', stone: 'stop' } }, [
    { x: 95, y: 0, width: 5, height: 20, material: 'metal' }, { x: -10, y: 0, width: 5, height: 20, material: 'stone' },
  ]);
  assert.deepEqual(direct.contacts.map(({ material, reflected }) => [material, reflected]), [['metal', true], ['stone', false]]);
  const trail = plan.events.find(({ name }) => name === 'trace');
  const points = ribbonPoints(plan, trail, 1190);
  assert.ok(points.length >= 2);
  assert.ok(points.slice(1).every((point, i) => Math.abs(Math.hypot(point.x - points[i].x, point.y - points[i].y) - 6) < 0.5));
  assert.notDeepEqual(beamAt(plan, plan.events.find(({ name }) => name === 'refraction'), 2040).from, reflected.from);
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

test('point, line and even disk emission share world coordinates and seed reproducibility', () => {
  const scene = { origin: { x: 216, y: 81 } };
  const make = (target, count) => planTimeline(parseSpec([
    'effect distribution {', '  timeline length=800ms seed=41',
    '  cue at=20ms visual=particles spread=80px emission=single target=' + target + ' count=' + count, '}',
  ].join('\n')), scene).events;
  assert.deepEqual(make('origin', 1).map(({ x, y }) => [x, y]), [[216, 81]]);
  assert.deepEqual(make('line', 3).map(({ x, y }) => [x, y]), [[136, 81], [216, 81], [296, 81]]);
  const disk = make('area', 120);
  const radius = ({ x, y }) => Math.hypot(x - 216, y - 81);
  assert.ok(disk.every((point) => radius(point) <= 80));
  const innerQuarter = disk.filter((point) => radius(point) < 40).length;
  assert.ok(innerQuarter > 18 && innerQuarter < 42);
  assert.deepEqual(make('area', 120), disk);
});

test('a paused ribbon drops duplicate samples and a sharp reversal drops the old branch', () => {
  const effect = parseSpec([
    'effect turn {', '  timeline length=700ms', '  motion name=runner',
    '  pose motion=runner at=0ms x=0px y=0px',
    '  pose motion=runner at=90ms x=90px y=0px',
    '  pose motion=runner at=150ms x=90px y=0px',
    '  pose motion=runner at=300ms x=45px y=0px',
    '  joint motion=runner name=tip',
    '  cue at=0ms visual=ribbon target=attached anchor=tip ribbonBreak=40deg ribbonTime=320ms ribbonSamples=31', '}',
  ].join('\n'));
  const plan = planTimeline(effect, { origin: { x: 30, y: 40 } });
  const [event] = plan.events;
  const points = ribbonPoints(plan, event, 300);
  assert.ok(points.length < ribbonPoints(plan, { ...event, ribbonBreak: undefined }, 300).length);
  assert.ok(points.length > 2 && points.slice(1).every(({ x }, i) => x < points[i].x));
});

test('a rotating emission socket moves local particles and breath while world particles stay planted', () => {
  const effect = parseSpec([
    'effect nozzle {', '  timeline length=700ms', '  motion name=rig',
    '  pose motion=rig at=0ms angle=0deg', '  pose motion=rig at=300ms x=40px angle=90deg',
    '  joint motion=rig name=mouth x=20px y=0px',
    '  cue name=planted at=0ms lifetime=600ms target=attached anchor=mouth follow=false visual=particles layer=-1',
    '  cue name=local at=0ms lifetime=600ms target=attached anchor=mouth follow=true visual=particles',
    '  cue name=jet at=0ms lifetime=600ms target=attached anchor=mouth follow=true visual=flame', '}',
  ].join('\n'));
  const plan = planTimeline(effect, { origin: { x: 40, y: 80 } });
  assert.deepEqual(opticsAt(plan, 0)[0].points[0], { x: 60, y: 80 });
  assert.deepEqual(opticsAt(plan, 300)[0].points[0], { x: 80, y: 100 });
  const positions = [];
  const context = new Proxy({}, {
    get: (target, key) => target[key] ?? ((...args) => { if (key === 'translate') positions.push(args); }),
  });
  drawCueEffects({ width: 360, height: 200, getContext: () => context }, plan, 300, { onlyVisual: 'particles' });
  assert.ok(positions.some(([x, y]) => x === 60 && y === 80));
  assert.ok(positions.some(([x, y]) => x === 80 && y === 100));
});

test('particle motion and contact signals are independent of the previous sample', () => {
  const event = { color: '#f5d070', size: 10, seed: 42, amount: 1, lifetime: 1000,
    direction: 0, cone: 0, speedMin: 80, speedMax: 80, gravity: 200, floor: 16, bounce: 75 };
  const collect = (options) => {
    const signals = [];
    particleStates(options, 1, (signal) => signals.push(signal));
    return signals;
  };
  const direct = particleStates(event, 0.56);
  for (const at of [0.93, 0, 0.22, 0.67, 0.54]) particleStates(event, at);
  assert.deepEqual(particleStates(event, 0.56), direct);
  const rebound = collect(event);
  const vanish = collect({ ...event, surfaceMode: 'vanish' });
  assert.equal(rebound[0].kind, 'collision');
  assert.deepEqual(rebound[0], vanish[0]);
  assert.equal(rebound.at(-1).kind, 'expired');
  assert.equal(vanish.length, 1);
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

test('mask normals account for non-square scaling and stencil rotation', () => {
  const mask = { width: 3, height: 3, alpha: Array(9).fill(255) };
  const samples = sampleMask(mask, 1, { x: 0, y: 0 }, 6, 3, 90, () => 0.01, { mode: 'edge', normals: true });
  const { x, y } = samples[0].normal;
  assert.ok(Math.abs(x - 2 / Math.sqrt(5)) < 1e-8);
  assert.ok(Math.abs(y + 1 / Math.sqrt(5)) < 1e-8);
});

test('the four-emitter example samples distinct domains and exposes a radial density curve', async () => {
  const effect = parseSpec(await readFile(new URL('../examples/particle_emitter_study.gspec', import.meta.url), 'utf8'));
  const scene = { origin: { x: 180, y: 115 } };
  const masks = { 'sprite-samples/frost-weaver.sprite.json': { width: 5, height: 5, alpha: Array(25).fill(255) } };
  const payload = serializeRuntime(effect, { scene, spriteMasks: masks });
  const compact = planRuntime(payload, { preset: 'core' });
  const wide = planRuntime(payload, { preset: 'rim' });
  const events = (plan, cue) => plan.events.filter(({ name }) => name === cue);
  assert.equal(events(wide, 'point').length, 1);
  assert.equal(new Set(events(wide, 'line').map(({ x }) => x)).size, 21);
  assert.equal(new Set(events(wide, 'line').map(({ y }) => y)).size, 1);
  assert.ok(events(wide, 'outline').every(({ facingOffset }) => Number.isFinite(facingOffset)));
  const meanRadius = (plan) => events(plan, 'sector').reduce((sum, { x, y }) => sum + Math.hypot(x - 226, y - 105), 0) / 68;
  assert.ok(meanRadius(wide) - meanRadius(compact) > 16);
  assert.equal(events(planRuntime(payload, { inputs: { radial: '0:0/1:0' } }), 'sector').length, 0);
});

test('distance emission drops stationary samples and bounds gaps more tightly at a faster sample rate', () => {
  const effect = (every) => parseSpec(`effect acceleration {
    timeline length=900ms
    motion name=carrier
    pose motion=carrier at=0ms x=0px
    pose motion=carrier at=220ms x=0px
    pose motion=carrier at=520ms x=124px ease=in
    pose motion=carrier at=890ms x=124px
    joint name=exit motion=carrier
    cue name=stream at=0ms target=attached anchor=exit follow=false minTravel=8px count=90 every=${every}ms visual=particles amount=2 lifetime=350ms
  }`);
  const samples = (every) => planTimeline(effect(every)).events;
  const dense = samples(10);
  const sparse = samples(80);
  assert.equal(dense.filter(({ time }) => time <= 220).length, 1);
  assert.ok(dense.length > sparse.length);
  const gaps = (points) => points.slice(1).map(({ x }, index) => x - points[index].x);
  assert.ok(gaps(dense).every((gap) => gap >= 8));
  assert.ok(Math.max(...gaps(dense)) < Math.max(...gaps(sparse)));
  assert.ok(dense.every(({ time }) => time <= 530));
});

test('particle reports keep repeated contacts in precise time and shrink a fragment at each bounce', () => {
  const event = { visual: 'particles', seed: 7, amount: 1, size: 16, cone: 0, direction: 70,
    speedMin: 100, gravity: 500, floor: 16, friction: 25, bounce: 72, lifetime: 900, contactScale: 60 };
  const report = particleReport(event, 820);
  const points = particleStates(event, 820 / event.lifetime);
  assert.equal(report.emitted, 1);
  assert.equal(report.live, points.length);
  assert.ok(report.contacts.length >= 2);
  assert.equal(report.contacts[0].at, particleSignals(event)[0].at);
  assert.deepEqual(report.contacts.map(({ hit }) => hit), report.contacts.map((_, index) => index + 1));
  assert.ok(report.contacts.every(({ force, at }, index) => !index || force < report.contacts[index - 1].force && at > report.contacts[index - 1].at));
  const adjacent = report.contacts.filter(({ at }) => at <= 820).length;
  assert.equal(points[0].scale, 0.6 ** adjacent);
  assert.deepEqual(particleReport(event, 820), report);
});
