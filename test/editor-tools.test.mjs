import assert from 'node:assert/strict';
import test from 'node:test';
import { completionAt, offsetAt, setFirstColor, stepFrame } from '../web/editor-tools.mjs';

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
import { writeStatementSetting } from '../web/editor-tools.mjs';

test('edits only the selected cue and keeps comments and line endings', () => {
  const source = '  cue name=first at=10ms color=#000000\r\n  cue name=two at=15ms // keep\r\n    color=#FFFFFF\r\n}';
  const changed = writeStatementSetting(source, 2, 'color', '#AABBCC');
  assert.equal(changed, source.replace('#FFFFFF', '#AABBCC'));
  assert.equal(writeStatementSetting(changed, 2, 'gain', '40%'), changed.replace('at=15ms //', 'at=15ms gain=40% //'));
  assert.equal(writeStatementSetting(source, 2, 'gain', 'unexpected field'), source);
});
