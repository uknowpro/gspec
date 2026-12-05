import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSprite, resolveSpriteEdit, spriteFrameAt } from '../runtime/sprites.mjs';
import { readSpriteGenAtlas, readSpriteGenStrip, spriteGenStates } from '../web/sprite-gen.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { replaceSpriteSource } from '../web/sprite-project.mjs';

const onePage = { version: 1, name: 'burst', pages: [{ width: 64, height: 16 }], frames: [
  { page: 0, x: 16, y: 0, width: 16, height: 16, duration: 33 },
  { page: 0, x: 16, y: 0, width: 16, height: 16, duration: 89, pivot: [8, 13] },
], markers: [{ name: 'peak', frame: 1, offset: 6 }] };

test('sprite descriptors keep repeated cells, fractional pivots, and independent timing', () => {
  const clip = normalizeSprite(onePage);
  assert.deepEqual(clip.frames.map(({ x, start }) => [x, start]), [[16, 0], [16, 33]]);
  assert.equal(clip.duration, 122);
  assert.equal(clip.markers[0].time, 39);
  assert.deepEqual(normalizeSprite(clip), clip);
  assert.throws(() => normalizeSprite({ ...onePage, frames: [{ ...onePage.frames[0], x: 55 }] }), /rectangle/);
});

test('sprite-gen strip imports the authored pivot, mode, precise FPS and peak marker', () => {
  const descriptor = { kind: 'lifetime', frames: 6, w: 16, h: 16, delay_ms: 41.67, fps: 24,
    end_frame: 5, loop: false, hold_last: false, blend: 'add', anchor: [5.5, 11], events: [{ frame: 2, name: 'motion_peak' }] };
  const clip = readSpriteGenStrip(descriptor, [{ width: 96, height: 16 }], 'spritegen');
  assert.equal(clip.playback, 'once');
  assert.equal(clip.blend, 'add');
  assert.ok(Math.abs(clip.duration - 250) < 1e-9);
  assert.equal(clip.frames[5].x, 80);
  assert.deepEqual(clip.frames[2].pivot, [5.5, 11]);
  assert.equal(clip.markers[0].time, 2000 / 24);
});

test('selects an atlas row without flattening repeated frames and variable duration', () => {
  const first = { x: 0, y: 0, w: 16, h: 16 };
  const second = { ...first, x: 16 };
  const descriptor = { frame_layout: { sheetWidth: 32, sheetHeight: 16, rows: { idle: [first], attack: [second, first, second] } },
    animation: { rows: { attack: { durations_ms: [40, 110, 52], loop: false } } } };
  assert.deepEqual(spriteGenStates(descriptor), ['idle', 'attack']);
  const clip = readSpriteGenAtlas(descriptor, [{ width: 32, height: 16 }], 'strike', 'attack');
  assert.deepEqual(clip.frames.map(({ x, duration }) => [x, duration]), [[16, 40], [0, 110], [16, 52]]);
  assert.equal(clip.playback, 'once');
});

test('sprite playback selects exact authored cells for once, hold and loop', () => {
  for (const [playback, expected] of [['once', undefined], ['hold', 33], ['loop', 0]]) {
    const clip = normalizeSprite({ ...onePage, playback });
    assert.equal(spriteFrameAt(clip, 33).start, 33);
    assert.equal(spriteFrameAt(clip, 122)?.start, expected);
  }
});

test('sequence edits preserve original metadata and remap inherited markers', () => {
  const original = normalizeSprite(onePage);
  const clip = resolveSpriteEdit(original, { frames: [{ source: 1, duration: 12 }, { source: 0 }, { source: 1 }] });
  assert.deepEqual(clip.frames.map(({ duration }) => duration), [12, 33, 89]);
  assert.deepEqual(clip.markers.map(({ time }) => time), [6, 51]);
  assert.equal(original.frames[1].duration, 89);
});

test('crop translates the source pivot and flip is local to that pivot', () => {
  const original = normalizeSprite(onePage);
  const [frame] = resolveSpriteEdit(original, { frames: [{ source: 1, crop: [3, 7, 9, 8], flipX: true }] }).frames;
  assert.deepEqual([frame.x, frame.y, frame.width, frame.height, frame.pivot, frame.flipX], [19, 7, 9, 8, [5, 6], true]);
  assert.throws(() => resolveSpriteEdit(original, { frames: [{ source: 1, crop: [8, 0, 9, 16] }] }), /crop/);
});

test('staged playback runs an intro, loops the middle, then releases in time for the cue end', () => {
  const clip = normalizeSprite({ ...onePage, playback: 'staged', loopRange: { from: 1, to: 2 }, frames: [0, 1, 2, 3]
    .map((i) => ({ ...onePage.frames[0], x: i * 16, duration: 50 })) });
  assert.deepEqual([0, 50, 100, 150, 190, 249, 250, 299].map((time) => spriteFrameAt(clip, time, 300).x), [0, 16, 32, 16, 16, 32, 48, 48]);
});

test('sprite markers schedule audio, visuals, and impact holds in exported runtimes', () => {
  const path = 'sprites/burst.sprite.json';
  const clip = resolveSpriteEdit(normalizeSprite(onePage), { frames: [{ source: 1, markers: [{ name: 'contact', offset: 8 }] }, { source: 0 }] });
  const effect = parseSpec(`effect linked {
    timeline length=880ms
    cue name=burst at=20ms visual=sprite sprite=${path}
    cue at=80ms sync=burst.contact audio=bell visual=ring
    impact at=80ms sync=burst.contact hold=12ms
  }`);
  const packageData = serializeRuntime(effect, { spriteClips: { [path]: clip } });
  const plan = planRuntime(JSON.parse(JSON.stringify(packageData)));
  assert.equal(plan.events[1].time, 28);
  assert.equal(plan.impacts[0].at, 28);
  assert.equal(planRuntime(serializeRuntime(effect)).events[1].time, 80);
});

test('reimport keeps valid edits and reports source frames it cannot match', () => {
  const clip = normalizeSprite(onePage);
  const before = { clip, images: ['old'], edit: { frames: [{ source: 1, duration: 40, pivot: [3, 9], layer: -2 }] } };
  const same = replaceSpriteSource(before, { clip, images: ['fresh'] });
  assert.deepEqual(same.data.edit, before.edit);
  const [frame] = resolveSpriteEdit(clip, same.data.edit).frames;
  assert.equal(frame.layer, -2);
  assert.throws(() => resolveSpriteEdit(clip, { frames: [{ source: 0, layer: 1.5 }] }), /layer offset/);
  const next = normalizeSprite({ ...onePage, markers: [], frames: [{ ...onePage.frames[0], x: 0 }] });
  const different = replaceSpriteSource(before, { clip: next, images: ['fresh'] });
  assert.equal(different.lost, 1);
  assert.deepEqual(different.data.edit.frames, [{ source: 0 }]);
});
