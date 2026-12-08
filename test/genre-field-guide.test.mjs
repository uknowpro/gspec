import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { motionZonesAt } from '../runtime/motion.mjs';
import { compileDocument, resolvePackAsset } from '../runtime/pack.mjs';
import { spatialPlacement } from '../runtime/spatial-stage.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { genreFixture } from '../web/genre-scenes.mjs';

const pack = compileDocument(await readFile(new URL('../examples/genre_field_guide.gspec', import.meta.url), 'utf8'));
const view = (name, options = {}) => {
  const { asset, inputs, variant } = resolvePackAsset(pack, name, options);
  const scene = genreFixture(pack.name, name, inputs, options);
  return { scene, plan: planTimeline(asset.effect, scene, inputs, { variant }) };
};
const cue = (plan, name) => plan.events.find((event) => event.name === name);
const timeOf = (plan, name) => cue(plan, name).time;
const at = (plan, milliseconds) => visibilityAt(plan, milliseconds, plan.camera, milliseconds, undefined, { countParticles: true });

test('the shooter distinguishes ally darts, enemy pellets, and hazards while keeping an active escape lane', () => {
  const { plan } = view('shooter');
  const names = ['friendly_needles', 'enemy_spheres', 'hazard_lance'];
  assert.deepEqual(names.map((name) => cue(plan, name).visual), ['tracer', 'glow', 'billboard']);
  for (const name of names.slice(1)) {
    const entity = cue(plan, name);
    assert.ok(spatialPlacement(plan, entity, 510 - entity.time, 510).x > spatialPlacement(plan, entity, 882 - entity.time, 882).x);
  }
  assert.ok(timeOf(plan, 'laser_warning') < timeOf(plan, 'active_laser'));
  assert.ok(['safe_lane', 'active_laser', 'crossfire'].every((name) => at(plan, 1180).visible.some(({ event }) => event.name === name)));
  assert.equal(cue(plan, 'miss_wake').attackContact.outcome, 'miss');
  assert.equal(cue(plan, 'shield_return').attackContact.outcome, 'block');
  assert.ok(cue(plan, 'shield_return').speedMax > 100);
});

test('the fighting check shares collision zones for weak, heavy, guarded, and counter hits', () => {
  const { plan } = view('fighter');
  const alternate = view('fighter', { preset: 'alternate_crew' }).plan;
  assert.deepEqual(['jab', 'heavy_burst', 'guard', 'counter'].map((name) => timeOf(plan, name)), [420, 760, 1110, 1450]);
  assert.deepEqual(['jab', 'heavy_burst', 'guard', 'counter'].map((name) => timeOf(alternate, name)), [420, 760, 1110, 1450]);
  assert.equal(cue(plan, 'heavy_burst').attackContact.target, 'heavy');
  const [near, receiver, alt, altReceiver] = motionZonesAt(plan, 420);
  assert.deepEqual([near.x, near.y, near.radius], [alt.x, alt.y, alt.radius]);
  assert.deepEqual([receiver.x, receiver.y, receiver.radius], [altReceiver.x, altReceiver.y, altReceiver.radius]);
});

test('the RPG keeps offscreen hits in the world and preserves a dungeon impact marker above the burst', () => {
  const { plan } = view('action_rpg');
  const hits = plan.events.filter(({ name }) => name === 'multi_target');
  assert.ok(hits.some(({ x }) => x < plan.width) && hits.some(({ x, entity }) => x > plan.width && entity === 'offscreen'));
  assert.equal(cue(plan, 'distant_callout').screenKind, 'direction');
  const { visible } = at(plan, 1480);
  const layers = ['floor_field', 'aerial_burst', 'impact_pin'].map((name) => visible.find(({ event }) => event.name === name).event.layer);
  assert.ok(layers[0] < layers[1] && layers[1] < layers[2]);
  assert.equal(timeOf(plan, 'aerial_burst'), timeOf(plan, 'impact_pin'));
});

test('platforming contacts retain timing across dirt, water, and metal surfaces', () => {
  for (const [preset, material] of [[undefined, 'dirt'], ['rainy_platform', 'water'], ['steel_platform', 'metal']]) {
    const { plan } = view('platformer', { preset });
    assert.deepEqual(['wall_dust', 'air_dash', 'landing_cloud'].map((name) => timeOf(plan, name)), [430, 1080, 1750]);
    assert.deepEqual(['wall_dust', 'air_dash', 'landing_cloud'].map((name) => cue(plan, name).spatialContact.kind), ['impact', 'bounce', 'settle']);
    assert.equal(cue(plan, 'landing_cloud').soundMaterial, material);
  }
});

test('stealth footsteps stop at the shadow boundary and a later alert gets a separate mark', () => {
  const { plan } = view('stealth');
  const steps = plan.events.filter(({ name }) => name === 'audible_steps');
  assert.ok(steps.length > 2 && steps.every(({ time, stateEnd }) => time < 985 && stateEnd === 985));
  assert.ok(timeOf(plan, 'lamp_warning') < steps[0].time);
  assert.ok(timeOf(plan, 'suspicion_pulse') > 1620 && cue(plan, 'concealment').weatherKind === 'fog');
});

test('roguelike rank and element change silhouettes and defense preserves important fire under load', () => {
  const basic = view('roguelike').plan, frost = view('roguelike', { preset: 'frost_run' }).plan,
    volt = view('roguelike', { preset: 'volt_run' }).plan;
  assert.deepEqual([basic, frost, volt].map((plan) => cue(plan, 'element_core').visual), ['flame', 'crystal', 'bolt']);
  assert.deepEqual([basic, frost, volt].map((plan) => plan.events.filter(({ name }) => name === 'rank_echo').length), [3, 4, 8]);
  const { plan: defense } = view('defense');
  assert.ok(at(defense, 756).visible.filter(({ event }) => event.name.endsWith('_ray')).length >= 3);
  const loaded = at(defense, 818);
  assert.ok(loaded.omittedParticles > 120 && loaded.particles <= 110);
  assert.ok(loaded.visible.find(({ event }) => event.name === 'turret_contact_sparks').event.amount >= 30);
});

test('rhythm grades finish by the bar and puzzle markers avoid piece centers', () => {
  const rhythm = view('rhythm').plan;
  const feedback = ['exact_hit', 'near_hit', 'miss_hit'].map((name) => cue(rhythm, name));
  assert.deepEqual(feedback.map(({ time, visual }) => [time, visual]), [[500, 'flash'], [1000, 'ring'], [1500, 'arc']]);
  assert.ok(rhythm.events.filter(({ name }) => name === 'click').some(({ time }) => time === 1500));
  assert.ok(feedback.every(({ time, lifetime }) => time + lifetime < timeOf(rhythm, 'clear_bar')));
  const { plan, scene } = view('puzzle');
  const markers = plan.events.filter(({ name }) => ['middle_pips', 'finish_glint'].includes(name));
  assert.ok(markers.every(({ y, layer }) => layer < 0 && scene.boardLine.every((piece) => Math.abs(y - piece.y) > 10)));
  assert.ok(timeOf(plan, 'start_outline') < timeOf(plan, 'middle_pips') && timeOf(plan, 'middle_pips') < timeOf(plan, 'finish_glint'));
});

test('sport effort and direction replay dynamically and the exploration sequence covers four interactions', () => {
  const a = view('sports', { preset: 'forward_tap', event: { direction: -10 } });
  const b = view('sports', { preset: 'reverse_drive' });
  const [ballA, ballB] = [a, b].map(({ plan }) => spatialPlacement(plan, cue(plan, 'running_ball'), 800, 1170));
  assert.ok(ballA.source.x > 145 && ballB.source.x < 145);
  assert.ok(ballA.source.height < ballB.source.height);
  assert.ok(cue(a.plan, 'swing_arc').size < cue(b.plan, 'swing_arc').size);
  assert.notEqual(cue(a.plan, 'skid_debris').facingOffset, cue(b.plan, 'skid_debris').facingOffset);
  const { plan } = view('life_exploration');
  assert.deepEqual(['seed_burst', 'lever', 'soft_restore', 'changing_weather'].map((name) => timeOf(plan, name)), [380, 1130, 2000, 2920]);
  assert.equal(cue(plan, 'changing_weather').weatherKind, 'rain');
});

test('every genre swaps the performer and accent without depending on the original actor or moving reactions', () => {
  assert.equal(pack.assets.size, 11);
  for (const name of pack.assets.keys()) {
    const { plan } = view(name);
    const alternate = view(name, { preset: 'alternate_crew' }).plan;
    const selected = ({ motions }) => motions.find(({ visible }) => visible !== false).sprite;
    assert.notEqual(selected(plan), selected(alternate), name);
    assert.ok(plan.events.some(({ color }) => color === '#87CBEF'));
    assert.ok(alternate.events.some(({ color }) => color === '#F2A77A'));
    assert.deepEqual(plan.events.map(({ name, time }) => [name, time]), alternate.events.map(({ name, time }) => [name, time]));
  }
});
