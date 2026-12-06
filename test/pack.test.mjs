import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compileDocument, isPack, packAsset, packDependencies, packImageRenderer, parsePack, renamePackAsset, resolvePackAsset } from '../runtime/pack.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { planPackSequence } from '../runtime/pack-runtime.mjs';
import { choosePackSound, mixPackSequence, sequenceAudioPlan } from '../runtime/pack-audio.mjs';
import { serializeRuntimePack } from '../runtime/pack-payload.mjs';
import { planEngineEvent, planEngineJSON } from '../runtime/engine-plan.mjs';

const sample = await readFile(new URL('../examples/thunder_kit.gspec', import.meta.url), 'utf8');
const residue = await readFile(new URL('../examples/part_tail_embers.gspec', import.meta.url), 'utf8');
const read = (path) => path === 'examples/part_tail_embers.gspec' ? residue : undefined;
const images = await readFile(new URL('../examples/ember_breath_kit.gspec', import.meta.url), 'utf8');

test('a pack compiles inline and linked assets into independent effect plans', () => {
  assert.ok(isPack(sample));
  assert.deepEqual(packDependencies(sample), ['examples/part_tail_embers.gspec']);
  assert.deepEqual(packDependencies(sample, read), []);
  const pack = compileDocument(sample, read);
  assert.equal(pack.name, 'thunder_kit');
  assert.deepEqual([...pack.assets.keys()], ['warning', 'strike', 'thunder', 'thunder_glass', 'residue']);
  const thunder = planTimeline(packAsset(pack, 'thunder').effect);
  assert.equal(thunder.duration, 1150);
  assert.equal(thunder.visualEvents.length, 0);
  assert.deepEqual(thunder.events.map(({ audio }) => audio), ['lightning', 'thunder']);
  const strike = planTimeline(packAsset(pack, 'strike').effect);
  assert.equal(strike.events[0].time, 15);
  assert.equal(strike.events[0].visual, 'bolt');
  assert.equal(compileDocument(residue).name, 'part_tail_embers');
});

test('pack validation reports source locations and rejects invalid links and names', () => {
  assert.throws(() => parsePack(sample), /Pack asset not found/);
  assert.throws(() => parsePack(sample.replace('"residue"', '"strike"'), read), /Duplicate pack asset: strike/);
  assert.throws(() => parsePack(sample.replace('examples/part_tail_embers.gspec', '../part_tail_embers.gspec'), read), /project-relative/);
  assert.throws(() => parsePack(sample.replace('audio=lightning lifetime', 'visual=glow audio=lightning lifetime'), read), /sound asset/);
  const invalid = sample.replace('size      = derived.radius', 'size      = nope');
  assert.throws(() => parsePack(invalid, read), (error) => error.line === invalid.split('\n').findIndex((row) => row.includes('nope')) + 1);
});

test('shared inputs and named pack presets resolve across assets with local precedence', () => {
  const pack = parsePack(sample, read);
  assert.equal(pack.inputs.intensity.default, 66);
  assert.equal(packAsset(pack, 'thunder').effect.inputs.intensity.default, 75);
  const preset = resolvePackAsset(pack, 'thunder', { preset: 'crystal', inputs: { intensity: 90 } });
  assert.deepEqual(preset.inputs, { intensity: 57 });
  const scene = { origin: { x: 10, y: 120 }, impact: { x: 80, y: 80 } };
  const plan = planPackSequence(pack, 'storm', { scene, preset: 'crystal' });
  const warning = plan.parameterBindings.find(({ step, field }) => step === 'warning' && field === 'size');
  assert.equal(warning.value, 53.8);
  assert.equal(plan.instances.find(({ step }) => step === 'strike').plan.events[0].color, '#E2ABFF');
  assert.equal(plan.instances.find(({ step }) => step === 'rumble').plan.events[0].gain, 0.57);
  assert.throws(() => resolvePackAsset(pack, 'warning', { inputs: { absent: 55 } }), /Unknown pack input/);
});

test('play steps start together or follow named markers and stop with live events', () => {
  const pack = parsePack(sample, read);
  const scene = { origin: { x: 20, y: 60 }, impact: { x: 60, y: 90 } };
  const plan = planPackSequence(pack, 'storm', { scene, signals: [
    { name: 'impact', at: 420, data: { impact: { x: 155, y: 99 }, direction: 31, material: 'stone' } },
    { name: 'cancel', at: 450 },
  ] });
  assert.deepEqual(plan.instances.map(({ asset, at, end }) => [asset, at, end]), [
    ['warning', 0, 360], ['strike', 290, 450], ['thunder', 330, 450], ['residue', 420, 450],
  ]);
  assert.deepEqual(plan.markers.map(({ name, timeMs }) => [name, timeMs]), [['charged', 240], ['contact', 305]]);
  assert.equal(plan.trace.find(({ step }) => step === 'rumble').status, 'stopped');
  const stoppedEarly = planPackSequence(pack, 'storm', { scene, signals: [{ name: 'cancel', at: 200 }] });
  assert.deepEqual(stoppedEarly.instances.map(({ asset }) => asset), ['warning']);
  const stoppedBeforeOffset = planPackSequence(pack, 'storm', { scene, signals: [{ name: 'cancel', at: 256 }] });
  assert.deepEqual(stoppedBeforeOffset.instances.map(({ asset }) => asset), ['warning']);
  assert.throws(() => parsePack(sample.replace('after  = warning.charged', 'after  = rumble.contact'), read), /cycle/);
  assert.throws(() => parsePack(sample.replace('warning.charged', 'warning.missing'), read), /Unknown marker/);
});

test('surface pools filter takes and avoid repeating the last eligible sound', () => {
  const pack = parsePack(sample, read);
  const pool = pack.pools.get('impacts');
  const history = new Map();
  assert.equal(choosePackSound(pool, { material: 'glass', speed: 25, history }).name, 'rolling');
  assert.equal(choosePackSound(pool, { material: 'glass', speed: 195, history }).name, 'glass');
  assert.equal(choosePackSound(pool, { material: 'glass', speed: 195, history }).name, 'rolling');
  const plan = planPackSequence(pack, 'surface_echo', { soundHistory: history, signals: [
    { name: 'impact', at: 110, data: { material: 'glass', impactSpeed: 195 } },
    { name: 'impact', at: 390, data: { material: 'glass', impactSpeed: 195 } },
  ] });
  assert.deepEqual(plan.instances.map(({ take }) => take), ['glass', 'rolling']);
  assert.equal(sequenceAudioPlan(plan).events[0].pitchOffset, -2);
  assert.ok(mixPackSequence(plan, 8000).rms > 0.005);
});

test('global audio bus admission applies across separate sound instances', () => {
  const pack = parsePack(sample.replace('voiceLimit = 8', 'voiceLimit = 1'), read);
  const plan = planPackSequence(pack, 'surface_echo', { signals: [
    { name: 'impact', at: 110, data: { material: 'stone' } },
    { name: 'impact', at: 140, data: { material: 'stone' } },
  ] });
  const mixed = mixPackSequence(plan, 8000, new Map(), { includeStems: true });
  assert.equal(mixed.voices, 1);
  assert.ok(mixed.dropped >= 1);
  assert.ok(mixed.stems.has('thunder__crack'));
});

test('renaming an asset updates its pool, plays, and preset overrides without changing step labels', () => {
  const renamed = renamePackAsset(sample, 'thunder', 'low_roll');
  const pack = parsePack(renamed, read);
  assert.equal(pack.assets.has('thunder'), false);
  assert.equal(pack.pools.get('impacts').takes[0].asset, 'low_roll');
  assert.equal(pack.sequences.get('storm').plays.find(({ name }) => name === 'rumble').asset, 'low_roll');
  assert.equal(pack.presets.get('crystal').overrides.get('low_roll').inputs.intensity, 57);
  assert.throws(() => renamePackAsset(sample, 'thunder', 'strike'), /unique/);
});

test('serialized packs expose isolated assets and live sequences to engine callers', () => {
  const pack = parsePack(sample, read);
  const payload = JSON.parse(JSON.stringify(serializeRuntimePack(pack)));
  const isolated = planEngineEvent(payload, { asset: 'thunder', preset: 'crystal' });
  assert.equal(isolated.durationMs, 1150);
  assert.equal(isolated.events[0].gain, 0.57);
  assert.ok(isolated.events.every(({ visual }) => visual === 'none'));
  const planned = JSON.parse(planEngineJSON(JSON.stringify(payload), JSON.stringify({ sequence: 'storm', signals: [
    { name: 'impact', at: 370, data: { direction: 22, impact: { x: 203, y: 80 } } },
    { name: 'cancel', at: 440 },
  ] })));
  assert.ok(planned.markers.some(({ name }) => name === 'strike.contact'));
  assert.ok(planned.events.some(({ asset, timeMs }) => asset === 'residue' && timeMs === 370));
  assert.ok(planned.events.every(({ timeMs, durationMs }) => timeMs + durationMs <= 440));
});

test('image packs render repeatable source images and share a palette with timed effects', () => {
  assert.deepEqual(packDependencies(images), []);
  const pack = parsePack(images);
  const defaults = packImageRenderer(pack);
  const blue = packImageRenderer(pack, { preset: 'blue_ember' });
  const icon = blue('breath_icon');
  assert.deepEqual(icon.metadata.pivot, { x: 24, y: 24 });
  assert.deepEqual([...icon.pixels.slice(0, 4)], [0, 0, 0, 0]);
  assert.notDeepEqual(icon.pixels, defaults('breath_icon').pixels);
  assert.deepEqual(icon.pixels, packImageRenderer(pack, { preset: 'blue_ember' })('breath_icon').pixels);
  const noise = defaults('cinder_noise');
  for (let y = 0; y < noise.height; y++) {
    const start = y * noise.width * 4;
    assert.deepEqual(noise.pixels.subarray(start, start + 4), noise.pixels.subarray(start + (noise.width - 1) * 4, start + noise.width * 4));
  }
  assert.deepEqual(blue('cast_gauge').metadata.border, { left: 7, top: 6, right: 7, bottom: 6 });
  const cast = planPackSequence(pack, 'cast', { preset: 'blue_ember' });
  assert.ok(cast.instances[0].plan.events.some(({ name, color }) => name === 'jet' && color === '#73CBFF'));
  assert.equal(cast.instances[1].at, 200);
});

test('generated image dependencies follow renames and static images cannot play as cues', () => {
  const renamed = renamePackAsset(images, 'flame_mask', 'heat_texture');
  const pack = parsePack(renamed);
  assert.ok(pack.assets.get('breath_icon').image.layers.some(({ texture }) => texture === 'heat_texture'));
  assert.ok(pack.assets.get('breath').effect.cues.some(({ sprite }) => sprite === 'pack-sprites/heat_texture.sprite.json'));
  assert.throws(() => parsePack(images.replace('asset = breath', 'asset = breath_icon')), /cue-based asset/);
  assert.throws(() => parsePack(images.replace('texture = cinder_noise', 'texture = breath_icon')), /Unknown pack texture/);
  assert.throws(() => parsePack(images.replace('pack-sprites/flame_mask', 'pack-sprites/missing')), /Unknown generated image/);
  assert.throws(() => parsePack(images.replace('7,6,7,6', '7,8,7,8')), /nonempty center/);
});
