import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decodePCM16Wav, mixTimelineChannels, previewFallbackSound, synthStageSamples } from '../runtime/audio.mjs';
import { audibleEnergy, auditionGain, auditSound, lowBandOverlap } from '../runtime/audio-processing.mjs';
import { audioLandmarks, audioMarkerOffsets, audioOnsets } from '../runtime/quality.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { sampleScene } from '../web/samples.mjs';

const source = await readFile(new URL('../examples/harmonic_workbench.gspec', import.meta.url), 'utf8');
const texture = await readFile(new URL('../examples/media/mineral_grit.wav', import.meta.url));
const assets = new Map([['examples/media/mineral_grit.wav', decodePCM16Wav(texture.buffer.slice(texture.byteOffset, texture.byteOffset + texture.byteLength))]]);
const rate = 24000;

async function samplePlan(name) {
  const source = await readFile(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const runtime = serializeRuntime(effect);
  return (inputs) => planRuntime(runtime, { scene: sampleScene(effect, 15, inputs), inputs });
}

test('lightning stages keep their order and retain an audible distant tail', async () => {
  const plan = await samplePlan('part_lightning_arc');
  const near = plan({ distance: 0 });
  const far = plan({ distance: 385 });
  assert.deepEqual(far.events.map(({ name, time, soundStage }) => [name, time, soundStage]),
    [['leader', 0, 'body'], ['strike', 172, 'attack'], ['roll', 200, 'tail']]);
  const nearMix = mixTimelineChannels(near, rate).left;
  const farMix = mixTimelineChannels(far, rate).left;
  assert.deepEqual(nearMix.slice(0, 200 * rate / 1000), farMix.slice(0, 200 * rate / 1000));
  const soundStart = 200 + 385 / 343 * 1000;
  assert.ok(farMix.slice(400 * rate / 1000, Math.floor(soundStart * rate / 1000)).every((value) => value === 0));
  assert.ok(farMix.slice(Math.ceil(soundStart * rate / 1000)).some((value) => Math.abs(value) > 0.01));
});

test('fireball radius scales impact attack and body while keeping separate mix controls', async () => {
  const plan = await samplePlan('guided_fireball');
  const event = (inputs, name) => plan(inputs).events.find((cue) => cue.name === name);
  const attack = (radius, inputs = {}) => event({ radius, ...inputs }, 'impact_sound');
  const body = (radius, inputs = {}) => event({ radius, ...inputs }, 'impact_roar');
  assert.ok(attack(82).gain > attack(24).gain);
  assert.ok(body(82).gain > body(24).gain);
  assert.ok(body(82).lifetime > body(24).lifetime);
  assert.equal(attack(82).lifetime, attack(24).lifetime);
  assert.equal(attack(47, { impact_body: 100 }).gain, attack(47).gain);
  assert.equal(body(47, { impact_attack: 0 }).gain, body(47).gain);
  assert.equal(body(47).time, attack(47).time);
});

test('shield blocks and fractures retain material timbre and repeatable pitch variation', async () => {
  const plan = await samplePlan('shield_impact');
  const blocks = plan({ material: 'metal' }).events.filter(({ name }) => name === 'block');
  assert.equal(blocks.length, 3);
  assert.ok(blocks.every((event, index) => !index || event.pitchOffset !== blocks[index - 1].pitchOffset &&
    event.soundTake !== blocks[index - 1].soundTake));
  assert.deepEqual(blocks, plan({ material: 'metal' }).events.filter(({ name }) => name === 'block'));
  const samples = (item, soundMaterial, pitchOffset = 0) =>
    synthStageSamples({ ...item, soundMaterial, pitchOffset }, item.soundStage ?? 'body', rate);
  const fracture = plan({ material: 'metal' }).events.find(({ name }) => name === 'fracture');
  for (const item of [blocks[0], fracture]) {
    const variants = ['metal', 'wood', 'glass'].map((material) => samples(item, material));
    assert.ok(variants.every((data) => !auditSound(data, rate).silent));
    assert.notDeepEqual(variants[0], variants[1]);
    assert.notDeepEqual(variants[1], variants[2]);
    assert.notDeepEqual(variants[0], samples(item, 'metal', 0.9));
  }
});

test('synthesis controls pulse, body, tail, harmonics and grains on separate envelopes', () => {
  const runtime = serializeRuntime(parseSpec(source));
  const plan = planRuntime(runtime);
  const fire = plan.events.find(({ name }) => name === 'combustion');
  const attack = synthStageSamples(fire, 'attack', rate, assets);
  const body = synthStageSamples(fire, 'body', rate, assets);
  const tail = synthStageSamples(fire, 'tail', rate, assets);
  assert.deepEqual([attack.length, body.length, tail.length], [1296, 12720, 21504]);
  assert.ok([attack, body, tail].every((data) => !auditSound(data, rate).silent));
  assert.deepEqual(synthStageSamples(fire, 'attack', rate, new Map()), attack);
  assert.notDeepEqual(synthStageSamples(fire, 'tail', rate, new Map()), tail);
  assert.deepEqual(synthStageSamples(fire, 'tail', rate, assets), tail);
  const shatter = plan.events.find(({ name }) => name === 'fracture');
  assert.notDeepEqual(synthStageSamples({ ...shatter, partials: [] }, 'body', rate, assets), synthStageSamples(shatter, 'body', rate, assets));
  const mix = mixTimelineChannels(plan, rate, assets);
  assert.equal(mix.left.length, 110400);
  assert.ok(auditSound(mix.left, rate).peak > 0.18);
  assert.equal(auditSound(mix.left, rate).clipped, 0);
});

test('voice diagnostics distinguish silence, hard cuts, clipping and high-band energy', () => {
  assert.equal(auditSound(new Float32Array(480), rate).silent, true);
  const samples = Float32Array.from({ length: 480 }, (_, i) => i % 2 ? -1 : 1);
  const report = auditSound(samples, rate);
  assert.equal(report.clipped, samples.length);
  assert.equal(report.sharpStart, true);
  assert.equal(report.sharpEnd, true);
  assert.equal(report.bright, true);
  const cut = new Float32Array(480);
  cut[cut.length - 1] = 0.4;
  assert.equal(auditSound(cut, rate).sharpStart, false);
  assert.equal(auditSound(cut, rate).sharpEnd, true);
  const fade = Float32Array.from({ length: 480 }, (_, index) => Math.sin(Math.PI * index / 479) * 0.4);
  assert.equal(auditSound(fade, rate).sharpEnd, false);
});

test('audition level matching, low-band buses and exact audio landmarks retain separate units', () => {
  const low = Float32Array.from({ length: rate / 2 }, (_, i) => Math.sin(i * Math.PI * 2 * 55 / rate) * 0.45);
  const soft = low.map((value) => value * 0.5);
  const gain = auditionGain(low, rate);
  assert.ok(Math.abs(audibleEnergy({ left: low.map((value) => value * gain) }, rate) - 0.08) < 0.001);
  assert.ok(Math.abs(auditionGain(soft, rate) - gain * 2) < 0.001);
  assert.equal(lowBandOverlap(new Map([['fx', { left: low }]]), rate).length, 0);
  const report = lowBandOverlap(new Map([['fx', { left: low }], ['ambience', { left: soft }]]), rate);
  assert.deepEqual(report[0].stems.map(({ name }) => name), ['fx', 'ambience']);
  const impulse = new Float32Array(rate / 2);
  impulse[2400] = 0.25;
  impulse[2401] = 0.55;
  impulse[4800] = 0.2;
  assert.deepEqual(audioLandmarks(impulse), { first: 2400, last: 4800, peak: 2401, amplitude: impulse[2401] });
  assert.deepEqual(audioMarkerOffsets([{ name: 'cast', timeMs: 103 }, { name: 'unused', timeMs: 400 }],
    audioOnsets(impulse, null, rate)), [{ name: 'cast', timeMs: 103, onsetMs: 100, offsetMs: -3 }]);
});

test('optional preview sound fills a visual-only example without changing its export mix', () => {
  const visual = parseSpec('effect silent {\n  timeline length=600ms\n  cue at=120ms visual=ring\n}');
  const plan = planRuntime(serializeRuntime(visual));
  const fallback = previewFallbackSound(plan);
  assert.equal(plan.events[0].audio, 'none');
  assert.equal(fallback.events[0].time, 120);
  assert.ok(mixTimelineChannels(fallback, rate).peak > 0.01);
  assert.equal(mixTimelineChannels(plan, rate).left.length, 0);
  assert.equal(previewFallbackSound({ ...plan, events: [{ ...plan.events[0], audio: 'bell', mute: true }] }), undefined);
});
