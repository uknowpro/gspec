import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { demoCue, demoFrame, demoPhase, demoPlacement, demoSettings } from '../runtime/demo-character.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { atlasStates, readFrameAtlas } from '../web/atlas-import.mjs';
import { sampleScene } from '../web/samples.mjs';
import { validateSpritePackage } from '../web/sprite-project.mjs';
import { spriteFromUnity } from '../web/unity-inspector.mjs';

test('character preview settings round-trip without merging the two roles', () => {
  const settings = demoSettings({
    caster: { sprite: 'sprites/hero.sprite.json', scale: 999, x: -555, anchor: 'muzzle' },
    target: { sprite: 'none', y: 5, flip: true, anchor: 'wrong' },
  });
  assert.deepEqual(demoSettings(JSON.parse(JSON.stringify(settings))), settings);
  assert.deepEqual(settings.caster, { sprite: 'sprites/hero.sprite.json', scale: 300, x: -240, y: 0, angle: 0, flip: false, anchor: 'muzzle' });
  assert.deepEqual(settings.target, { sprite: 'none', scale: 100, x: 0, y: 5, angle: 0, flip: true, anchor: 'hand' });
  assert.throws(() => demoSettings({ spectator: {} }), /settings/);
  assert.throws(() => demoSettings({ version: 2 }), /settings/);
  assert.equal(demoSettings({ target: { sprite: 'sprites/../hero.sprite.json' } }).target.sprite, '');
});

test('the four phases have stable boundaries and fall back to idle when a pose is missing', () => {
  const result = [0, 200, 699, 700, 879, 880, 1239, 1240].map((time) => demoPhase(time, 700));
  assert.deepEqual(result, ['idle', 'charge', 'charge', 'action', 'action', 'recovery', 'recovery', 'idle']);
  const [idle, charge] = [{}, {}];
  const asset = { clip: { frames: [idle, charge] }, poses: { idle: 0, charge: 1 } };
  assert.equal(demoFrame(asset, 100, 'charge'), charge);
  assert.equal(demoFrame(asset, 750, 'action'), idle);
  const single = { clip: { frames: [idle], duration: 42, playback: 'once' } };
  assert.equal(demoFrame(single, 10000, 'charge'), idle);
});

test('a flipped cropped frame preserves its foot while mirroring the hand', () => {
  const frame = { width: 32, height: 48, pivot: [10, 45], flipX: false,
    anchors: { hand: [21, 14], muzzle: [28, 10] } };
  const { caster, target } = demoSettings({ caster: { x: 2, y: -1, scale: 150 }, target: { flip: true, x: 2, y: -1, scale: 150 } });
  const first = demoPlacement(frame, caster, 100, 120, .5);
  const second = demoPlacement(frame, target, 100, 120, .5);
  assert.deepEqual(first.foot, [102, 119]);
  assert.deepEqual(second.foot, first.foot);
  assert.equal(first.anchors.hand[0] - first.foot[0], second.foot[0] - second.anchors.hand[0]);
  assert.equal(first.anchors.muzzle[1], second.anchors.muzzle[1]);
  const turned = demoPlacement(frame, { ...caster, angle: 90 }, 100, 120, .5);
  assert.deepEqual(turned.foot, first.foot);
  assert.deepEqual(turned.anchors.hand, [102 + 31 * .75, 119 + 11 * .75]);
});

test('built-in character packages share the normal GSpec sprite schema', () => {
  const names = ['storm-summoner', 'shield-knight', 'star-ranger', 'forest-courier'];
  for (const name of names) {
    const path = `sprite-samples/${name}.sprite.json`;
    const pack = validateSpritePackage(JSON.parse(readFileSync(new URL('../' + path, import.meta.url))));
    assert.deepEqual(pack.clip.frames.map(({ id }) => id), ['idle', 'charge', 'action', 'recovery'], path);
    assert(pack.clip.frames.every(({ anchors, pivot }) => anchors.foot[0] === pivot[0] && anchors.foot[1] === pivot[1]), path);
    const effect = parseSpec(['gspec 1', 'effect sprite_demo {', 'timeline length=1s', demoCue(path), '}'].join('\n'));
    assert.equal(effect.cues[0].sprite, path);
  }
});

test('the courier sample plans a route and keeps each footfall with its sound', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/courier_steps.gspec', import.meta.url), 'utf8'));
  const plan = planTimeline(effect, sampleScene(effect, 9));
  const footfalls = plan.events.filter(({ audio }) => audio === 'step');
  assert.equal(footfalls.length, 6);
  assert.equal(footfalls[0].time, 105);
  assert.equal(footfalls[1].time, 315);
  assert.equal(plan.motionByName.get('demo_route').visible, false);
  assert(footfalls.at(-1).x > footfalls[0].x + 90);
});

test('Aseprite array and TexturePacker hash preserve trim, pivots, and frame timing', () => {
  const page = { width: 24, height: 12 };
  const cell = { frame: { x: 0, y: 0, w: 6, h: 9 }, spriteSourceSize: { x: 3, y: 1 }, sourceSize: { w: 12, h: 12 }, duration: 75 };
  const next = { ...cell, frame: { ...cell.frame, x: 6 }, duration: 135 };
  const meta = { image: 'walk.png', size: { w: 24, h: 12 } };
  const aseprite = { meta: { ...meta, frameTags: [{ name: 'move', from: 0, to: 1, direction: 'pingpong_reverse' }],
    slices: [{ name: 'foot', keys: [{ frame: 0, bounds: { x: 1, y: 2 }, pivot: { x: 4, y: 7 } }] }] },
  frames: [{ filename: 'walk 2', ...cell }, { filename: 'walk 10', ...next }] };
  const texturePacker = { meta, frames: { 'walk 2': cell, 'walk 10': next } };
  assert.deepEqual(atlasStates(aseprite), ['move']);
  const fromAseprite = readFrameAtlas(aseprite, [page], 'ase', 'move', 24);
  const fromTexturePacker = readFrameAtlas(texturePacker, [page], 'tex', undefined, 24);
  assert.equal(fromAseprite.playback, 'pingpong');
  assert.deepEqual(fromAseprite.frames.map(({ x, duration, pivot }) => [x, duration, pivot]), [[6, 135, [2, 8]], [0, 75, [2, 8]]]);
  assert.deepEqual(fromTexturePacker.frames.map(({ x, duration, pivot }) => [x, duration, pivot]), [[0, 75, [3, 11]], [6, 135, [3, 11]]]);
  assert.throws(() => readFrameAtlas({ meta, frames: { move: { ...cell, rotated: true } } }, [page], 'tex', undefined, 24), /rotated/);
  assert.throws(() => readFrameAtlas(aseprite, [page], 'ase', 'gone', 24), /tag/);
});

test('Unity converts sprite clips and distinguishes unresolved GUIDs from sub-sprite IDs', () => {
  const texture = { guid: 'one', path: 'Assets/Hero.png', kind: 'sprite', width: 32, height: 24,
    sprites: [{ id: '40', name: 'pose', rect: [8, 5, 16, 15], pivot: [.25, .8] }] };
  const clip = { kind: 'clip', loop: true, lengthMs: 440, sampleRate: 24,
    animation: [{ guid: 'one', id: '40', atMs: 0 }, { guid: 'one', id: '40', atMs: 175 }],
    events: [{ name: 'Footstep', atMs: 190 }] };
  const result = spriteFromUnity(clip, [texture], 'hero');
  assert.equal(result.clip.playback, 'loop');
  assert.deepEqual(result.clip.frames.map(({ duration, pivot }) => [duration, pivot]), [[175, [4, 12]], [265, [4, 12]]]);
  assert.deepEqual(result.clip.markers, [{ name: 'Footstep', frame: 1, offset: 15 }]);
  assert.throws(() => spriteFromUnity(clip, [], 'hero'), /GUID.*one/);
  assert.throws(() => spriteFromUnity({ ...clip, animation: [{ guid: 'one', id: 'absent', atMs: 0 }] }, [texture], 'hero'), /ID absent/);
});
