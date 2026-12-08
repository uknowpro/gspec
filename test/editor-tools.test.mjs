import assert from 'node:assert/strict';
import test from 'node:test';
import { completionAt, diagnosticEndColumn, editSelectedCues, moveSharedMarkers, offsetAt, setFirstColor, snapPlayhead, spriteReferenceAt, stepFrame, writeStatementSetting } from '../web/editor-tools.mjs';
import { cueFields, parseSpec } from '../runtime/spec.mjs';
import { alignComparisonAudio } from '../web/comparison.mjs';
import { referenceFrameAt, referenceFrameTimes } from '../web/reference-video.mjs';

test('locates diagnostic columns and completes command positions', () => {
  assert.equal(offsetAt('effect x {\n  cue at=0ms\n}', 2, 7), 17);
  assert.deepEqual(completionAt('  ti', 4), { start: 2, end: 4, value: 'timeline ' });
  assert.equal(completionAt('  cue shape=ti', 14), null);
  const cast = 'effect patrol {\n  scene field {\n    cast guide {\n      sceneRole = al';
  assert.deepEqual(completionAt(cast, cast.length), { start: cast.length - 2, end: cast.length, value: 'ally' });
});

test('a cast reference opens its exact project-relative sprite and ignores surrounding text', () => {
  const source = 'effect patrol {\n  scene trail {\n    cast guide {\n      character = "sprites/guide.sprite.json"\n    }\n  }\n}';
  assert.equal(spriteReferenceAt(source, source.indexOf('sprites/guide') + 11), 'sprites/guide.sprite.json');
  assert.equal(spriteReferenceAt(source, source.indexOf('character')), undefined);
});

test('completes sibling blocks and leaves collection, string and comment content intact', () => {
  const source = 'effect wind {\n  cue brief {\n    timing {\n      at = 0ms\n    }\n    placeX\n  }\n}';
  const cursor = source.indexOf('placeX') + 5;
  const suggestion = completionAt(source, cursor);
  assert.equal(suggestion.value, 'placement ');
  assert.equal(source.slice(suggestion.start, suggestion.end), 'placeX');
  for (const partial of [
    'effect wind {\n  // tim',
    'effect wind {\n  # tim',
    'effect wind {\n  caption {\n    text = "tim',
    'effect wind {\n  caption {\n    text = """\n    tim',
    'effect wind {\n  input aim {\n    default = [\n    tim',
  ]) assert.equal(completionAt(partial, partial.length), null);
});

test('selects the exact diagnostic token or explicit collection range', () => {
  const source = 'effect storm {\r\n\tchoices = [🌨️, invalid text]\r\n}';
  const line = 2;
  const column = source.split('\r\n')[line - 1].indexOf('invalid') + 1;
  const start = offsetAt(source, line, column);
  const selection = (error) => source.slice(start, offsetAt(source, line, diagnosticEndColumn(source, error)));
  assert.equal(selection({ line, column }), 'invalid');
  assert.equal(selection({ line, column, endColumn: column + 'invalid text'.length }), 'invalid text');
  assert.equal(source[offsetAt(source, line, Infinity)], '\r');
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
  assert.equal(snapPlayhead(0.5, 2, { frame: true, markerTimes: [0.51], audioTimes: [0.49] }), 0.51);
  assert.equal(snapPlayhead(0.5, 2, { markerTimes: [0.51, 0.49] }), 0.49);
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

test('edits only the selected cue and keeps comments and line endings', () => {
  const source = '  cue name=first at=10ms color=#000000\r\n  cue name=two at=15ms // keep\r\n    color=#FFFFFF\r\n}';
  const changed = writeStatementSetting(source, 2, 'color', '#AABBCC');
  assert.equal(changed, source.replace('#FFFFFF', '#AABBCC'));
  assert.equal(writeStatementSetting(changed, 2, 'gain', '40%'), changed.replace('at=15ms //', 'at=15ms gain=40% //'));
  assert.equal(writeStatementSetting(source, 2, 'gain', 'unexpected field'), source);
});

test('batch timing edits preserve links and shift shared markers once', () => {
  const text = `effect wave {
  timeline length=1000ms
  marker name=contact at=300ms
  cue name=first at=0ms sync=@contact offset=50ms visual=ring
  cue name=second at=0ms sync=@contact audio=force
}`;
  const effect = parseSpec(text);
  const cueTime = cueFields().find(({ key }) => key === 'at');
  const updated = editSelectedCues(text, effect.cues, cueTime, 20, { relative: true });
  assert.deepEqual(parseSpec(updated).cues.map(({ sync, offset }) => [sync, offset]), [['@contact', 70], ['@contact', 20]]);
  const shared = moveSharedMarkers(text, effect, effect.cues, 20);
  assert.equal(shared, text.replace('at=300ms', 'at=320ms'));
  assert.throws(() => moveSharedMarkers(text, { ...effect, flight: { land: '@contact' } }, effect.cues, 20), /착탄/);
});
