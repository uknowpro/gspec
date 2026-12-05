import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutFrames, zipFiles } from '../web/export-assets.mjs';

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
