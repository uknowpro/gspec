import assert from 'node:assert/strict';
import test from 'node:test';
import { engineCoordinates } from '../runtime/engine-units.mjs';
import { createGSpecAnimationCache, createGSpecPlayer, drawGSpecFrame, loadGSpecAnimation } from '../runtime/web-pack-player.mjs';

test('engine transforms use reflected y and angle together where required', () => {
  const point = { x: 20, y: 60, degrees: 90, milliseconds: 265 };
  assert.deepEqual(engineCoordinates('unity', point, 80), { x: .25, y: -.75, angle: -90, seconds: .265 });
  assert.deepEqual(engineCoordinates('godot', point), { x: 20, y: 60, angle: Math.PI / 2, seconds: .265 });
  assert.deepEqual(engineCoordinates('gamemaker', point), { x: 20, y: 60, angle: -90, seconds: .265 });
  assert.deepEqual(engineCoordinates('web', point), engineCoordinates('godot', point));
});

test('prefetched and competing web players share pages until the final release', async () => {
  let loads = 0;
  let closed = 0;
  const cache = createGSpecAnimationCache({ base: 'https://game.example/', async load(url) {
    loads++;
    return { url, close() { closed++; } };
  } });
  const warm = cache.prefetch('./swing.frames.json');
  const [one, two] = await Promise.all([cache.acquire('swing.frames.json'), cache.acquire('swing.frames.json')]);
  assert.equal(one.animation, two.animation);
  assert.equal(loads, 1);
  warm.release();
  one.release();
  one.release();
  assert.equal(closed, 0);
  two.release();
  await Promise.resolve();
  assert.equal(closed, 1);
  const next = await cache.acquire('swing.frames.json');
  assert.equal(loads, 2);
  next.release();
});

test('browser playback keeps project caches and long-lived resources scoped to their URLs', async () => {
  const opened = new Map();
  const closed = [];
  const cache = createGSpecAnimationCache({ async load(url) {
    opened.set(url, 1 + (opened.get(url) ?? 0));
    return { duration: 100, audioURL: url.replace('spark.frames.json', 'spark.wav'),
      manifest: { loop: true, frames: [{ timeMs: 0 }] }, close: () => closed.push(url) };
  } });
  const a = 'http://127.0.0.1:4131/a/spark.frames.json';
  const b = 'http://127.0.0.1:4132/b/spark.frames.json';
  const projectA = cache.prefetch(a);
  const projectB = await cache.acquire(b);
  let activeAudio = 0;
  for (let cycle = 0; cycle < 200; cycle++) {
    const { animation, release } = await cache.acquire(a);
    assert.notEqual(animation, projectB.animation);
    const player = createGSpecPlayer(animation, { playAudio(url, loop) {
      assert.equal(url, 'http://127.0.0.1:4131/a/spark.wav');
      assert.equal(loop, true);
      activeAudio++;
      return () => activeAudio--;
    } });
    player.start();
    player.advance(15000);
    player.stop();
    release();
    assert.equal(activeAudio, 0);
  }
  assert.deepEqual([...opened], [[a, 1], [b, 1]]);
  projectA.release();
  await Promise.resolve();
  assert.deepEqual(closed, [a]);
  projectB.release();
  await Promise.resolve();
  assert.deepEqual(closed, [a, b]);
});

test('web loader preserves frame durations, trimmed pivots, marker timing, and audio stops', async () => {
  const manifest = { version: 2, pivot: { x: 12, y: 10 }, audio: 'sample.wav',
    frames: [{ timeMs: 0, durationMs: 80, x: 0, y: 0, width: 20, height: 15, file: 'page.png', offsetX: 1, offsetY: 2 },
      { timeMs: 80, durationMs: 130, x: 20, y: 0, width: 16, height: 13, file: 'page.png', offsetX: 2, offsetY: 3 }],
    markers: [{ name: 'start', timeMs: 0 }, { name: 'strike', timeMs: 120 }],
  };
  const requested = [];
  const bitmap = { width: 36, height: 15 };
  const load = (descriptor, options) => loadGSpecAnimation('http://localhost/sample.frames.json', {
    ...options,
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
  await assert.rejects(load({ ...manifest, audio: '../../elsewhere.wav' }, { sharedAudio: true }), /audio path/);
  assert.equal((await load({ ...manifest, audio: '../shared-0123456789ab.wav' }, { sharedAudio: true })).audioURL, 'http://localhost/shared-0123456789ab.wav');
  const looping = await load({ ...manifest, loop: true });
  const markers = [];
  const cycle = createGSpecPlayer(looping, { onMarker: ({ elapsed }) => markers.push(elapsed) });
  cycle.start();
  cycle.advance(420);
  cycle.advance(420);
  assert.deepEqual(markers, [0, 120, 210, 330, 420]);
  assert.equal(cycle.seek(85), looping.manifest.frames[1]);
  assert.equal(cycle.seek(85), looping.manifest.frames[1]);
  assert.equal(cycle.advance(150), looping.manifest.frames[1]);
  assert.deepEqual(markers, [0, 120, 210, 330, 420]);

  let startedAudio = false;
  const silent = await load({ ...manifest, audio: undefined });
  const silentPlayer = createGSpecPlayer(silent, { playAudio() { startedAudio = true; } });
  silentPlayer.start();
  assert.equal(silentPlayer.advance(80), silent.manifest.frames[1]);
  assert.equal(startedAudio, false);
});
