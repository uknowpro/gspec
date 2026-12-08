import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeWav, eventAudioDuration, mixTimelineChannels, synthStageSamples, voicePreviewSamples } from '../runtime/audio.mjs';
import { compareTimbre, soundFingerprint, speakerBand, waveformStats } from '../runtime/audio-processing.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { sampleAttackPlayback } from '../runtime/sample-loop.mjs';
import { grainTexture } from '../runtime/sound-texture.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url));
const effect = parseSpec(read('examples/sound_palette_lab.gspec').toString());
const scene = sampleScene(effect, 6);
const texture = 'examples/media/mineral_grit.wav';
const assets = new Map([[texture, decodeWav(Uint8Array.from(read(texture)).buffer)]]);
const rate = 12000;
const lookup = (plan, name) => plan.events.find((event) => event.name === name);
const plan = planTimeline(effect, scene);
const sample = (name, fields = {}) => voicePreviewSamples({ ...lookup(plan, name), ...fields }, rate, assets, 1500);
const measure = (samples) => soundFingerprint(samples, rate);
const distinct = (a, b, minimum = .1) => assert.ok(compareTimbre(measure(a), measure(b)) > minimum,
  'Band-envelope difference is ' + compareTimbre(measure(a), measure(b)));

test('weapon presets control independent contact, wind and ring, and charge power changes pitch and duration', () => {
  const presets = effect.presets.map(({ inputs }) => lookup(planTimeline(effect, scene, inputs), 'contact'));
  assert.deepEqual(presets.map(({ strikeTone }) => strikeTone), ['thin', 'heavy', 'scrape']);
  for (const [i, preset] of presets.entries()) {
    const stages = ['attack', 'body', 'tail'];
    const output = stages.map((stage) => synthStageSamples({ ...preset, textureSample: undefined }, stage, rate));
    assert.ok(output.every((voice) => waveformStats(voice).rms > .006));
    for (const [index, field] of ['attackLevel', 'bodyLevel', 'tailLevel'].entries()) {
      assert.ok(synthStageSamples({ ...preset, [field]: 0, textureSample: undefined }, stages[index], rate).every((value) => !value));
    }
    if (i) distinct(synthStageSamples(presets[0], 'full', rate, assets), synthStageSamples(preset, 'full', rate, assets), .17);
  }
  assert.ok(sample('deep_charge').length > 2 * sample('short_charge').length);
  distinct(sample('short_charge'), sample('deep_charge'), .15);
});

test('energy has three independent bands and its duel modulation follows the power center', () => {
  distinct(sample('beam_launch'), sample('beam_body'), .25);
  distinct(sample('beam_body'), sample('beam_end'), .25);
  const clash = lookup(plan, 'duel_pressure');
  assert.equal(clash.time, 5050);
  assert.ok(clash.duelSound[1].balance > .5 && clash.duelSound[2].balance < -.4);
  assert.notDeepEqual(sample('duel_pressure'), sample('duel_pressure', { duelMod: 0 }));
  const drift = planRuntime(serializeRuntime(effect), { scene });
  assert.deepEqual(lookup(drift, 'duel_pressure').duelSound, clash.duelSound);
});

test('element models differ in grain rate, spectral shape and width', () => {
  for (const [a, b] of [['burn_flash', 'ember_bed'], ['thin_ice', 'fracture_ice'], ['rain_drop', 'tidal_surge'],
    ['wasteland_wind', 'warm_breeze'], ['acid_vapor', 'dust_shadow']]) distinct(sample(a), sample(b), .12);
  assert.notDeepEqual(sample('burn_flash'), sample('burn_flash', { burstRate: 0 }));
  assert.notDeepEqual(sample('fracture_ice'), sample('fracture_ice', { burstRate: 0 }));
  for (const name of ['wasteland_wind', 'warm_breeze']) {
    const event = { ...lookup(plan, name), time: 0 };
    const { left, right } = mixTimelineChannels({ duration: 1500, events: [event] }, rate);
    assert.ok(right && left.some((value, index) => value !== right[index]));
  }
});

test('near thunder starts early and far thunder has independently timed diffuse returns', () => {
  const close = lookup(plan, 'close_thunder'), far = lookup(plan, 'far_thunder');
  assert.ok(far.delay > close.delay * 10);
  const storm = { ...far, time: 0, delay: 0, stormDirect: 0 };
  const heard = mixTimelineChannels({ duration: 3000, events: [storm] }, rate);
  const off = mixTimelineChannels({ duration: 3000, events: [{ ...storm, stormReflections: 0 }] }, rate);
  const first = heard.left.findIndex((value) => Math.abs(value) > .0001) / rate * 1000;
  assert.ok(first > 140 && first < 300, 'First diffuse return is ' + first + 'ms');
  assert.ok(off.left.every((value) => !value));
  assert.ok(eventAudioDuration(storm) > eventAudioDuration({ ...storm, stormReflections: 0 }) + 500);
});

test('Foley grains use only authored regions, and separate tuning preserves the sample attack', () => {
  const source = { samples: Float32Array.from({ length: 250 }, (_, i) => i >= 20 && i < 40 ? .12 : i >= 160 && i < 180 ? -.22 : 4), rate: 1000 };
  const grains = grainTexture({ seed: 18, textureRegions: [[20, 40], [160, 180]], textureGrain: 24, textureGain: 100,
    textureCurve: [[0, 1], [1, 1]] }, source, 1000);
  const noise = Float32Array.from({ length: 250 }, (_, index) => grains(index, index / 250));
  assert.ok(noise.every((value) => Math.abs(value) < .24));
  assert.ok(noise.some((value) => value > .09) && noise.some((value) => value < -.18));
  const normal = sample('trim_tuned', { tune: 0 });
  const split = sample('trim_tuned');
  assert.deepEqual(normal.slice(0, 420), split.slice(0, 420));
  assert.notDeepEqual(normal.slice(680, 1280), split.slice(680, 1280));
  assert.ok(split.length > normal.length);
  const curve = sampleAttackPlayback({ sampleAttackSpan: 40, sampleAttackTune: -5 }, 1.3);
  for (const time of [.030, .0401, .045, .078]) assert.ok(Math.abs(curve.duration(curve.position(time)) - time) < 1e-9);
});

test('repeated encounters and small-speaker mixes retain measurable cues', () => {
  const repeats = plan.events.filter(({ name }) => name === 'strike_rotation');
  assert.equal(repeats.length, 32);
  const timbres = repeats.map((event) => measure(voicePreviewSamples(event, rate, assets)));
  assert.equal(compareTimbre(timbres[0], timbres[0]), 0);
  assert.ok(timbres.slice(1).some((timbre, i) => compareTimbre(timbres[i], timbre) > .12));
  const strike = speakerBand(sample('contact'), rate);
  const launch = speakerBand(sample('beam_launch'), rate);
  assert.ok(waveformStats(strike).rms > .01 && waveformStats(launch).rms > .003);
  distinct(strike, launch, .18);
});

test('replacing a visual interval leaves its original audio and voice duration intact', () => {
  const base = 'effect proof {\n  timeline length=500ms\n  cue name=hit at=40ms visual=ring audio=blade lifetime=300ms\n';
  const original = planTimeline(parseSpec(base + '}'));
  const changed = planTimeline(parseSpec(base + '  segment cue=hit at=90ms length=140ms sprite=sprite-samples/steel-burst.sprite.json\n}'));
  assert.deepEqual(mixTimelineChannels(original, rate), mixTimelineChannels(changed, rate));
});
