import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { motionPoint } from '../runtime/motion.mjs';
import { drawCueEffects, particleStates } from '../runtime/visuals.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';

function capture(plan, transparent, flashStrength, trace, view, time = 105) {
  const calls = [];
  const gradient = { addColorStop() {} };
  const methods = ['save', 'restore', 'setTransform', 'clearRect', 'translate', 'beginPath', 'rect', 'clip', 'ellipse', 'stroke', 'fillRect', 'moveTo', 'lineTo', 'rotate', 'quadraticCurveTo', 'createRadialGradient', 'arc', 'fill', 'scale', 'closePath'];
  const context = Object.fromEntries(methods.map((method) => [method, (...args) => {
    assert.ok(args.every((arg) => typeof arg !== 'number' || Number.isFinite(arg)));
    calls.push(method);
    trace?.push([method, ...args]);
    return gradient;
  }]));
  drawCueEffects({ width: 720, height: 400, getContext: () => context }, plan, time, { transparent, flashStrength, view });
  return calls;
}

test('each effect primitive draws without painting a background', () => {
  for (const visual of ['ring', 'flash', 'glow', 'particles', 'trail', 'arc', 'bolt']) {
    const spec = parseSpec(`effect visual {\n timeline length=1000ms\n cue at=0ms visual=${visual}\n}`);
    const plan = planTimeline(spec);
    const calls = capture(plan, true);
    assert.equal(calls.filter((call) => call === 'clearRect').length, 1);
    assert.ok(calls.includes('stroke') || calls.includes('fillRect'));
    assert.equal(calls.filter((call) => call === 'save').length, calls.filter((call) => call === 'restore').length);
    assert.ok(!capture(plan, false).includes('clearRect'));
  }
});

test('a low-flash outline draws without a light gradient and aligns to pixels', () => {
  const spec = parseSpec('effect fallback {\n timeline length=1000ms\n cue at=0ms visual=flash flashFallback=outline pixelSnap=true\n}');
  const plan = planTimeline(spec, { origin: { x: 22.45, y: 42.6 } });
  const trace = [];
  const calls = capture(plan, true, 0, trace);
  assert.ok(calls.includes('ellipse'));
  assert.ok(!calls.includes('createRadialGradient'));
  assert.deepEqual(trace.find(([name]) => name === 'translate'), ['translate', 22, 43]);
});

test('foreground masks clip only lower layers and follow their own parallax', () => {
  const source = `effect foreground {
    timeline length=1000ms
    cue name=behind at=0ms visual=ring layer=-1 target=origin
    cue name=in_front at=0ms visual=ring layer=1 target=impact
  }`;
  const scene = { width: 360, height: 200, origin: { x: 20, y: 35 }, impact: { x: 90, y: 84 } };
  const event = { occluders: [{ x: 12, y: 20, width: 25, height: 36, parallax: 0 }] };
  const effect = parseSpec(source);
  const payload = serializeRuntime(effect, { scene });
  const plan = planRuntime(payload, { event });
  const trace = [];
  capture(plan, false, 1, trace, { x: 30, y: 0, scale: 1 });
  assert.deepEqual(trace.filter(([name]) => ['clip', 'rect', 'translate'].includes(name)), [
    ['rect', 0, 0, 360, 200], ['rect', 42, 20, 25, 36], ['clip', 'evenodd'], ['translate', 20, 35], ['translate', 90, 84],
  ]);
  const baked = [];
  const saved = JSON.parse(JSON.stringify(serializeRuntime(effect, { scene: { ...scene, occluders: plan.occluders } })));
  capture(planRuntime(saved), true, 1, baked);
  assert.deepEqual(baked.filter(([name]) => name === 'rect'), [['rect', 0, 0, 360, 200], ['rect', 12, 20, 25, 36]]);
  assert.throws(() => planRuntime(payload, { event: { occluders: [{ ...event.occluders[0], width: -2 }] } }), /occluder/);
});

test('stuck particles travel on the platform while world residue stays behind its foreground mask', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/rail_contact_particles.gspec', import.meta.url), 'utf8'));
  const start = { x: 67, y: 99 };
  const plan = planTimeline(effect, { origin: start, occluders: [{ x: 55, y: 88, width: 35, height: 25, layer: -2 }] });
  const pinned = plan.events.find(({ name }) => name === 'stuck_to_rail');
  const world = plan.events.find(({ name }) => name === 'world_residue');
  const trace = (time) => {
    const records = [];
    capture(plan, false, 1, records, undefined, time);
    return records.filter(([name]) => ['clip', 'translate'].includes(name));
  };
  const joint = plan.joints.get('surface');
  const rail = plan.motionByName.get('rail');
  for (const t of [500, 1070]) {
    const position = motionPoint(rail, t, joint);
    const operations = trace(t);
    assert.deepEqual(operations.slice(0, 2), [['clip', 'evenodd'], ['translate', world.x, world.y]]);
    assert.ok(operations.some(([name, x, y]) => name === 'translate' && Math.hypot(x - position.x, y - position.y) < 1e-8));
    const particles = particleStates(pinned, (t - pinned.time) / pinned.lifetime);
    assert.equal(particles.length, 22);
    assert.ok(particles.every(({ y }) => y === 13));
  }
  assert.ok(motionPoint(rail, 1070, joint).x > motionPoint(rail, 500, joint).x + 65);
});

test('the preview flash control can hide a flash while retaining other layers', () => {
  const plan = planTimeline(parseSpec(`effect preview {
    timeline length=1000ms
    cue at=0ms visual=flash
    cue at=0ms visual=ring
  }`));
  const baseline = capture(plan, true);
  const reduced = capture(plan, true, 0);
  assert.ok(baseline.includes('createRadialGradient'));
  assert.ok(!reduced.includes('createRadialGradient'));
  assert.ok(reduced.includes('ellipse'));
  assert.ok(capture(plan, true, 0.5).includes('createRadialGradient'));
});

test('isolating a visual admits matching layers before applying the preview budget', () => {
  const plan = planTimeline(parseSpec(`effect comparison {
    timeline length=1000ms visualLimit=1
    cue name=flash at=0ms visual=flash
    cue name=sparks at=5ms visual=particles
  }`));
  assert.deepEqual(visibilityAt(plan, 105).visible.map(({ event }) => event.name), ['sparks']);
  assert.deepEqual(visibilityAt(plan, 105, undefined, 105, 'flash').visible.map(({ event }) => event.name), ['flash']);
  assert.deepEqual(visibilityAt(plan, 105, undefined, 105, 'none').visible, []);
});

test('a directional flash points along the contact normal plus its authored angle', () => {
  const spec = parseSpec(`effect contact_flash {
    timeline length=500ms
    cue at=0ms visual=flash flashShape=directional facing=surface direction=15deg
  }`);
  const trace = [];
  capture(planTimeline(spec, { surfaceNormal: { x: 0, y: 1 } }), true, 1, trace);
  const rotation = trace.find(([method]) => method === 'rotate');
  assert.ok(Math.abs(rotation[1] - 105 * Math.PI / 180) < 1e-10);
  const [[, origin], [, tip]] = trace.filter(([method]) => method === 'moveTo' || method === 'lineTo');
  assert.ok(origin < 0 && tip > Math.abs(origin) * 5);
});
test('particle controls are deterministic and affect speed, gravity and rotation', () => {
  const cue = planTimeline(parseSpec(`effect plume {
    timeline length=1000ms
    cue at=0ms visual=particles amount=4 cone=0deg direction=90deg lifetime=1000ms
      speedMin=100px/s speedMax=100px/s gravity=200px/s2 spin=180deg/s
  }`)).events[0];
  const points = particleStates(cue, 0.5);
  assert.equal(points.length, 4);
  assert.deepEqual(points, particleStates(cue, 0.5));
  assert.ok(points.every(({ x, y, angle }) => Math.abs(x) < 0.001 && y === 75 && angle === Math.PI));
});

test('breaths without layered flame bands draw their rim at full width', () => {
  // refracted_breath's breaths set no flameCore*/flameRim* values; painting them used to call
  // `false?.rimWidth(u)` and fail.
  const spec = parseSpec(readFileSync(new URL('../examples/refracted_breath.gspec', import.meta.url), 'utf8'));
  const plan = planTimeline(spec);
  const gradient = { addColorStop() {} };
  const context = new Proxy({}, { get: (target, key) => key in target ? target[key] : () => gradient, set: (target, key, value) => { target[key] = value; return true; } });
  let painted = 0;
  for (let time = 0; time <= plan.duration; time += 40) {
    drawCueEffects({ width: 720, height: 400, getContext: () => context }, plan, time, { transparent: true });
    painted++;
  }
  assert.ok(painted > 10);
});
