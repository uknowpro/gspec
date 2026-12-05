import assert from 'node:assert/strict';
import test from 'node:test';
import { cueFields, parseSpec, resolveCueValues } from '../runtime/spec.mjs';

const composed = `gspec 1
effect puzzle {
  input name=combo default=5 min=1 max=16
  timeline length=1000ms seed=42
  cue name=note at=20ms every=100ms count=$combo
    target=line visual=ring audio=bell
    color=#AABBCC size=8px
}`;

test('parses a versioned timeline with input references and defaults', () => {
  const spec = parseSpec(composed);
  assert.equal(spec.version, 1);
  assert.deepEqual(spec.timeline, { length: 1000, seed: 42, loop: false });
  assert.deepEqual(spec.inputs.combo, { default: 5, min: 1, max: 16 });
  assert.equal(spec.cues[0].count, '$combo');
  assert.equal(spec.cues[0].color, '#AABBCC');
  assert.equal(spec.cues[0].lifetime, 280);
  assert.deepEqual(parseSpec(composed.replaceAll('\n', '\r\n')), spec);
});

test('reports the precise setting location', () => {
  assert.throws(() => parseSpec(composed.replace('size=8px', 'size=0px')), { line: 7, column: 24 });
  assert.throws(() => parseSpec(composed.replace('gspec 1', 'gspec 4')), { line: 1 });
  assert.throws(() => parseSpec(composed.replace('$combo', '$missing')), { line: 5 });
  assert.throws(() => parseSpec(composed.replace('20ms', '1000ms')), { line: 5 });
  assert.throws(() => parseSpec(composed.replace('min=1 max=16', 'min=7 max=16')), { line: 3 });
});

test('numeric inputs can drive visual and audio properties with shared bounds', () => {
  const spec = parseSpec(composed.replace('size=8px', 'size=$combo gain=$combo pitch=$combo'));
  const resolved = resolveCueValues(spec.cues[0], { combo: 8 });
  assert.equal(resolved.size, 8);
  assert.equal(resolved.gain, 8);
  assert.equal(resolved.pitch, 20);
  assert.ok(cueFields('audio').some(({ key, unit }) => key === 'pitch' && unit === 'Hz'));
});
