import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { effectField, parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { projectPreviewPoint, unprojectPreviewPoint } from '../web/authoring.mjs';
import { editSelectedCues } from '../web/editor-tools.mjs';
import { comparisonRows, defaultEditorKeys, dragSettings, previewInterval, reconcileSource, shortcutChord, sourceFix, validateEditorKeys } from '../web/editor-workspace.mjs';
import { sampleScene } from '../web/samples.mjs';
import { handleDelta, sceneHandles } from '../web/stage-controls.mjs';

const source = readFileSync(new URL('../examples/editor_rehearsal.gspec', import.meta.url), 'utf8');
const effect = parseSpec(source);
const scene = sampleScene(effect, 6);
const plan = planTimeline(effect, scene);

test('preview handles open the right symbol and a two-axis drag retains a source binding', () => {
  const handles = sceneHandles(effect.cues, plan, 700, 0, effect.joints);
  const grip = handles.find(({ name }) => name === 'grip_origin');
  assert.match(source.split('\n')[grip.line - 1], /joint "grip_origin"/);
  assert.ok(handles.some(({ field, name }) => field === 'domain' && name === 'workshop'));
  const change = handleDelta(grip, grip.point, { x: grip.point.x + 6, y: grip.point.y - 5 }, grip.resolved);
  const patch = dragSettings(source, grip.row, change, effect.inputs);
  assert.deepEqual(patch.inputs, { grip: 26 });
  const edited = parseSpec(patch.text);
  assert.equal(edited.inputs.grip.default, 26);
  assert.equal(edited.joints.find(({ name }) => name === 'grip_origin').x, '$grip');
  assert.equal(edited.joints.find(({ name }) => name === 'grip_origin').y, -25);
});

test('a camera transform round-trips handle positions during a shared view', () => {
  const camera = { strength: 0.7, scale: 1.24, key: { x: 12, y: -14, angle: 27 } };
  const point = { x: 139, y: 106 };
  const reversed = unprojectPreviewPoint(projectPreviewPoint(point, plan, camera), plan, camera);
  assert.ok(Math.hypot(reversed.x - point.x, reversed.y - point.y) < 1e-8);
});

test('ratio changes preserve selected cue size proportions and comparison marks changed keys only', () => {
  const rows = effect.cues.filter(({ name }) => name === 'charge_halo' || name === 'contact_ring');
  const scaled = parseSpec(editSelectedCues(source, rows, effectField('size'), 125, { ratio: true }));
  const after = scaled.cues.filter(({ name }) => rows.some((row) => row.name === name));
  assert.equal(after[0].size / after[1].size, rows[0].size / rows[1].size);
  const differences = comparisonRows(plan, planTimeline(effect, scene, { charge_span: 130 }));
  assert.deepEqual([...differences], [[effect.cues.findIndex(({ name }) => name === 'charge_halo'), 'keys']]);
});

test('shortcuts reject collisions and preview intervals preserve context at document edges', () => {
  assert.throws(() => validateEditorKeys({ ...defaultEditorKeys, export: defaultEditorKeys.position }), /여러 작업/);
  assert.equal(shortcutChord({ key: 'e', altKey: true, shiftKey: true }), 'Alt+Shift+E');
  assert.deepEqual(previewInterval(.06, .7, .12, 1), { lo: 0, hi: .82 });
  assert.deepEqual(previewInterval(.3, .98, .1, 1), { lo: .19999999999999998, hi: 1 });
});

test('a suggestion changes exactly the selected field', () => {
  const incorrect = source.replace('thickness', 'thicknes');
  assert.throws(() => parseSpec(incorrect));
  let patch;
  try { parseSpec(incorrect); } catch (error) { patch = sourceFix(incorrect, error); }
  assert.equal(patch.after, 'thickness');
  assert.equal(incorrect.slice(0, patch.start) + patch.after + incorrect.slice(patch.end), source);
});

test('three-way editing merges disjoint fields and keeps explicit conflict choices', () => {
  const recipe = (size, color, time) => `effect work {\n  timeline length=1000ms\n  cue name=hit at=${time}ms visual=ring size=${size}px color=${color}\n}`;
  const base = recipe(24, '#AA2244', 120);
  const draft = recipe(32, '#BB3355', 120);
  const disk = recipe(24, '#CC4466', 180);
  const review = reconcileSource(base, draft, disk);
  const conflict = review.edits.find(({ conflict }) => conflict);
  assert.match(conflict.id, /color/);
  assert.ok(review.unresolved);
  const merged = reconcileSource(base, draft, disk, new Map([[conflict.id, 'draft']]));
  assert.equal(merged.text, recipe(32, '#BB3355', 180));
  assert.equal(merged.unresolved, false);
  assert.deepEqual(reconcileSource(base, base, disk), { text: disk, edits: [] });
});
