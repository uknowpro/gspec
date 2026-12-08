import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { parsePack } from '../runtime/pack.mjs';
import { readRuntimePack, serializeRuntimePack } from '../runtime/pack-payload.mjs';
import { planPackSequence } from '../runtime/pack-runtime.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite } from '../runtime/sprites.mjs';
import { cueFolders } from '../web/editor-timeline.mjs';
import { editSelectedCues } from '../web/editor-tools.mjs';
import { sampleScene } from '../web/samples.mjs';
import { spriteFromUnity } from '../web/unity-inspector.mjs';

const read = (name) => readFileSync(new URL('../examples/' + name + '.gspec', import.meta.url), 'utf8');

test('frost gate replays nested cue groups, particle contacts and distinct expiry positions', () => {
  const effect = parseSpec(read('frost_gate_workbench'));
  const folders = cueFolders(effect.cues);
  assert.ok(folders.children.get('gate').children.has('residue'));
  const scene = sampleScene(effect, 12);
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect)));
  const first = planRuntime(payload, { scene, preset: 'glacier' });
  const replay = planRuntime(payload, { scene, preset: 'glacier' });
  const hits = first.events.filter(({ name }) => name === 'ice_chip');
  const wisps = first.events.filter(({ name }) => name === 'mist');
  const label = first.events.find(({ name }) => name === 'status');
  assert.equal(payload.version, 3);
  assert.equal(label.text, 'FROZEN');
  assert.equal(label.glyphMotion, 'bounce');
  assert.equal(hits.length, 22);
  assert.equal(wisps.length, 22);
  assert.ok(hits.every(({ time, y }) => time > 810 && time < wisps[0].time && Math.abs(y - (scene.impact.y + 12)) < 1e-8));
  assert.ok(new Set(wisps.map(({ x }) => x)).size > 1);
  assert.deepEqual(first.events, replay.events);
  assert.ok(mixTimelineChannels(first, 8000).peak > 0);
  const moved = editSelectedCues(read('frost_gate_workbench'), effect.cues.filter(({ name }) => ['fracture', 'ice_chip'].includes(name)),
    { key: 'at', min: 0, max: 2600, unit: 'ms' }, 40, { relative: true });
  const shifted = planRuntime(serializeRuntime(parseSpec(moved)), { scene, preset: 'glacier' });
  assert.equal(shifted.events.find(({ name }) => name === 'ice_chip').time, hits[0].time + 40);
  assert.throws(() => parseSpec(read('frost_gate_workbench').replace('  marker "raise"', '  variant name=quiet cue=fracture visual=glow\n  marker "raise"')),
    /earlier particle cue in each variant/);
});

test('wardrobe reuses motion states, hides hair, blocks the off hand and applies directional offsets', () => {
  const effect = parseSpec(read('expedition_wardrobe'));
  const scene = sampleScene(effect, 14);
  const payload = serializeRuntime(effect, { scene });
  const frost = planRuntime(payload, { event: { outfit: 'frost', direction: 180 } });
  const survey = planRuntime(payload, { event: { outfit: 'survey' } });
  const part = (plan, name) => plan.motions.find((motion) => motion.name === name);
  assert.equal(frost.actor.facing, 'w');
  assert.deepEqual(frost.actor.hidden, ['hair']);
  assert.deepEqual(frost.actor.blocked, ['offhand']);
  assert.equal(part(frost, 'hair_strip').hidden, true);
  assert.equal(part(frost, 'lamp').hidden, true);
  assert.equal(part(frost, 'idle').tint, '#8BA9E2');
  assert.equal(part(frost, 'equipment').layer, -3);
  assert.equal(part(frost, 'equipment').viewX, -3);
  assert.equal(part(survey, 'equipment').layer, 4);
  assert.equal(part(survey, 'lamp').hidden, undefined);
  assert.deepEqual(survey.states.map(({ state }) => state), ['idle', 'walk', 'attack', 'idle', 'mounted', 'idle']);
  assert.deepEqual(frost.states, survey.states);
  const clear = planRuntime(payload, { event: { outfit: 'frost', equipment: { mainhand: null } } });
  assert.equal(part(clear, 'lamp').hidden, undefined);
});

test('room runtime resolves live cells to their materials and preserves room geometry on export', () => {
  const pack = parsePack(read('torchtrap_room'));
  const signals = [
    { name: 'footstep', at: 420, data: { cell: [2, 3] } },
    { name: 'footstep', at: 520, data: { cell: [5, 3] } },
    { name: 'footstep', at: 620, data: { cell: [8, 7] } },
  ];
  const payload = serializeRuntimePack(pack);
  const result = planPackSequence(readRuntimePack(JSON.parse(JSON.stringify(payload))), 'vault_patrol', { signals });
  assert.deepEqual([result.world.width, result.world.height], [256, 192]);
  assert.ok(result.world.flightObstacles.some(({ x, y, width }) => !x && !y && width === 256));
  assert.equal(result.room.ramp.length, 5);
  const footsteps = result.instances.filter(({ step }) => step === 'step');
  assert.deepEqual(footsteps.map(({ plan }) => {
    const { x, y, name } = plan.events[0];
    return [x, y, name];
  }), [[80, 112, 'wet'], [176, 112, 'iron']]);
  assert.ok(mixTimelineChannels(footsteps[1].plan, 8000).peak > 0);
  assert.ok(result.markers.some(({ step, name, timeMs }) => step === 'trap' && name === 'strike' && timeMs === 1985));
});

test('Unity sprite conversion preserves exposure gaps, loop and per-frame pivots', () => {
  const texture = { path: 'Assets/Sheet.png', kind: 'sprite', guid: 'sheet', width: 32, height: 24,
    sprites: [{ id: '42', rect: [0, 9, 16, 15], pivot: [.25, .8] }, { id: '43', rect: [16, 0, 16, 24], pivot: [.5, .25] }] };
  const asset = { kind: 'clip', loop: true, lengthMs: 650, sampleRate: 24,
    events: [{ atMs: 220, name: 'Footstep' }, { atMs: 414, name: 'Spark' }, { atMs: 650, name: 'Outside' }],
    animation: [{ atMs: 0, guid: 'sheet', id: '42' }, { atMs: 220, guid: 'sheet', id: '43' }, { atMs: 570, guid: 'sheet', id: '42' }] };
  const { clip, textures } = spriteFromUnity(asset, [texture], 'unity_walk');
  assert.deepEqual(textures, [texture]);
  const result = normalizeSprite(clip);
  assert.equal(result.playback, 'loop');
  assert.deepEqual(result.markers.map(({ name, frame, time }) => [name, frame, time]), [['Footstep', 1, 220], ['Spark', 1, 414]]);
  assert.deepEqual(result.frames.map(({ id, duration, pivot }) => [id, duration, pivot]),
    [['unity-sheet-42-key-0', 220, [4, 12]], ['unity-sheet-43-key-1', 350, [8, 6]], ['unity-sheet-42-key-2', 80, [4, 12]]]);
});
