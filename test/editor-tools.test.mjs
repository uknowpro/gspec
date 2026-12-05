import assert from 'node:assert/strict';
import test from 'node:test';
import { completionAt, offsetAt, setFirstColor, snapPlayhead, stepFrame } from '../web/editor-tools.mjs';
import { alignComparisonAudio } from '../web/comparison.mjs';
import { referenceFrameAt, referenceFrameTimes } from '../web/reference-video.mjs';

test('locates diagnostic columns and completes command positions', () => {
  assert.equal(offsetAt('effect x {\n  cue at=0ms\n}', 2, 7), 17);
  assert.deepEqual(completionAt('  ti', 4), { start: 2, end: 4, value: 'timeline ' });
  assert.equal(completionAt('  cue shape=ti', 14), null);
});

test('keeps comments and unrelated colors when editing the first effect color', () => {
  const text = '// color=#000000\n  pulse color=#112233\n  cue color=#445566';
  assert.equal(setFirstColor(text, '#FAFAFA'), '// color=#000000\n  pulse color=#FAFAFA\n  cue color=#445566');
  assert.equal(stepFrame(0, -1, 1), 0);
  assert.equal(stepFrame(0.2, 1, 1), 13 / 60);
  assert.equal(stepFrame(1, 1, 1), 1);
});

test('a nearby marker takes precedence over the frame grid while distant seeks use the enabled grid', () => {
  assert.equal(snapPlayhead(0.972, 2, { frame: true, markerTimes: [0.95, 0.99] }), 0.99);
  assert.equal(snapPlayhead(0.74, 2, { frame: true, markerTimes: [0.99] }), 44 / 60);
  assert.equal(snapPlayhead(0.74, 2, { markerTimes: [0.99] }), 0.74);
  assert.equal(snapPlayhead(2.03, 2), 2);
});

test('a variable-rate frame index preserves irregular and fractional presentation times', () => {
  const times = referenceFrameTimes({ frameTimesMs: [12.5, 40, 116.667, 117.2] }, .2);
  assert.deepEqual([0, 12.5, 39, 40, 116.6, 116.667, 117.1, 117.2, 200].map((time) => referenceFrameAt(times, time)),
    [-1, 0, 0, 1, 1, 2, 2, 3, 3]);
  for (const invalid of [[-1], [200], [12, 12], [117, 19], [null], []]) {
    assert.throws(() => referenceFrameTimes({ frameTimesMs: invalid }, .2), /frameTimesMs/);
  }
});

test('comparison audio aligns both channels to the primary playhead and pads the overlap with silence', () => {
  const mix = { left: Float32Array.of(1, 2, 3, 4), right: Float32Array.of(5, 6, 7, 8), voices: 2 };
  const earlier = alignComparisonAudio(mix, .1, .4, 10);
  const later = alignComparisonAudio(mix, -.2, .4, 10);
  assert.deepEqual([...earlier.left], [2, 3, 4, 0]);
  assert.deepEqual([...earlier.right], [6, 7, 8, 0]);
  assert.deepEqual([...later.left], [0, 0, 1, 2]);
  assert.equal(later.voices, 2);
  assert.deepEqual([...mix.left], [1, 2, 3, 4]);
  assert.equal(alignComparisonAudio(mix, 0, .4, 10), mix);
});
import { writeStatementSetting } from '../web/editor-tools.mjs';

test('edits only the selected cue and keeps comments and line endings', () => {
  const source = '  cue name=first at=10ms color=#000000\r\n  cue name=two at=15ms // keep\r\n    color=#FFFFFF\r\n}';
  const changed = writeStatementSetting(source, 2, 'color', '#AABBCC');
  assert.equal(changed, source.replace('#FFFFFF', '#AABBCC'));
  assert.equal(writeStatementSetting(changed, 2, 'gain', '40%'), changed.replace('at=15ms //', 'at=15ms gain=40% //'));
  assert.equal(writeStatementSetting(source, 2, 'gain', 'unexpected field'), source);
});
