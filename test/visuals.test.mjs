import assert from 'node:assert/strict';
import test from 'node:test';
import { drawCueEffects } from '../visuals.mjs';
import { parseSpec } from '../spec.mjs';
import { planTimeline } from '../timeline.mjs';

function capture(plan, transparent) {
  const calls = [];
  const gradient = { addColorStop() {} };
  const methods = ['save', 'restore', 'setTransform', 'clearRect', 'translate', 'beginPath', 'ellipse', 'stroke', 'fillRect', 'moveTo', 'lineTo', 'rotate', 'quadraticCurveTo', 'createRadialGradient'];
  const context = Object.fromEntries(methods.map((method) => [method, (...args) => {
    assert.ok(args.every((arg) => typeof arg !== 'number' || Number.isFinite(arg)));
    calls.push(method);
    return gradient;
  }]));
  drawCueEffects({ width: 720, height: 400, getContext: () => context }, plan, 105, { transparent });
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
