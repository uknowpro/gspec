import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { attachmentAt, beamDuelEnvelope, beamDuelPressure, placementScale } from '../runtime/anchor-track.mjs';
import { mixTimelineAudio } from '../runtime/audio.mjs';
import { beamProfile } from '../runtime/beam-path.mjs';
import { cameraAt } from '../runtime/camera.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { beamAt } from '../runtime/fields.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { namedPreset, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { ribbonPoints } from '../runtime/visuals.mjs';
import { energyArenaScene, sampleScene } from '../web/samples.mjs';

const source = await readFile(new URL('../examples/energy_arena.gspec', import.meta.url), 'utf8');
const effect = parseSpec(source);
const scene = sampleScene(effect, 14);
const plan = planTimeline(effect, scene);
const event = (name) => plan.events.find((entry) => entry.name === name);

test('a charge tracks the midpoint of moving hands and its trail follows their shrinking span', () => {
  const charge = event('charge_between_hands');
  const trail = event('paired_charge_trace');
  const before = attachmentAt(plan, charge.anchor, charge.anchorTo, 0);
  const after = attachmentAt(plan, charge.anchor, charge.anchorTo, 395);
  assert.deepEqual([before.x, before.y], [73, 117]);
  assert.deepEqual([after.x, after.y], [102.5, 106.5]);
  assert.ok(placementScale(after.span, charge.anchorSpan) < placementScale(before.span, charge.anchorSpan));
  const points = ribbonPoints(plan, trail, 395);
  assert.equal(points.at(-1).x, after.x);
  assert.equal(points.at(-1).span, after.span);
});

test('a moving beam profile preserves its endpoints and varies its outer width along its length and over time', () => {
  const beam = event('left_duel_beam');
  const { from, to } = beamAt(plan, beam, 1080);
  const first = beamProfile(from, to, beam, 0.35, 28);
  const later = beamProfile(from, to, beam, 0.52, 28);
  assert.ok(first.at(-1).radius > first[0].radius);
  assert.deepEqual([first[0].x, first[0].y, first.at(-1).x, first.at(-1).y], [from.x, from.y, to.x, to.y]);
  assert.notEqual(first[Math.floor(first.length / 2)].radius, later[Math.floor(later.length / 2)].radius);
  assert.deepEqual(first, beamProfile(from, to, beam, 0.35, 28));
});

test('the pressure rings follow traveled distance rather than a constant emission count', () => {
  for (const name of ['duel_pressure', 'duel_sparks', 'falling_pressure', 'falling_sparks']) {
    const emitted = plan.events.filter((entry) => entry.name === name);
    assert.ok(emitted.length > 1 && emitted.length < 55);
    for (let i = 1; i < emitted.length; i++) {
      assert.ok(emitted[i].time > emitted[i - 1].time);
      assert.notDeepEqual([emitted[i].x, emitted[i].y], [emitted[i - 1].x, emitted[i - 1].y]);
    }
  }
});

test('beam endpoints use live tracks while camera motion and delayed animated reflections are independent', () => {
  const left = event('left_duel_beam'), right = event('right_duel_beam');
  const earlier = beamAt(plan, left, 930), later = beamAt(plan, left, 1180);
  assert.notDeepEqual(earlier.to, later.to);
  assert.deepEqual(later.to, beamAt(plan, right, 1180).to);
  assert.notEqual(cameraAt(plan, 930).x, cameraAt(plan, 1180).x);
  const reflector = event('moving_reflector');
  const delayed = beamAt(plan, reflector, 1450);
  const direct = beamAt(plan, { ...reflector, beamResponse: 0 }, 1450);
  assert.ok(delayed.contacts[0].reflected && direct.contacts[0].reflected);
  assert.notEqual(delayed.contacts[0].point.x, direct.contacts[0].point.x);
});

test('host contact markers and an explicitly moved duel point are available to engine playback', () => {
  const host = energyArenaScene();
  host.beamDuel.samples[2].point = { x: 205, y: 88 };
  const playback = planEngineEvent(serializeRuntime(effect, { scene }), { event: host, sampleAtMs: 1135 });
  const left = playback.optics.find(({ name }) => name === 'left_duel_beam');
  const right = playback.optics.find(({ name }) => name === 'right_duel_beam');
  assert.deepEqual(left.to, { x: 205, y: 88 });
  assert.deepEqual(right.to, left.to);
  assert.equal(playback.beamDuel.samples[2].x, 205);
  assert.ok(left.widthProfile.length >= 3);
  assert.equal(beamDuelPressure(plan.beamDuel, 1135), 135 / 140);
  for (const { name, at, point } of host.beamHits) {
    assert.ok(playback.markers.some((marker) => marker.name === name && marker.timeMs === at));
    assert.ok(playback.events.some((cue) => cue.beamHit === name && cue.x === point.x && cue.y === point.y));
  }
  assert.throws(() => sceneFromGameEvent({ ...host, anchorTracks: { hand: [{ at: 50, x: 0, y: 0 }, { at: 45, x: 0, y: 0 }] } }), /time/);
});

test('duel visuals and the audio bed fade inside the same game-supplied end window', () => {
  const { stop, end } = plan.beamDuel;
  assert.equal(beamDuelEnvelope(plan.beamDuel, stop), 1);
  assert.equal(beamDuelEnvelope(plan.beamDuel, (stop + end) / 2), 0.5);
  const tone = { ...event('duel_tone'), pitch: 220, gain: 0.19 };
  const mixed = mixTimelineAudio({ ...plan, events: [tone] }, 8000);
  const full = mixTimelineAudio({ ...plan, events: [{ ...tone, duelFadeStart: undefined }] }, 8000);
  const peak = (samples, at) => Math.max(...samples.slice(at * 8, at * 8 + 96).map(Math.abs));
  assert.ok(peak(full, 1560) > 0);
  assert.ok(peak(mixed, 1560) < peak(full, 1560) * 0.65);
  assert.equal(peak(mixed, end), 0);
});

test('the large orb keeps a ground reference and commits the correct landing sequence across presets', () => {
  for (const preset of ['short_duel', 'arena_overload']) {
    const resolved = namedPreset(effect, preset);
    const variant = planTimeline(effect, scene, resolved.inputs);
    const landing = variant.markers.find(({ name }) => name === 'land').timeMs;
    const cues = new Map(variant.events.map((cue) => [cue.name, cue]));
    assert.ok(cues.get('ground_projection').y > cues.get('orb_mass').y);
    assert.equal(cues.get('orb_mass').size, resolved.inputs.orb_size);
    assert.equal(cues.get('landing_shock').time, landing);
    assert.equal(cues.get('upward_debris').time, landing);
    assert.equal(cues.get('distant_rumble').time, landing + 152);
    assert.ok(cues.has('first_charge_fire') && cues.has('short_volley') && cues.has('left_duel_beam'));
  }
});
