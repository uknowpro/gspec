import assert from 'node:assert/strict';
import test from 'node:test';
import { completionAt, offsetAt, setFirstColor, stepFrame } from '../editor-tools.mjs';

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
