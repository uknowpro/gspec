import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { curveAt, formatInputValue, readCurve } from '../runtime/parameters.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { comparePixels, markerDependencies, motionReadout } from '../web/authoring.mjs';
import { retimeCues } from '../web/editor-tools.mjs';

test('retiming preserves marker bindings and handles different curve tangents', async () => {
  const source = await readFile(new URL('../examples/motion_trace_lab.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const change = parseSpec(retimeCues(source, effect.cues.filter(({ folder }) => folder === 'trails'), 0.5, 0, effect.timeline.length));
  assert.equal(change.cues[0].lifetime, 405);
  assert.equal(change.cues[0].sync, '@launch');
  assert.ok(markerDependencies(change).get('launch').includes('cue echo'));
  assert.ok(markerDependencies(change).get('stop').includes('pose runner'));
  assert.equal(formatInputValue(readCurve('0:0:0/1:2:0')), '0:0:0/1:2:0');
  assert.equal(curveAt(readCurve('0:0/1:2'), 0.25), 0.5);
  assert.equal(curveAt(readCurve('0:0:0/1:2:0'), 0.25), 0.3125);
  const measurement = motionReadout(planTimeline(effect), 'runner', 607, { x: 185, y: 100 });
  assert.ok(measurement.offset.x > 90);
  assert.ok(measurement.trails[0].count >= 3 && measurement.trails[0].gap > 14);
});

test('pixel comparison ignores hidden color and measures alpha changes', () => {
  const frame = new Uint8ClampedArray([210, 200, 21, 0, 7, 5, 5, 70, 40, 44, 90, 255]);
  const other = new Uint8ClampedArray([21, 0, 0, 0, 7, 5, 5, 72, 40, 66, 90, 255]);
  const output = new Uint8ClampedArray(frame.length);
  assert.deepEqual(comparePixels(frame, other, output, 3), { changed: 1, count: 3, average: 8 });
  assert.equal(output[11], 255);
  assert.equal(output[8], 255);
});
