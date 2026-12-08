import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSprite } from '../runtime/sprites.mjs';
import { engineSpriteDescriptor } from '../web/engine-sprite-import.mjs';
import { spriteFromUnity } from '../web/unity-inspector.mjs';
import { demoPlacement } from '../runtime/demo-character.mjs';

const godot = '[gd_resource type="SpriteFrames" format=3]\n' +
  '[ext_resource type="Texture2D" path="res://characters/actor.png" id="1_actor"]\n' +
  '[ext_resource type="Texture2D" path="res://characters/shadow.png" id="2_shadow"]\n' +
  '[sub_resource type="AtlasTexture" id="first"]\n' +
  'atlas = ExtResource("1_actor")\nregion = Rect2(16, 0, 16, 32)\nmargin = Rect2(1, 2, 8, 4)\n' +
  '[resource]\nresource_name = "example"\nanimations = Array[Dictionary]([{\n' +
  '"frames": [{"duration": 1.0, "texture": SubResource("first")}, {"duration": 2.5, "texture": ExtResource("2_shadow")}],\n' +
  '"loop": true, "name": &"run", "speed": 10.0,\n' +
  '}, {"frames": [{"duration": 1, "texture": ExtResource("1_actor")}], "loop": false, "name": &"idle ]", "speed": 4}])\n' +
  'resource_local_to_scene = false\n';

test('Godot SpriteFrames retain action names, texture regions, pivot and variable frame time', () => {
  const descriptor = engineSpriteDescriptor('actor.tres', godot);
  assert.deepEqual(descriptor.states, ['run', 'idle ]']);
  const plan = descriptor.plan('run');
  assert.deepEqual(plan.files, ['actor.png', 'shadow.png']);
  const value = plan.clip('actor', [{ width: 48, height: 32 }, { width: 24, height: 24 }]);
  const clip = normalizeSprite(JSON.parse(JSON.stringify(value)));
  assert.equal(clip.playback, 'loop');
  assert.deepEqual(clip.frames.map(({ page, x, y, width, height, pivot, duration }) => [page, x, y, width, height, pivot, duration]),
    [[0, 16, 0, 16, 32, [11, 16], 100], [1, 0, 0, 24, 24, [12, 12], 250]]);
  const idle = descriptor.plan('idle ]');
  assert.equal(idle.origin.animation, 'idle ]');
  assert.equal(idle.clip('actor', [{ width: 48, height: 32 }]).playback, 'hold');
});

test('Godot SpriteFrames diagnose missing files, resource kinds and duplicate PNG names', () => {
  assert.throws(() => engineSpriteDescriptor('actor.tres', godot.replace('2_shadow")}', '3_missing")}')).plan(), /Missing Godot external resource/);
  assert.throws(() => engineSpriteDescriptor('actor.tres', godot.replace('type="AtlasTexture"', 'type="GradientTexture2D"')).plan(), /Unsupported Godot texture type/);
  assert.throws(() => engineSpriteDescriptor('actor.tres', godot.replace('characters/shadow.png', 'other/actor.png')).plan(), /share a PNG name/);
});

test('matching Unity and Godot reference poses have the same crop and world anchors', () => {
  const godotClip = engineSpriteDescriptor('actor.tres', godot.replace('Rect2(16, 0, 16, 32)', 'Rect2(16, 6, 16, 32)'))
    .plan('run').clip('actor', [{ width: 48, height: 64 }, { width: 24, height: 24 }]);
  const sprite = { id: '42', name: 'stance', rect: [16, 64 - (26 + 32), 16, 32], pivot: [11 / 16, 0.5] };
  const texture = { guid: 'reference', path: 'Assets/Actor.png', kind: 'sprite', width: 48, height: 64, sprites: [sprite] };
  const clip = { kind: 'clip', loop: true, lengthMs: 100, sampleRate: 24,
    animation: [{ guid: 'reference', id: '42', atMs: 0 }], events: [] };
  const unityClip = spriteFromUnity(clip, [texture], 'actor').clip;
  const compare = (raw) => {
    const frame = normalizeSprite(raw).frames[0];
    const { x, y, width, height, pivot } = frame;
    const placement = demoPlacement(frame, { anchor: 'hand', x: 0, y: 0, angle: 13, scale: 86, flip: true }, 100, 140, 1);
    return { x, y, width, height, pivot, anchors: placement.anchors };
  };
  assert.equal(compare(godotClip).y, 6);
  assert.deepEqual(compare(godotClip), compare(unityClip));
});

const key = (Id, Key, Length) => ({ Channels: { 0: { Id: { name: Id } } }, Key, Length });
const sequence = { length: 4, playback: 2, playbackSpeed: 6, playbackSpeedType: 0, xorigin: 5, yorigin: 12,
  tracks: [{ resourceType: 'GMSpriteFramesTrack', keyframes: { Keyframes: [key('pose-2', 3, 1), key('pose-10', 0, 3)] } },
    { resourceType: 'GMStringTrack' }] };
const gm = { resourceType: 'GMSprite', frames: [{ name: 'pose-2' }, { name: 'pose-10' }], type: 0, sequence };
const pages = [{ width: 24, height: 24 }, { width: 24, height: 24 }];

test('GameMaker uses sequence key order, frame timing, pingpong and original pixel origin', () => {
  const plan = engineSpriteDescriptor('actor.yy', JSON.stringify(gm).replace(/}}$/, '},}')).plan();
  assert.deepEqual(plan.files, ['pose-10.png', 'pose-2.png']);
  assert.match(plan.origin.notes[0], /Extra GameMaker tracks/);
  const clip = normalizeSprite(JSON.parse(JSON.stringify(plan.clip('actor', pages))));
  assert.equal(clip.playback, 'pingpong');
  assert.deepEqual(clip.frames.map(({ pivot }) => pivot), [[5, 12], [5, 12]]);
  assert.equal(clip.frames[0].duration, 500);
  const room = engineSpriteDescriptor('actor.yy', JSON.stringify({
    ...gm, sequence: { ...sequence, playbackSpeed: 0.5, playbackSpeedType: 1, tracks: [] },
  }), 40).plan();
  assert.deepEqual(room.files, ['pose-2.png', 'pose-10.png']);
  assert.equal(room.clip('actor', pages).frames[0].duration, 50);
});

test('GameMaker warns on unsupported source rigs and sequence gaps', () => {
  assert.throws(() => engineSpriteDescriptor('actor.yy', JSON.stringify({ ...gm, type: 2 })), /Export a raster PNG sequence/);
  assert.throws(() => engineSpriteDescriptor('actor.yy', JSON.stringify({
    ...gm, sequence: { ...sequence, tracks: [{ resourceType: 'GMSpriteFramesTrack', keyframes: { Keyframes: [key('pose-2', 3, 1)] } }] },
  })), /gap/);
});
