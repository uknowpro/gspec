import assert from 'node:assert/strict';
import test from 'node:test';
import { drawCueEffects } from '../runtime/visuals.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';

function capture(plan, transparent, flashStrength, trace) {
  const calls = [];
  const gradient = { addColorStop() {} };
  const methods = ['save', 'restore', 'setTransform', 'clearRect', 'translate', 'beginPath', 'ellipse', 'stroke', 'fillRect', 'moveTo', 'lineTo', 'rotate', 'quadraticCurveTo', 'createRadialGradient'];
  const context = Object.fromEntries(methods.map((method) => [method, (...args) => {
    assert.ok(args.every((arg) => typeof arg !== 'number' || Number.isFinite(arg)));
    calls.push(method);
    trace?.push([method, ...args]);
    return gradient;
  }]));
  drawCueEffects({ width: 720, height: 400, getContext: () => context }, plan, 105, { transparent, flashStrength });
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
import { particleStates } from '../runtime/visuals.mjs';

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
