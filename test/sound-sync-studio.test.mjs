import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeWav, eventAudioDuration, eventAudioStart, mixTimelineChannels } from '../runtime/audio.mjs';
import { checkAudioContact, detectSampleAttacks, withVoiceCaptions } from '../runtime/audio-sync.mjs';
import { soundMeter, truePeak } from '../runtime/audio-processing.mjs';
import { planClocks } from '../runtime/clocks.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { readSample, sampleWindow } from '../runtime/sample-loop.mjs';
import { roomReflections } from '../runtime/sound-space.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url));
const effect = parseSpec(read('examples/sound_sync_studio.gspec').toString());
const media = ['mineral_grit', 'reservoir_rotor', 'guard-call-en', 'guard-call-es'].map((name) => 'examples/media/' + name + '.wav');
const assets = new Map(media.map((path) => [path, decodeWav(Uint8Array.from(read(path)).buffer)]));
const plan = (variant = 'base', inputs = {}) => planTimeline(effect, sampleScene(effect, 6, inputs), inputs, { variant });
const use = (take, id) => take.events.find(({ name }) => name === id);
const rate = 12000;

test('a detected WAV attack remains on the contact frame across trims', () => {
  const take = plan('external');
  const shot = use(take, 'impact_wav');
  assert.equal(detectSampleAttacks(assets.get(shot.sample).samples, 24000)[0].at, 51.5);
  assert.equal(eventAudioStart(shot, assets, take), 2163.5);
  for (const event of [shot, { ...shot, sampleStart: 28, sampleEnd: 200 }]) {
    const report = checkAudioContact(take, event, 2200, 60, assets);
    assert.equal(report.frame, 132);
    assert.ok(Math.abs(report.errorMs) < 2, JSON.stringify(report));
  }
});

test('earlier pre-roll is clipped at zero without losing the contact', () => {
  const wave = new Float32Array(800);
  wave[310] = 0.7;
  const files = new Map([['hit.wav', { samples: wave, rate }]]);
  const event = { id: '0:0', name: 'hit', audio: 'sample', sample: 'hit.wav', time: 12, lifetime: 200, seed: 1,
    attack: 0, release: 0, sampleContact: 310 * 1000 / rate };
  const rendered = mixTimelineChannels({ duration: 200, events: [event] }, rate, files).left;
  assert.equal(rendered.findIndex((value) => value > .2), 144);
});

test('phase offsets change the loop and release while a canceled channel leaves its separate tail', () => {
  const cancel = plan(), finish = plan('base', { interruption: 'finish' });
  const hum = use(cancel, 'channel_loop');
  const source = assets.get(hum.sample);
  const original = sampleWindow({ ...hum, sampleLoopPhase: 0, sampleExitPhase: 0 }, source);
  const phased = sampleWindow(hum, source);
  const boundary = phased.loopOut - phased.start;
  assert.notEqual(readSample(source.samples, phased, boundary + 5, true), readSample(source.samples, original, boundary + 5, true));
  assert.notEqual(readSample(source.samples, phased, boundary + 5, true, 0, 340), readSample(source.samples, original, boundary + 5, true, 0, 340));
  assert.equal(hum.stateEnd, use(cancel, 'release_residue').time);
  assert.equal(use(finish, 'release_residue').time, 4100);
  assert.equal(use(cancel, 'release_residue').soundStage, 'tail');
});

test('moving walls interpolate with independently attenuated flight gain, bandwidth, and stereo', () => {
  const demo = sampleScene(effect, 6);
  const scene = sceneFromGameEvent(demo);
  const take = planTimeline(effect, scene);
  const voice = use(take, 'outbound');
  const path = voice.audioPath;
  assert.notEqual(path[11].gain, path[11].width);
  assert.ok(path[0].width - path.at(-1).width > .6);
  assert.ok(path[0].cutoff / path.at(-1).cutoff > 3);
  assert.ok(path.slice(1).every((next, i) => Math.abs(next.gain - path[i].gain) < .13));
  const dry = mixTimelineChannels({ ...take, events: [voice] }, rate, assets);
  assert.ok(dry.right && dry.left.some((value, i) => value !== dry.right[i]));
});

test('indoor and outdoor returns and voice priority differ under the same arrangement', () => {
  const take = plan('external');
  const [inside, outside] = ['indoor_shot', 'outdoor_shot'].map((id) => roomReflections(use(take, id).placement, rate));
  assert.ok(inside[0][0] < outside[0][0]);
  assert.ok(inside.at(-1)[0] > outside.at(-1)[0]);
  const mix = mixTimelineChannels(take, rate, assets, { includeStems: true });
  assert.ok(mix.dropped >= 4);
  assert.ok(mix.stems.get('impact_wav').left.some((value) => Math.abs(value) > .08));
});

test('voice, charge and contact can use wall, stretch and follow time on the same timeline', () => {
  const take = plan();
  assert.deepEqual(['guard_en', 'channel_loop', 'impact_synth'].map((id) => use(take, id).audioClock), ['wall', 'stretch', 'follow']);
  const testPlan = { duration: 5000, clocks: planClocks([{ channel: 'audio', at: 0, length: 3000, rate: 50 }]) };
  const shot = { ...use(take, 'impact_synth'), time: 500 };
  const wall = eventAudioDuration({ ...shot, audioClock: 'wall' }, assets, testPlan);
  assert.ok(Math.abs(eventAudioDuration(shot, assets, testPlan) - wall * 2) < .001);
});

test('localized caption length follows the loaded voice and leaves the impact at the same time', () => {
  const english = withVoiceCaptions(plan(), assets);
  const spanishScene = sampleScene(effect, 6, { voice_locale: 'es' });
  const spanish = planRuntime(serializeRuntime(effect), { scene: spanishScene, audioAssets: assets });
  assert.equal(english.captions[0].source, media[2]);
  assert.equal(spanish.captions[0].source, media[3]);
  assert.ok(spanish.captions[0].end - spanish.captions[0].start > english.captions[0].end - english.captions[0].start + 350);
  assert.equal(use(english, 'impact_image').time, use(spanish, 'impact_image').time);
  const replacement = new Map(assets);
  replacement.set(media[2], assets.get(media[3]));
  const voiceSwap = withVoiceCaptions(plan(), replacement);
  assert.equal(voiceSwap.captions[0].end, spanish.captions[0].end);
});

test('post-mix meters measure intersample peaks and visual-only variants retain the same frames', () => {
  const tone = Float32Array.from({ length: 1024 }, (_, i) => Math.sin(Math.PI * i / 2 + Math.PI / 4) * .8);
  const meter = soundMeter({ left: tone }, 48000);
  assert.ok(meter.truePeak >= .79 && meter.truePeak > meter.peak * 1.3);
  assert.equal(truePeak(new Float32Array(16)), 0);
  const variants = ['base', 'silent', 'external'].map((kind) => plan(kind));
  const render = (take) => [2199, 2200, 2340].map((time) => visibilityAt(take, time).visible.map(({ event, age }) => [event.name, age]));
  assert.deepEqual(render(variants[0]), render(variants[1]));
  assert.deepEqual(render(variants[0]), render(variants[2]));
});
