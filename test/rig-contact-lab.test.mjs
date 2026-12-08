import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hostAnchorAt } from '../runtime/anchor-track.mjs';
import { effectMediaReferences } from '../runtime/components.mjs';
import { compareDemoAnchors, demoPlacement, demoSlot } from '../runtime/demo-character.mjs';
import { motionFrameAt, motionPoint } from '../runtime/motion.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { inspectSpritePixels, normalizeSprite, projectSpriteAnchor, recolorSpritePixels, resolveSpriteEdit } from '../runtime/sprites.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const effect = parseSpec(read('examples/rig_contact_lab.gspec'));
const { spritePaths } = effectMediaReferences(effect);
const clips = Object.fromEntries([...spritePaths].map((path) => [path, normalizeSprite(JSON.parse(read(path)).clip)]));
const scene = sampleScene(effect, 6);
const planned = (changes = {}, values = {}) => planTimeline(effect, { ...scene, ...changes }, values, { spriteClips: clips });
const socket = (plan, name, time) => {
  const joint = plan.joints.get(name);
  return motionPoint(plan.motionByName.get(joint.motion), time, joint);
};
const close = (actual, x, y, limit = 1e-4) => assert.ok(Math.hypot(actual.x - x, actual.y - y) < limit,
  JSON.stringify({ actual, expected: { x, y }, limit }));

test('two independently bent arms cradle an animated host anchor', () => {
  const plan = planned();
  for (const at of [40, 190, 500, 870]) {
    const orb = hostAnchorAt(scene, 'orb', at);
    close(socket(plan, 'far_grasp', at), orb.x - 8, orb.y);
    close(socket(plan, 'near_grasp', at), orb.x + 8, orb.y);
    for (const part of ['far', 'near']) {
      const shoulder = socket(plan, 'shoulder_' + part, at);
      const elbow = socket(plan, part + '_elbow', at);
      const hand = socket(plan, part + '_grasp', at);
      assert.ok(Math.abs(Math.hypot(elbow.x - shoulder.x, elbow.y - shoulder.y) - 16) < 1e-6);
      assert.ok(Math.abs(Math.hypot(hand.x - elbow.x, hand.y - elbow.y) - 14) < 1e-6);
    }
  }
});

test('mirrored gear layers inherit authored directions and keep a rotating socket when equipment changes', () => {
  const green = planned({ direction: 135, outfit: 'field' });
  const ice = planned({ direction: 135, outfit: 'ice' });
  const blade = (plan) => plan.motionByName.get('blade');
  assert.deepEqual(green.actor.coverage.body.missing, []);
  assert.equal(green.actor.coverage.tool.placeholders.sw, 'w');
  assert.equal(blade(green).sprite, 'sprite-samples/ice-spire.sprite.json');
  assert.equal(blade(ice).sprite, 'sprite-samples/ember-arrow.sprite.json');
  assert.equal(blade(green).preMirrored, true);
  assert.deepEqual(socket(green, 'blade_contact', 1330), socket(ice, 'blade_contact', 1330));
  assert.notDeepEqual(socket(green, 'blade_contact', 1280), socket(green, 'blade_contact', 1470));
  assert.ok(blade(green).poses[0].layer < 0 && blade(green).poses[2].layer > 0);
});

test('foot lock holds at different leg rates, clip joins align the reference, and strike timing is separate', () => {
  const fast = planned({ motionSpeed: 140 }, { leg_cycle: 145, strike_at: 1450 });
  const slow = planned({ motionSpeed: 78 }, { leg_cycle: 70, strike_at: 1290 });
  const legs = (plan) => plan.motionByName.get('legs');
  const footOffset = { anchor: 'foot_left', x: 0, y: 0 };
  for (const plan of [fast, slow]) {
    const planted = motionPoint(legs(plan), 1810, footOffset);
    close(motionPoint(legs(plan), 2130, footOffset), planted.x, planted.y);
    const cut = motionPoint(legs(plan), 1345, footOffset);
    close(motionPoint(legs(plan), 1346, footOffset), cut.x, cut.y);
  }
  assert.notEqual(motionFrameAt(legs(fast), 1160)?.id, motionFrameAt(legs(slow), 1160)?.id);
  assert.deepEqual([fast, slow].map((plan) => plan.events.find(({ name }) => name === 'confirm_hit').time), [1450, 1290]);
});

test('interval replaces only the visual while keeping one underlying cue', () => {
  const plan = planned();
  const take = (time) => visibilityAt(plan, time).visible.find(({ event }) => event.name === 'tool_sweep');
  assert.equal(take(1449).event.visual, 'arc');
  assert.equal(take(1450).event.sprite, 'sprite-samples/steel-burst.sprite.json');
  assert.equal(take(1450).spriteAge, 0);
  assert.equal(take(1520).spriteAge, 70);
  assert.equal(take(1640).event.visual, 'arc');
  assert.equal(plan.events.filter(({ name }) => name === 'tool_sweep').length, 1);
});

test('sprite operation combines an alpha crop, projected anchors, mirror and a lossless palette recipe', () => {
  const pixels = Uint8ClampedArray.of(30, 60, 80, 0, 255, 0, 0, 255, 255, 0, 0, 100, 0, 0, 0, 0);
  assert.deepEqual(inspectSpritePixels(pixels, 2, 2).crop, [0, 0, 2, 2]);
  const original = normalizeSprite({ version: 1, name: 'proof', pages: [{ width: 10, height: 10 }], frames: [
    { page: 0, x: 0, y: 0, width: 10, height: 10, duration: 80, pivot: [5, 9], anchors: { hand: [8, 5] } },
  ] });
  const derived = resolveSpriteEdit(original, { frames: [{ source: 0, crop: [2, 1, 8, 9], flipX: true, palette: { '#ff0000': '#001122' } }] });
  assert.deepEqual(derived.frames[0].anchors.hand, [6, 4]);
  assert.equal(derived.frames[0].flipX, true);
  const colors = recolorSpritePixels(pixels.slice(), derived.frames[0].palette);
  assert.deepEqual([...colors.slice(4, 12)], [0, 17, 34, 255, 0, 17, 34, 100]);
  assert.equal(pixels[4], 255);
  assert.equal(original.frames[0].width, 10);
  assert.deepEqual(projectSpriteAnchor(original.frames[0], derived.frames[0], [8, 5]), [6, 4.4]);
});

test('cast comparison measures anchor and weapon changes relative to each character', () => {
  const members = effect.demoScenes[0].cast;
  const [reference, candidate] = members.map((item, i) => {
    const frame = normalizeSprite(JSON.parse(read(item.sprite)).clip).frames[0];
    return demoPlacement(frame, { ...demoSlot(item), elevation: i * 2 }, i * 80, 120, 42 / frame.height);
  });
  const comparison = compareDemoAnchors(reference, candidate);
  assert.ok(Math.abs(comparison.points.foot[1] + 2) < 1e-5);
  assert.notEqual(comparison.points.hand[1], 0);
  assert.notEqual(comparison.points.head[1], 0);
  assert.notEqual(comparison.reach, 0);
});
