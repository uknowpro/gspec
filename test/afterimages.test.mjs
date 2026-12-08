import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { afterimagesAt } from '../runtime/afterimages.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { poseAt } from '../runtime/motion.mjs';
import { normalizeSprite } from '../runtime/sprites.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { drawCueEffects, smearAt } from '../runtime/visuals.mjs';

const source = (settings, additions = '') => `gspec 1
effect gesture {
  timeline length=900ms
  motion name=craft size=20px
  pose motion=craft at=0ms x=0px y=0px
  pose motion=craft at=80ms x=40px y=0px
  pose motion=craft at=220ms x=110px y=0px
  pose motion=craft at=310ms x=110px y=0px
  cue name=trace at=20ms visual=afterimage motion=craft echoCount=8 lifetime=700ms ${settings}
  ${additions}
}`;

function samples(plan, at) {
  return afterimagesAt(plan, plan.events[0], plan.motionByName.get('craft'), at);
}

test('distance samples are stable across seeks and keep the source pivot spacing', () => {
  const plan = planTimeline(parseSpec(source('echoMode=distance echoDistance=10px echoLife=400ms')));
  const motion = plan.motionByName.get('craft');
  const first = samples(plan, 130);
  assert.deepEqual(first.map(({ time }) => poseAt(motion, time).x), [10, 20, 30, 40, 50, 60]);
  assert.deepEqual(samples(plan, 35).map(({ time }) => time), [20]);
  assert.deepEqual(samples(plan, 130), first);
});

test('cel emission follows held animation frames and resolves from exported metadata', () => {
  const file = 'sprites/craft.sprite.json';
  const clip = normalizeSprite({ version: 1, name: 'craft', playback: 'loop', pages: [{ width: 10, height: 10 }],
    frames: [45, 23, 61].map((duration) => ({ page: 0, x: 0, y: 0, width: 10, height: 10, duration })) });
  const effect = parseSpec(source('echoMode=cel echoLife=400ms').replace('name=craft size=20px', `name=craft size=20px sprite=${file}`));
  const channels = { spriteClips: { [file]: clip } };
  const plan = planTimeline(effect, {}, {}, channels);
  assert.deepEqual(samples(plan, 122).map(({ time }) => time), [20, 45, 68]);
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect, channels)));
  assert.equal(payload.version, 3);
  assert.deepEqual(samples(planRuntime(payload), 122), samples(plan, 122));
  assert.deepEqual(samples(plan, 149).map(({ time }) => time), [20, 45, 68, 129]);
});

test('hit stop can gate sampling independently of the opacity clock', () => {
  const held = 'impact at=80ms hold=80ms';
  const make = (opts) => planTimeline(parseSpec(source(`echoMode=time echoGap=20ms echoLife=110ms ${opts}`, held)));
  const frozen = samples(make('echoClock=wall echoFadeClock=wall echoFade=out'), 120);
  const flowing = samples(make('echoClock=wall echoHold=continue echoFadeClock=wall echoFade=out'), 120);
  const heldFade = samples(make('echoClock=wall echoFadeClock=visual echoFade=step'), 120);
  assert.deepEqual(frozen.map(({ time }) => time), [20, 40, 60]);
  assert.deepEqual(flowing.map(({ time }) => time), [20, 40, 60, 80, 80, 80]);
  assert.ok(heldFade[2].alpha > frozen[2].alpha);
  const slowed = planTimeline(parseSpec(source('echoMode=time echoClock=motion echoGap=20ms',
    'clock channel=motion at=0ms length=220ms rate=50%')));
  assert.deepEqual(samples(slowed, 120).map(({ time }) => time), [20, 60, 100]);
});

test('jump boundaries clear old poses and smears follow motion heading', () => {
  const text = source('echoMode=distance echoDistance=10px echoBreakDistance=35px echoLife=500ms')
    .replace('x=110px y=0px\n  pose motion=craft at=310ms', 'x=170px y=45px ease=step\n  pose motion=craft at=310ms');
  const plan = planTimeline(parseSpec(text));
  assert.deepEqual(samples(plan, 220).map(({ time }) => time), [220]);
  const motion = plan.motionByName.get('craft');
  assert.equal(smearAt(motion, 45, { smearWindow: 25, smearStretch: 300 }).angle, 0);
  assert.ok(smearAt(motion, 45, { smearWindow: 25, smearStretch: 300 }).scale > 1);
  assert.equal(smearAt(motion, 140, {}), undefined);
});

test('new echo drawing applies authored tint and screen placement', () => {
  const plan = planTimeline(parseSpec(source('echoMode=time echoGap=20ms echoTint=#7788FF echoSpace=screen')));
  const calls = [];
  const context = new Proxy({}, {
    get: (props, key) => props[key] ?? ((...args) => calls.push([key, ...args])),
    set: (props, key, value) => { calls.push([key, value]); props[key] = value; return true; },
  });
  drawCueEffects({ width: 360, height: 200, getContext: () => context }, plan, 45, { view: { x: 39, y: 0, scale: 1 } });
  assert.ok(calls.some(([method, tint]) => method === 'fillStyle' && tint === '#7788FF'));
  assert.ok(calls.some(([method, x, y]) => method === 'translate' && x === 39 && y === 0));
  const sample = parseSpec(readFileSync(new URL('../examples/motion_trace_lab.gspec', import.meta.url), 'utf8'));
  assert.deepEqual(sample.presets.map(({ name }) => name), ['distance', 'sampled_cels', 'wall_time', 'smear', 'continuous']);
});

test('echo tint, alpha and scale change independently with age in the exported runtime', () => {
  const effect = parseSpec(source('echoMode=time echoGap=100ms echoLife=100ms echoFade=out echoTint=#000000 echoEndTint=#FFFFFF echoEndScale=50%'));
  const plan = planRuntime(JSON.parse(JSON.stringify(serializeRuntime(effect))));
  const first = samples(plan, 70)[0];
  assert.equal(first.progress, 0.5);
  assert.equal(first.alpha, 0.25);
  const calls = [];
  const context = new Proxy({}, {
    get: (props, key) => props[key] ?? ((...args) => calls.push([key, ...args])),
    set: (props, key, value) => { calls.push([key, value]); props[key] = value; return true; },
  });
  drawCueEffects({ width: 360, height: 200, getContext: () => context }, plan, 70);
  assert.ok(calls.some(([key, value]) => key === 'fillStyle' && value === 'rgb(128 128 128)'));
  assert.ok(calls.some(([key, x, y]) => key === 'scale' && x === 0.75 && y === 0.75));
  assert.ok(calls.some(([key, value]) => key === 'globalAlpha' && value === 0.25));
});
