import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { demoCue, demoFrame, demoPhase, demoPlacement, demoSettings } from '../runtime/demo-character.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite, resolveSpriteEdit, spriteClipTag } from '../runtime/sprites.mjs';
import { atlasPageNames, atlasStates, combineAtlasDocuments, readFrameAtlas } from '../web/atlas-import.mjs';
import { sampleScene } from '../web/samples.mjs';
import { spriteFileSelection, validateSpritePackage } from '../web/sprite-project.mjs';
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
  const names = ['storm-summoner', 'shield-knight', 'star-ranger', 'forest-courier', 'frost-weaver', 'orbit-drone'];
  for (const name of names) {
    const path = `sprite-samples/${name}.sprite.json`;
    const pack = validateSpritePackage(JSON.parse(readFileSync(new URL('../' + path, import.meta.url))));
    assert.deepEqual(pack.clip.frames.map(({ id }) => id), ['idle', 'charge', 'action', 'recovery'], path);
    assert(pack.clip.frames.every(({ anchors, pivot }) => anchors.foot[0] === pivot[0] && anchors.foot[1] === pivot[1]), path);
    if (pack.origin?.format === 'ImageGen') {
      assert.equal(pack.images.length, 1);
      assert.equal(pack.clip.frames.length, 4);
      assert(pack.clip.frames.every(({ anchors, width, height }) => Object.values(anchors)
        .every(([x, y]) => x >= 0 && x <= width && y >= 0 && y <= height)));
    }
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
  const steps = (pace) => planTimeline(effect, sampleScene(effect, 9), { pace }).events.filter(({ audio }) => audio === 'step');
  const slow = steps(70);
  const fast = steps(140);
  assert.ok(fast.length > slow.length);
  assert.ok(fast[1].time - fast[0].time < slow[1].time - slow[0].time);
  assert.ok(fast[1].x - fast[0].x > slow[1].x - slow[0].x);
  assert.ok([...slow, ...fast].every(({ time }) => time < 1320));
  assert.ok(fast.every(({ stepSpeed }) => stepSpeed === 140));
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
  const rotated = readFrameAtlas({ meta, frames: { move: { ...cell, rotated: true } } }, [page], 'tex', undefined, 24);
  assert.equal(rotated.frames[0].rotation, 'cw');
  assert.deepEqual(rotated.frames[0].pivot, [3, 11]);
  assert.throws(() => readFrameAtlas(aseprite, [page], 'ase', 'gone', 24), /tag/);
});

test('overlapping Aseprite tags share the stored frame and preserve tag order after editing', () => {
  const atlas = {
    meta: { image: 'acts.png', size: { w: 3, h: 1 }, frameTags: [
      { name: 'charge', from: 0, to: 1 }, { name: 'recover', from: 1, to: 2, direction: 'reverse' },
    ] },
    frames: [40, 90, 120].map((duration, x) => ({ filename: `pose${x}`, frame: { x, y: 0, w: 1, h: 1 }, duration })),
  };
  const imported = readFrameAtlas(atlas, [{ width: 3, height: 1 }], 'acts', '', 24);
  const saved = normalizeSprite(JSON.parse(JSON.stringify(imported)));
  assert.equal(saved.pages.length, 1);
  assert.equal(saved.frames.length, 3);
  assert.deepEqual(saved.tags.map(({ frames }) => frames), [[0, 1], [2, 1]]);
  assert.deepEqual(spriteClipTag(saved, 'recover').frames.map(({ id }) => id), ['pose2', 'pose1']);
  const edited = resolveSpriteEdit(saved, { frames: [{ source: 2 }, { source: 1, duration: 75 }] });
  const [charge, recover] = edited.tags;
  assert.deepEqual(charge.frames, [1]);
  assert.deepEqual(recover.frames, [0, 1]);
  assert.equal(spriteClipTag(edited, 'charge').duration, 75);
  assert.equal(spriteClipTag(edited, 'recover').duration, 195);
});

test('multipack atlas order follows the JSON page names and reports missing metadata or wrong rotation', () => {
  const frame = (rotated) => ({ filename: 'same', frame: { x: 1, y: 0, w: 4, h: 2 },
    rotated, spriteSourceSize: { x: 0, y: 1, w: 4, h: 2 }, sourceSize: { w: 4, h: 4 }, duration: 42 });
  const json = (image, frames, related) => ({ meta: { image, related_multi_packs: [related], size: { w: 6, h: 4 } }, frames });
  const documents = [{ name: 'atlas-0.json', value: json('last.png', [frame(true)], 'atlas-1.json') },
    { name: 'atlas-1.json', value: json('first.png', { same: frame(false) }, 'atlas-0.json') }];
  assert.throws(() => combineAtlasDocuments(documents.slice(0, 1)), /atlas-1\.json/);
  const value = combineAtlasDocuments(documents);
  assert.deepEqual(atlasPageNames(value), ['last.png', 'first.png']);
  const pages = [{ width: 6, height: 4 }, { width: 6, height: 4 }];
  const clip = readFrameAtlas(value, pages, 'test', undefined, 24);
  assert.deepEqual(clip.frames.map(({ page, id, duration, rotation }) => [page, id, duration, rotation]),
    [[0, 'same', 42, 'cw'], [1, 'same-frame-2', 42, undefined]]);
  assert.throws(() => readFrameAtlas(value, [{ width: 7, height: 4 }, pages[1]], 'test', undefined, 24), /last\.png/);
  value.textures[0].frames[0].rotationDirection = 'upside-down';
  assert.throws(() => readFrameAtlas(value, pages, 'test', undefined, 24), /rotation.*same/);
});

test('sprite file selection describes drop and picker inputs in playback order', () => {
  const files = [{ name: 'Frame 10.png' }, { name: 'Frame 2.PNG' }, { name: 'Walk Pack.sprite.json' }];
  const selection = spriteFileSelection(files);
  assert.deepEqual(selection.ordered.map(({ name }) => name), ['Frame 2.PNG', 'Frame 10.png', 'Walk Pack.sprite.json']);
  assert.equal(selection.name, 'walk_pack');
  assert.equal(selection.images, 2);
  assert.equal(selection.manifests, 1);
  assert.throws(() => spriteFileSelection([{ name: 'clip.wav' }]), /clip\.wav.*PNG, JSON, \.tres or \.yy/);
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
