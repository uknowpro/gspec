import assert from 'node:assert/strict';
import test from 'node:test';
import { alphaBounds, buildFingerprint, layoutFrames, packAtlas, zipFiles } from '../web/export-assets.mjs';
import { decodeWav } from '../runtime/audio.mjs';
import { encodeWav } from '../runtime/effect.mjs';
import { planEngineEvent, planEngineJSON } from '../runtime/engine-plan.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';

test('modes preserve frame timing and keep pages within texture limits', () => {
  const settings = { name: 'impact', width: 512, height: 224, fps: 12, duration: 1.1, pivot: { x: 80, y: 60 } };
  const strip = layoutFrames({ ...settings, mode: 'strip' });
  assert.deepEqual(strip.pages.map(({ file }) => file), ['impact-01_strip8.png', 'impact-02_strip6.png']);
  assert.equal(strip.frames.length, 14);
  assert.equal(strip.frames[8].x, 0);
  assert.equal(strip.frames[8].timeMs, 666.667);
  assert.ok(Math.abs(strip.frames.reduce((sum, frame) => sum + frame.durationMs, 0) - 1100) < 0.01);
  const frames = layoutFrames({ ...settings, mode: 'frames' });
  assert.equal(frames.pages.length, 14);
  assert.ok(frames.frames.every(({ x, y }) => x === 0 && y === 0));
});

test('variable-time atlases pack sorted rectangles without changing chronological frame order', () => {
  const layout = layoutFrames({ name: 'sample', width: 192, height: 128, fps: 30, duration: 1,
    mode: 'atlas', padding: 3, alphaThreshold: 7, frameTimesMs: [0, 45, 210, 405, 875] });
  assert.equal(layout.version, 2);
  assert.deepEqual(layout.frames.map(({ durationMs }) => durationMs), [45, 165, 195, 470, 125]);
  const frames = layout.frames.map((frame, i) => ({ ...frame, width: 31 + i * 11, height: 12 + i * 9 }));
  const pages = packAtlas('sample', frames, 3, 128);
  assert.equal(pages.reduce((sum, page) => sum + page.frameCount, 0), 5);
  assert.ok(pages.every(({ width, height }) => width <= 128 && height <= 128));
  for (const { frames: page } of pages) for (const [index, first] of page.entries()) for (const second of page.slice(index + 1)) {
    assert.ok(first.x + first.width + 6 <= second.x || second.x + second.width + 6 <= first.x ||
      first.y + first.height + 6 <= second.y || second.y + second.height + 6 <= first.y);
  }
  assert.deepEqual(frames.map(({ timeMs }) => timeMs), [0, 45, 210, 405, 875]);
});

test('PCM24 and float32 preserve signed waveform values and odd PCM24 data is padded', () => {
  const samples = new Float32Array([-1, -0.12356, 0.67, 0, 1]);
  for (const format of ['pcm16', 'pcm24', 'float32']) {
    const waveform = encodeWav(samples, 16000, undefined, format);
    const actual = decodeWav(waveform);
    assert.ok(actual.samples.every((value, index) => Math.abs(value - samples[index]) < 1e-4));
    assert.equal(new DataView(waveform).getUint32(4, true), waveform.byteLength - 8);
    assert.equal(waveform.byteLength % 2, 0);
  }
});

test('the engine JSON planner places live inputs and markers through the same runtime', () => {
  const effect = parseSpec(`effect engine {
    timeline length=900ms
    marker name=touch at=230ms
    cue name=contact at=0ms sync=@touch target=impact visual=ring audio=impact delay=10ms
  }`);
  const payload = serializeRuntime(effect);
  const options = { event: { impact: { x: 123, y: 98 } } };
  const plan = planEngineEvent(payload, options);
  assert.deepEqual(plan.markers, [{ name: 'touch', timeMs: 230 }]);
  assert.equal(plan.events[0].audioAtMs, 240);
  assert.equal(plan.events[0].x, 123);
  assert.deepEqual(JSON.parse(planEngineJSON(JSON.stringify(payload), JSON.stringify(options))), plan);
  assert.ok(JSON.parse(planEngineJSON('{}')).error);
});

test('creates a ZIP with a valid CRC and central directory', async () => {
  const content = new TextEncoder().encode('123456789');
  const bytes = await zipFiles([{ name: 'frame.png', bytes: content }]).arrayBuffer();
  const archive = new DataView(bytes);
  assert.equal(archive.getUint32(0, true), 0x04034b50);
  assert.equal(archive.getUint32(14, true), 0xcbf43926);
  const end = bytes.byteLength - 22;
  assert.equal(archive.getUint16(end + 10, true), 1);
  assert.equal(archive.getUint32(archive.getUint32(end + 16, true), true), 0x02014b50);
});

test('trims by visible alpha while preserving a valid empty cel', () => {
  const rgba = new Uint8Array(8 * 6 * 4);
  rgba[(2 * 8 + 6) * 4 + 3] = 255;
  rgba[(4 * 8 + 4) * 4 + 3] = 1;
  assert.deepEqual(alphaBounds(rgba, 8, 6), { offsetX: 4, offsetY: 2, width: 3, height: 3 });
  assert.deepEqual(alphaBounds(new Uint8Array(16), 2, 2), { offsetX: 0, offsetY: 0, width: 1, height: 1 });
});

test('incremental fingerprints track source and media content', async () => {
  const picture = { name: 'media/image.png', bytes: Uint8Array.of(1, 3) };
  const sound = { name: 'media/sound.wav', bytes: Uint8Array.of(6, 9) };
  const revision = { source: 'original', renderer: 'same' };
  const digest = await buildFingerprint(revision, [picture, sound]);
  assert.equal(digest, await buildFingerprint(revision, [sound, picture]));
  assert.equal(digest, await buildFingerprint({ renderer: 'same', source: 'original' }, [sound, picture]));
  assert.notEqual(digest, await buildFingerprint({ ...revision, source: 'updated' }, [sound, picture]));
  assert.notEqual(digest, await buildFingerprint(revision, [{ ...sound, bytes: Uint8Array.of(6, 8) }, picture]));
});

test('split runtime bundles keep the seeded schedule of the selected channel', () => {
  const effect = parseSpec(`effect split {
  timeline length=900ms seed=491
  cue name=voice at=20ms audio=frost
  cue name=visual at=220ms visual=ring audio=bell
}`);
  const normal = planRuntime(serializeRuntime(effect));
  const visual = planRuntime(serializeRuntime(effect, { channels: 'visual' }));
  const audio = planRuntime(serializeRuntime(effect, { channels: 'audio' }));
  assert.equal(visual.events[0].seed, normal.events[1].seed);
  assert.equal(visual.events[0].audio, 'none');
  assert.deepEqual(audio.events.map(({ seed }) => seed), normal.events.map(({ seed }) => seed));
  assert.equal(audio.visualEvents.length, 0);
});
