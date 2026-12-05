import assert from 'node:assert/strict';
import test from 'node:test';
import { decodePCM16Wav, mixTimelineAudio } from '../audio.mjs';
import { encodeWav } from '../effect.mjs';
import { parseSpec } from '../spec.mjs';
import { planTimeline } from '../timeline.mjs';

test('cue audio starts at its timeline offset and uses a bounded mix', () => {
  const spec = parseSpec(`effect mix {
    timeline length=1000ms seed=12
    cue at=350ms count=18 audio=bell pitch=480Hz gain=90%
  }`);
  const plan = planTimeline(spec);
  const samples = mixTimelineAudio(plan, 8000);
  assert.equal(samples.length, 8000);
  assert.ok(samples.slice(0, 2800).every((sample) => sample === 0));
  assert.ok(samples.slice(2800, 3200).some((sample) => Math.abs(sample) > 0.6));
  assert.ok(samples.every((sample) => Math.abs(sample) <= 0.900001));
  assert.equal(samples.at(-1), 0);
});

test('round trips PCM and mixes project assets at the requested rate', () => {
  const decoded = decodePCM16Wav(encodeWav(Float32Array.from([0, 0.25, -0.5, 0]), 8000));
  assert.equal(decoded.rate, 8000);
  assert.ok(Math.abs(decoded.samples[2] + 0.5) < 0.00004);
  assert.throws(() => decodePCM16Wav(new ArrayBuffer(44)), /Invalid WAV/);
  const spec = parseSpec(`effect prepared {
    timeline length=400ms
    cue at=10ms audio=sample sample=audio/hit.wav
  }`);
  const mixed = mixTimelineAudio(planTimeline(spec), 16000, new Map([['audio/hit.wav', decoded]]));
  assert.ok(mixed.slice(160, 170).some((value) => value < 0));
});
