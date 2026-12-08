import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { attackTargetPositions } from '../runtime/attack.mjs';
import { cameraAt, planCamera } from '../runtime/camera.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { motionPoint } from '../runtime/motion.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { impactAt, planTimeline } from '../runtime/timeline.mjs';
import { combatSample, sampleScene } from '../web/samples.mjs';

const sample = parseSpec(await readFile(new URL('../examples/combat_exchange.gspec', import.meta.url), 'utf8'));
const preview = (inputs) => planTimeline(sample, sampleScene(sample, 14, inputs));
const names = (plan) => plan.events.map(({ name }) => name);
const cue = (plan, name) => plan.events.find((event) => event.name === name);

test('a single combat rehearsal selects one reaction for each possible outcome', () => {
  for (const [outcome, reaction] of Object.entries({
    hit: 'hit_sparks', miss: 'miss_sweep', block: 'block_sparks', parry: 'parry_flash', immune: 'immune_outline',
  })) {
    assert.deepEqual(names(preview({ preview_outcome: outcome })), ['gather', 'charged_sweep', reaction, 'recovery_light']);
  }
});

test('tempo scaling changes charge accumulation, marker-linked time, and release size', () => {
  const fast = preview({ preview_tempo: 'fast' });
  const slow = preview({ preview_tempo: 'slow' });
  assert.ok(slow.attack.strength > fast.attack.strength);
  assert.ok(cue(slow, 'charged_sweep').size > cue(fast, 'charged_sweep').size);
  assert.equal(cue(fast, 'charged_sweep').time, fast.markers.find(({ name }) => name === 'release').timeMs);
  assert.equal(cue(slow, 'gather').stateEnd, cue(slow, 'charged_sweep').time);
});

test('cancel and defeat retire attack cues and camera response without either replaying the cancel burst twice', () => {
  const canceled = preview({ preview_outcome: 'cancel' });
  assert.deepEqual(names(canceled), ['gather', 'cancel_shards']);
  assert.equal(cue(canceled, 'gather').stateEnd, canceled.attack.cap);
  assert.equal(cue(canceled, 'cancel_shards').time, canceled.attack.cap);
  assert.equal(impactAt(canceled, canceled.attack.cap + 105).motionTime, canceled.attack.cap);
  const defeated = preview({ preview_outcome: 'defeat' });
  assert.deepEqual(names(defeated), ['gather', 'charged_sweep', 'hit_sparks']);
  assert.equal(cue(defeated, 'hit_sparks').stateEnd, defeated.attack.cap);
  const cameraTrack = planCamera([{ at: 100, x: 5, y: 0, ease: 'linear', scale: 115, color: '#ffffff', opacity: 0 }], new Map());
  assert.notEqual(cameraAt({ ...defeated, cameraTrack }, defeated.attack.cap - 1), undefined);
  assert.equal(cameraAt({ ...defeated, cameraTrack }, defeated.attack.cap), undefined);
  assert.equal(impactAt(defeated, defeated.attack.cap).offsetX, 0);
});

test('the contact scheduler separates per-target cooldown from the shared overlap budget', () => {
  const plan = preview({ preview_outcome: 'combo' });
  const hits = plan.events.filter(({ attackContact }) => attackContact);
  assert.deepEqual(hits.map(({ time, attackContact }) => [time, attackContact.target]), [[485, 'receiver'], [585, 'second']]);
  assert.deepEqual(plan.attack.rejected.map(({ reason }) => reason), ['target-interval', 'concurrent-budget']);
});

test('relative direction, surface angle, and contact strength drive different channels', () => {
  const right = preview({ preview_facing: 'right' });
  const left = preview({ preview_facing: 'left' });
  assert.equal(cue(right, 'charged_sweep').pan, -cue(left, 'charged_sweep').pan);
  assert.equal(cue(left, 'charged_sweep').facingOffset, 180);
  assert.equal(impactAt(right, 485).offsetX, -impactAt(left, 485).offsetX);
  assert.notEqual(cue(preview({ preview_facing: 'floor' }), 'hit_sparks').facingOffset,
    cue(preview({ preview_facing: 'wall' }), 'hit_sparks').facingOffset);
  const { direction, attack } = combatSample({}, { x: 220, y: 100 });
  const args = (area) => sceneFromGameEvent({ direction, attack: { ...attack,
    contacts: [{ ...attack.contacts[0], speed: undefined, area }] } });
  assert.ok(cue(planTimeline(sample, args(750)), 'hit_sparks').size > cue(planTimeline(sample, args(10)), 'hit_sparks').size);
});

test('synchronized contact anchors, displacement display, and motion-only hold stay aligned', () => {
  const plan = preview({ preview_outcome: 'team' });
  const hit = cue(plan, 'hit_sparks');
  const point = (name) => {
    const joint = plan.joints.get(name);
    return motionPoint(plan.motionByName.get(joint.motion), hit.time, joint);
  };
  assert.deepEqual(point('caster_contact'), point('receiver_contact'));
  const after = impactAt(plan, hit.time + 40);
  assert.equal(after.time, hit.time + 40);
  assert.ok(plan.motionByName.get('receiver').holds.find(({ end }) => end > hit.time + 40));
  assert.equal(hit.audio, 'impact');
  const [displaced] = attackTargetPositions(plan.attack, hit.time + 90);
  assert.equal(displaced.current.x - displaced.before.x, 18);
  assert.equal(displaced.current.y - displaced.before.y, -4.5);
});

test('attack timing is carried through exports and can be replaced by the game host', () => {
  const initial = sampleScene(sample, 14, {});
  const payload = serializeRuntime(sample, { scene: initial, inputs: { strength: 45 } });
  assert.equal(payload.version, 3);
  const { attack } = combatSample({ preview_tempo: 'slow' }, { x: 220, y: 100 });
  const plan = planRuntime(payload, { event: { attack } });
  assert.notEqual(plan.parameterValues.strength.value, 45);
  assert.equal(cue(plan, 'charged_sweep').time, attack.release);
  assert.throws(() => sceneFromGameEvent({ attack: { ...attack, recovery: attack.release } }), /timing/);
  assert.throws(() => sceneFromGameEvent({ attack: { ...attack, contacts: [{ at: 12, outcome: 'hit' }] } }), /contact/);
});
