import assert from 'node:assert/strict';
import test from 'node:test';
import { engineCoordinates } from '../runtime/engine-units.mjs';
import { createGSpecPlayer, drawGSpecFrame, loadGSpecAnimation } from '../runtime/web-pack-player.mjs';

test('engine transforms use reflected y and angle together where required', () => {
  const point = { x: 20, y: 60, degrees: 90, milliseconds: 265 };
  assert.deepEqual(engineCoordinates('unity', point, 80), { x: .25, y: -.75, angle: -90, seconds: .265 });
  assert.deepEqual(engineCoordinates('godot', point), { x: 20, y: 60, angle: Math.PI / 2, seconds: .265 });
  assert.deepEqual(engineCoordinates('gamemaker', point), { x: 20, y: 60, angle: -90, seconds: .265 });
  assert.deepEqual(engineCoordinates('web', point), engineCoordinates('godot', point));
});

test('web loader preserves frame durations, trimmed pivots, marker timing, and audio stops', async () => {
  const manifest = { version: 2, pivot: { x: 12, y: 10 }, audio: 'sample.wav',
    frames: [{ timeMs: 0, durationMs: 80, x: 0, y: 0, width: 20, height: 15, file: 'page.png', offsetX: 1, offsetY: 2 },
      { timeMs: 80, durationMs: 130, x: 20, y: 0, width: 16, height: 13, file: 'page.png', offsetX: 2, offsetY: 3 }],
    markers: [{ name: 'start', timeMs: 0 }, { name: 'strike', timeMs: 120 }],
  };
  const requested = [];
  const bitmap = { width: 36, height: 15 };
  const load = (descriptor) => loadGSpecAnimation('http://localhost/sample.frames.json', {
    fetcher: async (url) => {
      requested.push(String(url));
      return { ok: true, url: String(url), json: async () => descriptor, blob: async () => {} };
    },
    decode: async () => bitmap,
  });
  const animation = await load(manifest);
  assert.deepEqual(requested, ['http://localhost/sample.frames.json', 'http://localhost/page.png']);
  const calls = [];
  const context = { drawImage: (...args) => calls.push(args) };
  drawGSpecFrame(context, animation, 125, 25, 45);
  assert.deepEqual(calls[0], [bitmap, 20, 0, 16, 13, 15, 38, 16, 13]);
  const events = [];
  const player = createGSpecPlayer(animation, {
    onMarker: (marker) => events.push(marker.name),
    playAudio: (url) => { events.push(url); return () => events.push('stop audio'); },
    onFinish: () => events.push('finish'),
  });
  player.start();
  player.advance(0);
  player.advance(121);
  player.advance(210);
  assert.deepEqual(events, ['http://localhost/sample.wav', 'start', 'strike', 'stop audio', 'finish']);
  await assert.rejects(load({ ...manifest, audio: '../elsewhere.wav' }), /audio path/);
  const looping = await load({ ...manifest, loop: true });
  const markers = [];
  const cycle = createGSpecPlayer(looping, { onMarker: ({ elapsed }) => markers.push(elapsed) });
  cycle.start();
  cycle.advance(420);
  assert.deepEqual(markers, [0, 120, 210, 330, 420]);
});
