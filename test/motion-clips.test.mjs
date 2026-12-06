import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { motionFrameAt, motionPoint } from '../runtime/motion.mjs';
import { compileDocument } from '../runtime/pack.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { normalizeSprite, spritePixelDifference } from '../runtime/sprites.mjs';
import { motionExport } from '../web/export-assets.mjs';
import { replaceSpriteSource } from '../web/sprite-project.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const path = 'sprite-samples/survey-walker.sprite.json';
const sprite = JSON.parse(read(path));

test('a staged clip keeps variable durations, repeat exposures, contact markers, and the root path', () => {
  const effect = parseSpec(read('examples/survey_walk.gspec'));
  const payload = serializeRuntime(effect, { spriteClips: { [path]: normalizeSprite(sprite.clip) } });
  const plan = planRuntime(payload);
  assert.deepEqual(plan.markers.map(({ name, timeMs }) => [name, timeMs]), [['left_step', 98], ['right_step', 463]]);
  assert.deepEqual(motionExport(plan).frameTimesMs, [0, 90, 160, 230, 355, 445, 565, 685, 755, 825, 950, 985, 1085]);
  const [walker] = plan.motions;
  assert.equal(motionFrameAt(walker, 154).id, 'reach');
  assert.equal(motionFrameAt(walker, 160).id, 'reach');
  assert.equal(motionFrameAt(walker, 231).id, 'plant');
  assert.equal(motionFrameAt(walker, 985).id, 'stride');
  assert.equal(motionFrameAt(walker, 1090).id, 'settle');
  const stationary = planRuntime(payload, { event: { rootMotion: 'inPlace' } });
  assert.equal(motionExport(stationary).motionClip.rootMode, 'inPlace');
  assert.equal(motionExport(stationary).motionClip.root.at(-1).x, 131);
  const foot = { anchor: 'foot_left', x: 0, y: 0 };
  assert.ok(motionPoint(walker, 850, foot).x - motionPoint(stationary.motions[0], 850, foot).x > 85);
});

test('a motion asset can share a pack with generated sprite layers', () => {
  const pack = compileDocument(read('examples/survey_fixtures.gspec'), read);
  assert.equal(pack.assets.get('survey_walk').kind, 'motion');
  assert.equal(pack.assets.get('vane_check').effect.motionclip.clipPlayback, 'pingpong');
  assert.equal(pack.assets.get('signal_vane').kind, 'sprite');
});

test('repacked cells retain edits by stable ID and the frame comparison reports changed pixels', () => {
  const clip = normalizeSprite(sprite.clip);
  const previous = { ...sprite, clip, edit: { frames: clip.frames.map((_, source) => ({ source, ...(source === 2 && { duration: 147, pivot: [25, 39] }) })) } };
  const incoming = { clip: normalizeSprite({ ...clip, frames: [clip.frames[2], ...clip.frames.slice(0, 2), ...clip.frames.slice(3)] }), images: ['transformed'] };
  const { data, lost } = replaceSpriteSource(previous, incoming);
  assert.equal(lost, 0);
  assert.deepEqual(data.edit.frames[2], { source: 0, duration: 147, pivot: [25, 39] });
  const before = Uint8ClampedArray.of(255, 0, 0, 255, 100, 60, 60, 255);
  const after = Uint8ClampedArray.of(0, 0, 0, 0, 100, 60, 60, 255);
  assert.equal(spritePixelDifference(before, after).changed, 1);
  assert.equal(spritePixelDifference(before, after).visible, 2);
});
