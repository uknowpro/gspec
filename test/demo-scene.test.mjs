import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseSpec } from '../runtime/spec.mjs';
import { formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { alignedDemoPlacement, demoGroundPoint, demoSlot } from '../runtime/demo-character.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { appendDemoScene, editDemoCast } from '../web/demo-scene-source.mjs';
import { buildGuide, buildTrace } from '../web/build-provenance.mjs';

const patrol = readFileSync(new URL('../examples/patrol_scene.gspec', import.meta.url), 'utf8');
const plain = readFileSync(new URL('../examples/courier_steps.gspec', import.meta.url), 'utf8');
const shape = ({ demoScenes }) => demoScenes?.map(({ line, cast, ...scene }) => ({ ...scene, cast: cast.map(({ line, ...member }) => member) }));

test('preview anchor binding handles pose drift, grounded shadows and a missing named point', () => {
  const frame = { width: 20, height: 30, pivot: [10, 30], flipX: false, anchors: { foot: [10, 30], hand: [20, 16] } };
  const gesture = { ...frame, anchors: { ...frame.anchors, hand: [12, 10] } };
  const base = { ...demoSlot(), align: 'anchor', elevation: 8 };
  const live = alignedDemoPlacement(gesture, base, 50, 60, 1);
  assert.deepEqual(live.anchors.hand, [50, 60]);
  const fixed = alignedDemoPlacement(gesture, { ...base, referenceFrame: frame }, 50, 60, 1);
  assert.deepEqual(fixed.anchors.hand, [42, 54]);
  assert.deepEqual(fixed.anchors.foot, [40, 74]);
  const airborne = alignedDemoPlacement(frame, { ...base, anchor: 'tool', align: 'foot' }, 50, 60, 1);
  assert.equal(airborne.anchor, 'origin');
  assert.deepEqual(airborne.pixels, [10, 30]);
  assert.deepEqual(airborne.foot, [50, 52]);
  assert.deepEqual(airborne.shadow, [50, 60]);
});

test('a slope rotates the cast about the offset foot while the hand moves freely', () => {
  const asset = { width: 20, height: 30, pivot: [10, 30], anchors: { foot: [10, 30], hand: [20, 16] } };
  const raised = demoGroundPoint([{ x: 20, y: 100 }, { x: 0, y: 80 }], 12);
  assert.deepEqual(raised, { y: 92, angle: 45 });
  const draw = alignedDemoPlacement(asset, { ...demoSlot({ x: 2, y: 3 }), angle: raised.angle }, 10, raised.y, 1);
  assert.deepEqual(draw.anchors.foot, [12, 95]);
  assert.ok(draw.anchors.hand[0] > draw.anchors.foot[0] + 10);
});

test('several scenes retain nested cast, roles and repeatable sprite paths through formatting', () => {
  const scenes = parseSpec(patrol).demoScenes;
  assert.deepEqual(scenes.map(({ name, background, cast }) => [name, background, cast.length]), [['woodland', 'stage', 3], ['silhouettes', 'none', 2]]);
  assert.deepEqual(scenes[0].cast.map(({ role }) => role), ['caster', 'ally', 'target']);
  assert.equal(scenes[0].cast[0].sprite, scenes[0].cast[1].sprite);
  assert.deepEqual(shape(parseSpec(formatEffectBlocks(patrol))), shape(parseSpec(patrol)));
  assert.equal(parseSpec(plain).demoScenes, undefined);
});

test('scene and cast diagnostics identify duplicate labels, unknown role and invalid paths', () => {
  const check = (source, pattern, text) => assert.throws(() => parseSpec(source),
    (error) => pattern.test(error.message) && source.split(/\r?\n/)[error.line - 1].includes(text));
  check(patrol.replace('scene "silhouettes"', 'scene "woodland"'), /Duplicate scene/, 'scene "woodland"');
  check(patrol.replace('cast "spotter"', 'cast "courier"'), /Duplicate cast member/, 'cast "courier"');
  check(patrol.replace('sceneRole = ally', 'sceneRole = pet'), /sceneRole/, 'sceneRole = pet');
  check(patrol.replace('sprite-samples/forest-courier.sprite.json', '../forest-courier.sprite.json'), /project-relative/, '../forest');
  check(patrol.replace(/^ *character = .*forest-courier\.sprite\.json.*$/m, ''), /character 값을/, 'cast "courier"');
});

test('legacy preview placement can become a named scene, then be edited without touching other scenes or effect cues', () => {
  const caster = { sprite: 'sprites/local-actor.sprite.json', scale: 160, x: 23, y: -10, angle: 30, flip: true, anchor: 'muzzle' };
  const written = appendDemoScene(patrol, { caster, target: { sprite: 'none' } }, {});
  const parsed = parseSpec(written.source);
  const [one] = parsed.demoScenes.at(-1).cast;
  for (const [key, value] of Object.entries(caster)) assert.equal(one[key], value);
  const changed = editDemoCast(written.source, 'woodland', { ...parsed.demoScenes[0].cast[1], x: -42, flip: true });
  const updated = parseSpec(changed);
  assert.equal(updated.demoScenes[0].cast[1].x, -42);
  assert.equal(updated.demoScenes[0].cast[1].flip, true);
  assert.deepEqual(shape(updated).slice(1), shape(parsed).slice(1));
  assert.deepEqual(updated.cues.map(({ line, ...cue }) => cue), parsed.cues.map(({ line, ...cue }) => cue));
});

test('build provenance hashes the effect and its preview cast independently', async () => {
  const digests = async (source) => {
    const trace = buildTrace(source, 'file:patrol.gspec', undefined, () => undefined, {}, { effect: parseSpec(source) });
    const [file] = await buildGuide(trace, false);
    return JSON.parse(new TextDecoder().decode(file.bytes)).digests;
  };
  const original = await digests(patrol);
  const item = parseSpec(patrol).demoScenes[0].cast[0];
  const moved = await digests(editDemoCast(patrol, 'woodland', { ...item, x: -45 }));
  const longer = await digests(patrol.replace('1400ms', '1500ms'));
  assert.equal(moved.effect, original.effect);
  assert.notEqual(moved.cast, original.cast);
  assert.notEqual(longer.effect, original.effect);
  assert.equal(longer.cast, original.cast);
});

test('cast values share typed inputs and a field edit retains unrelated bindings', () => {
  const source = patrol.replace('  scene "woodland"', '  input "shared" {\n    default = 110\n    min = 70\n    max = 180\n    unit = %\n  }\n  scene "woodland"')
    .replace('scale     = 120%', 'scale     = input.shared').replace('scale     = 77%', 'scale     = input.shared');
  const cast = planTimeline(parseSpec(source), {}, { shared: 145 }).demoScenes[0].cast;
  assert.deepEqual(cast.slice(0, 2).map(({ scale }) => scale), [145, 145]);
  const edited = editDemoCast(source, 'woodland', { ...cast[0], angle: 7 }, cast[0]);
  assert.match(edited, /scale\s*=\s*input\.shared/);
  assert.equal(planTimeline(parseSpec(edited), {}, { shared: 93 }).demoScenes[0].cast[0].angle, 7);
});
