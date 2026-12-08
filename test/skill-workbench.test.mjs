import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { beamAt } from '../runtime/fields.mjs';
import { namedPreset } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { examples, sampleScene, skillStarter, skillStarters } from '../web/samples.mjs';

async function sample(name) {
  return parseSpec(await readFile(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8'));
}

function planExample(effect, name) {
  const preset = name === undefined ? undefined : namedPreset(effect, name);
  return planTimeline(effect, sampleScene(effect, 14, preset?.inputs), preset?.inputs, { variant: preset?.variant });
}

test('the katana reach, swing and water wake follow the chosen shared inputs', async () => {
  const effect = await sample('tide_katana');
  const plan = planExample(effect, 'crest_breaker');
  const release = plan.markers.find(({ name }) => name === 'release').timeMs;
  const finish = plan.markers.find(({ name }) => name === 'finish').timeMs;
  assert.equal(finish - release, 310);
  const edge = plan.events.find(({ name }) => name === 'deep_water');
  assert.equal(edge.time + edge.lifetime - finish, 345);
  const blade = plan.events.find(({ name }) => name === 'katana_steel');
  const points = beamAt(plan, blade, finish);
  const length = Math.hypot(points.from.x - points.to.x, points.from.y - points.to.y);
  assert.ok(Math.abs(length - 104 * 89 / 93) < 1e-6);
  assert.equal(plan.events.find(({ name }) => name === 'rolling_crest').time, finish - 73);
});

test('the purple bolt preserves charge ordering, scale and reach for the close and siege presets', async () => {
  const effect = await sample('violet_piercer');
  for (const [name, fusion, gap, radius, distance] of [
    ['close_burst', 399, 62, 37, 165],
    ['siege_wave', 610, 150, 64, 248],
  ]) {
    const plan = planExample(effect, name);
    const markers = new Map(plan.markers.map(({ name, timeMs }) => [name, timeMs]));
    assert.equal(markers.get('fusion'), fusion);
    assert.equal(markers.get('release') - fusion, gap);
    const start = plan.motionByName.get('charges').poses[0];
    assert.ok(Math.abs(start.scale * 52 / 100 - radius) < 1e-6);
    const beam = plan.events.find(({ name }) => name === 'violet_sheath');
    const points = beamAt(plan, beam, markers.get('release') + 182);
    assert.equal(points.to.x - points.from.x, distance);
  }
});

test('both sample cards supply a visible looping interval and a less expensive variant', async () => {
  for (const name of ['tide_katana', 'violet_piercer']) {
    const effect = await sample(name);
    const standard = planExample(effect);
    const economy = planExample(effect, 'economy');
    const minimal = planExample(effect, 'minimal');
    const [from, to] = examples[name].clip;
    assert.ok(from < examples[name].poster && examples[name].poster < to && to < standard.duration);
    const particles = (plan) => plan.events.filter(({ visual }) => visual === 'particles')
      .reduce((sum, event) => sum + event.amount, 0);
    assert.ok(particles(economy) < particles(standard));
    assert.ok(particles(minimal) <= particles(economy));
    assert.ok(minimal.events.some(({ visual, opacity }) => ['ribbon', 'beam'].includes(visual) && opacity > 0));
    assert.ok(standard.events.some((event) => event.time < to && event.time + event.lifetime > from));
  }
});

test('starter recipes use distinct motion cues and valid logical axes', () => {
  assert.deepEqual(Object.keys(skillStarters), ['combat', 'side', 'top']);
  const starters = Object.keys(skillStarters).map((kind) => parseSpec(skillStarter(kind).source));
  assert.deepEqual(starters.map((effect) => effect.cues[0].visual), ['arc', 'trail', 'ring']);
  assert.deepEqual(starters.map((effect) => planTimeline(effect).events[0].time), [200, 200, 200]);
});
