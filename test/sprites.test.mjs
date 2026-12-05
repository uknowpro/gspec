import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSprite } from '../sprites.mjs';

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
