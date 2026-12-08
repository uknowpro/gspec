import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { motionPoint, motionPoseAt } from '../runtime/motion.mjs';
import { ribbonMesh } from '../runtime/ribbon.mjs';
import { namedPreset } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { drawCueEffects, ribbonLightBudget, ribbonPoints, smearAt } from '../runtime/visuals.mjs';
import { sampleScene } from '../web/samples.mjs';

async function sample(name) {
  return parseSpec(await readFile(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8'));
}

const event = (plan, name) => plan.events.find((item) => item.name === name);
const planSample = (effect, preset) => planTimeline(effect, sampleScene(effect, 14), preset ? namedPreset(effect, preset).inputs : {});

test('a blade fills the space between two moving edges and retains both endpoints under the sample budget', async () => {
  const plan = planSample(await sample('crossing_slash'));
  const blade = event(plan, 'swept_blade');
  const at = 280;
  const points = ribbonPoints(plan, { ...blade, ribbonSamples: 12 }, at);
  assert.ok(points.length >= 2 && points.length <= 12);
  assert.ok(points.every(({ edge }) => edge));
  const motion = plan.motionByName.get('sword');
  const tip = plan.joints.get('tip'), guard = plan.joints.get('guard');
  const last = motionPoint(motion, at, tip);
  assert.equal(points.at(-1).x, last.x);
  assert.equal(points.at(-1).edge.x, motionPoint(motion, at, guard).x);
  assert.ok(Math.abs(points[0].x - motionPoint(motion, blade.time, tip).x) < 0.01);
  assert.ok(ribbonMesh(points, 0, 0).some(({ points: vertices }) => vertices.length === 4));
});

test('rounded and pointed caps extend different geometry without changing the cut default', () => {
  const points = [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 16, y: 0 }];
  const cut = ribbonMesh(points, 4, 8);
  const rounded = ribbonMesh(points, 4, 8, { headCap: 'round', tailCap: 'point' });
  assert.equal(rounded.length - cut.length, 9);
  assert.ok(rounded.some(({ points: face }) => face.some(([x]) => x === 20)));
  assert.ok(rounded.some(({ points: face }) => face.some(([x]) => x === -2)));
});

test('crossing projectiles meet at one marker and their rims and cores can travel at different speeds', async () => {
  const effect = await sample('crossing_slash');
  for (const name of ['dagger', 'spear', 'greatsword']) {
    const plan = planSample(effect, name);
    const marker = plan.markers.find(({ name }) => name === 'cross').timeMs;
    const midpoint = (jointName) => {
      const attachment = plan.joints.get(jointName);
      return motionPoint(plan.motionByName.get(attachment.motion), marker, attachment);
    };
    assert.deepEqual(midpoint('upper_wave'), midpoint('lower_wave'));
    assert.deepEqual(midpoint('upper_wave'), midpoint('wave_core'));
    assert.notEqual(plan.motionByName.get('core').poses.at(-1).time, plan.motionByName.get('upper').poses.at(-1).time);
    assert.notEqual(event(plan, 'projectile_core').thickness, event(plan, 'upper_projectile').thickness);
    const sword = plan.motionByName.get('sword');
    assert.ok(Math.abs(sword.poses[0].scale - namedPreset(effect, name).inputs.weapon_length / 78 * 100) < 1e-8);
  }
});

test('a fixed arc keeps its orientation and exact outline as its frame ages', () => {
  const effect = parseSpec('gspec 1\neffect "arc_test" {\n  timeline length=350ms\n  cue at=0ms lifetime=330ms visual=arc arcMode=fixed arcCoreThickness=0px size=18px direction=20deg\n}');
  const plan = planTimeline(effect);
  function sample(at) {
    const geometry = [];
    const context = {
      save() {}, restore() {}, setTransform() {}, translate() {}, beginPath() {}, stroke() {},
      rotate(angle) { geometry.push(angle); },
      moveTo(...values) { geometry.push(...values); },
      quadraticCurveTo(...values) { geometry.push(...values); },
    };
    drawCueEffects({ width: 360, height: 200, getContext: () => context }, plan, at, { shake: false });
    return geometry;
  }
  assert.ok(sample(45).length > 1);
  assert.deepEqual(sample(45), sample(241));
});

test('reflection retains the inbound stroke and budgets overlapping light in its own ribbon group', async () => {
  const plan = planSample(await sample('crossing_slash'));
  const before = ribbonPoints(plan, event(plan, 'original_wake'), 700);
  const after = ribbonPoints(plan, event(plan, 'return_wake'), 700);
  assert.ok(before.at(-1).x > after.at(-1).x);
  assert.ok(before.at(-1).y < after.at(-1).y);
  const bright = ['swept_blade', 'swept_edge'].map((name) => ({ event: event(plan, name), age: 138 }));
  const limited = ribbonLightBudget(bright, plan, 243);
  assert.equal(limited.size, 2);
  assert.ok(bright.every(({ event }) => limited.get(event).scale < 1));
});

test('the scabbard glint is clipped through draw and the full blade lights at release', async () => {
  const plan = planSample(await sample('scabbard_flash'), 'short_blade');
  const glint = event(plan, 'contained_glint'), steel = event(plan, 'exposed_blade');
  assert.equal(glint.clipArea, true);
  assert.deepEqual(glint.areaInclude, ['blade_mouth']);
  assert.equal(glint.time + glint.lifetime, steel.time);
  assert.ok(!steel.clipArea);
  assert.equal(plan.areaShapes.blade_mouth.length, 1);
});

test('a blink preserves separate imprints and changes occlusion at the swing while only fast travel smears', async () => {
  const effect = await sample('blink_cut');
  const plan = planSample(effect, 'long_dash');
  const from = event(plan, 'start_imprint'), to = event(plan, 'end_imprint');
  assert.ok(to.x - from.x > 100);
  assert.notEqual(event(plan, 'body_echo').lifetime, event(plan, 'blade_sweep').lifetime);
  assert.notEqual(motionPoseAt(plan.motionByName.get('actor'), 326).layer, motionPoseAt(plan.motionByName.get('actor'), 370).layer);
  const actor = plan.motionByName.get('actor');
  const smear = event(plan, 'quick_smear');
  assert.ok(smearAt(actor, 361, smear));
  assert.equal(smearAt(actor, 455, smear), undefined);
});
