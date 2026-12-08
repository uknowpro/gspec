import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decodePCM16Wav, mixTimelineChannels, synthStageSamples } from '../runtime/audio.mjs';
import { auditSound } from '../runtime/audio-processing.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';

const source = await readFile(new URL('../examples/harmonic_workbench.gspec', import.meta.url), 'utf8');
const texture = await readFile(new URL('../examples/media/mineral_grit.wav', import.meta.url));
const assets = new Map([['examples/media/mineral_grit.wav', decodePCM16Wav(texture.buffer.slice(texture.byteOffset, texture.byteOffset + texture.byteLength))]]);
const rate = 24000;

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
