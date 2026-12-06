import assert from 'node:assert/strict';
import test from 'node:test';
import { decodePCM16Wav, eventAudioDuration, mixTimelineAudio, mixTimelineChannels } from '../runtime/audio.mjs';
import { snapSampleIndex, waveformStats } from '../runtime/audio-processing.mjs';
import { encodeWav } from '../runtime/effect.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { matchComparisonAudio } from '../web/comparison.mjs';

test('a material audio layer chooses samples and gain and pitch variation reproducibly', () => {
  const effect = parseSpec(`effect takes {
    timeline length=1000ms seed=19
    cue name=contact at=25ms every=45ms count=8 material=metal audio=sample audioGroup=fx
      sampleSet=audio/metal-1.wav,audio/metal-2.wav gainJitter=20% pitchJitter=2st
  }`);
  const scene = { material: 'metal' };
  const first = planTimeline(effect, scene).events;
  assert.deepEqual(first, planTimeline(effect, scene).events);
  assert.equal(planTimeline(effect, { material: 'wood' }).events.length, 0);
  assert.equal(new Set(first.map(({ sample }) => sample)).size, 2);
  assert.ok(first.every(({ gainScale, pitchOffset }) => Math.abs(gainScale - 1) <= 0.2 && Math.abs(pitchOffset) <= 2));
});

test('priority keeps urgent audio, cooldown merges repeats, and ducking lowers only ambience', () => {
  const plan = (duck, voiceLimit = 2) => planTimeline(parseSpec(`effect alert {
    timeline length=500ms voiceLimit=${voiceLimit}
    cue name=ambience at=0ms audio=rain audioGroup=ambience gain=55% lifetime=400ms pan=-100%
    cue name=alert at=100ms every=10ms count=3 audio=bell audioGroup=ui pan=100%
      lifetime=100ms gain=45% priority=50 cooldown=45ms duck=${duck}%
  }`));
  const normal = mixTimelineChannels(plan(0), 8000);
  const ducked = mixTimelineChannels(plan(80), 8000);
  assert.equal(ducked.merged, 2);
  assert.deepEqual(ducked.right, normal.right);
  assert.ok(Math.abs(ducked.left[1000]) < Math.abs(normal.left[1000]) / 2);
  const oneVoice = mixTimelineChannels(plan(80, 1), 8000);
  assert.equal(oneVoice.dropped, 1);
  assert.ok(oneVoice.left.every((sample) => sample === 0));
});

test('exported stems use the same attenuation and timing as the full stereo mix', () => {
  const plan = planTimeline(parseSpec(`effect stems {
    timeline length=500ms
    cue name=bed at=0ms audio=rain audioGroup=ambience gain=75% pan=-30%
    cue name=alert at=90ms audio=bell gain=80% pan=40% duck=65%
    cue name=strike at=175ms audio=impact gain=100%
  }`));
  const { left, right, stems, groupStems } = mixTimelineChannels(plan, 8000, new Map(), { includeStems: true, includeGroupStems: true });
  assert.deepEqual([...stems.keys()], ['bed', 'alert', 'strike']);
  assert.deepEqual([...groupStems.keys()], ['ambience', 'fx']);
  const listed = mixTimelineChannels(plan, 8000, new Map(), { listGroupStems: true });
  assert.deepEqual(listed.groupStemNames, ['ambience', 'fx']);
  for (const [channel, output] of [['left', left], ['right', right]]) {
    for (const tracks of [stems, groupStems]) {
      const layers = [...tracks.values()];
      assert.ok(output.every((sample, i) => Math.abs(sample - layers.reduce((sum, stem) => sum + stem[channel][i], 0)) < 1e-6));
    }
    assert.deepEqual(groupStems.get('ambience')[channel], stems.get('bed')[channel]);
  }
});

test('a looped cue ducks only selected other groups through the seam and runtime export', () => {
  const source = `effect directions {
    timeline length=500ms loop=true
    cue name=field at=0ms audio=sample sample=audio/test.wav audioGroup=ambience gain=40% lifetime=500ms
    cue name=machine at=0ms audio=sample sample=audio/test.wav audioGroup=fx gain=40% lifetime=500ms
    cue name=speech at=0ms audio=sample sample=audio/test.wav audioGroup=voice gain=40% lifetime=500ms
    cue name=prompt at=400ms audio=sample sample=audio/test.wav audioGroup=ui gain=40% lifetime=155ms
    variant name=focused cue=prompt duck=75% duckGroups=ambience,fx,ui
  }`;
  const rate = 1000;
  const assets = new Map([['audio/test.wav', { rate, samples: new Float32Array(rate).fill(.25) }]]);
  const payload = JSON.parse(JSON.stringify(serializeRuntime(parseSpec(source))));
  const render = (variant, options = {}) => mixTimelineChannels(planRuntime(payload, { variant }), rate, assets,
    { includeGroupStems: true, ...options });
  const full = render('base');
  const focused = render('focused');
  for (const group of ['ambience', 'fx']) {
    const dry = full.groupStems.get(group).left;
    const wet = focused.groupStems.get(group).left;
    assert.equal(wet[250], dry[250]);
    assert.equal(wet[20], dry[20] * .25);
    assert.equal(wet[440], dry[440] * .25);
  }
  for (const group of ['voice', 'ui']) assert.deepEqual(focused.groupStems.get(group), full.groupStems.get(group));
  assert.deepEqual(render('focused', { group: 'fx' }).left, full.groupStems.get('fx').left);
  const tracks = [...focused.groupStems.values()];
  assert.ok(focused.left.every((sample, i) => Math.abs(sample - tracks.reduce((sum, stem) => sum + stem.left[i], 0)) < 1e-6));
  assert.throws(() => parseSpec(source.replace('ambience,fx,ui', 'ambience,missing')), /audioGroup/);
  assert.throws(() => parseSpec(source.replace('ambience,fx,ui', 'fx,fx')), /duckGroups/);
});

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

test('listener distance blends gain and cutoff and selects the distant material take', () => {
  const source = `effect room {
    timeline length=400ms
    cue name=step at=10ms target=impact material=metal audio=sample sample=audio/close.wav
      audioDistance=20px:120px farSample=audio/distant.wav farGain=20% filter=lowpass cutoff=1800Hz farCutoff=300Hz pan=25%
  }`;
  const rate = 8000;
  const assets = new Map(['close', 'distant'].map((name) => [`audio/${name}.wav`, {
    rate, samples: Float32Array.from({ length: rate }, (_, i) => Math.sin(i * (name === 'close' ? .5 : 1)) * .25),
  }]));
  const payload = JSON.parse(JSON.stringify(serializeRuntime(parseSpec(source), { scene: {
    material: 'metal', impact: { x: 0, y: 0 }, camera: { x: 0, y: 20 },
  } })));
  const mixes = [];
  for (const [distance, take, cutoff, gain] of [[20, 'close', 1800, 1], [69, 'close', 1065, .608], [70, 'distant', 1050, .6], [120, 'distant', 300, .2]]) {
    const plan = planRuntime(payload, { event: { listener: { x: 0, y: distance } } });
    const [step] = plan.events;
    assert.deepEqual([step.sample, step.cutoff, step.pan, step.time], [`audio/${take}.wav`, cutoff, 25, 10]);
    assert.ok(Math.abs(step.gainScale - gain) < 1e-10);
    const { left, right } = mixTimelineChannels(plan, rate, assets);
    assert.ok(right.slice(80, 300).some(Boolean));
    mixes.push(Math.max(...left.slice(100, 300).map(Math.abs)));
  }
  assert.ok(mixes.at(-1) < mixes[0] / 4);
  assert.equal(planRuntime(payload).events[0].sample, 'audio/close.wav');
  assert.equal(planRuntime(payload, { event: { material: 'wood' } }).events.length, 0);
  assert.throws(() => parseSpec(source.replace('20px:120px', '120px:120px')), /audioDistance/);
  assert.throws(() => parseSpec(source.replace('filter=lowpass', 'filter=none')), /farCutoff/);
  assert.throws(() => planRuntime(payload, { event: { listener: { x: 1 } } }), /Invalid game event listener/);
});

test('delays and pans a filtered layer, with a preview-only solo and interleaved WAV output', () => {
  const plan = planTimeline(parseSpec(`effect stereo {
    timeline length=400ms
    cue name=bell at=10ms delay=25ms audio=bell pan=100% attack=5ms release=40ms filter=lowpass cutoff=1200Hz
    cue name=silent at=0ms audio=thunder mute=true
  }`));
  const { left, right } = mixTimelineChannels(plan, 8000, new Map(), { solo: 0 });
  assert.ok(left.every((value) => value === 0));
  assert.ok(right.slice(0, 280).every((value) => value === 0));
  assert.ok(right.slice(280).some((value) => value !== 0));
  assert.equal(mixTimelineChannels(plan, 8000, new Map(), { solo: 1 }).left.length, 0);
  const wav = new DataView(encodeWav(left, 8000, right));
  assert.equal(wav.getUint16(22, true), 2);
  assert.equal(wav.getUint32(40, true), left.length * 4);
  assert.equal(wav.getInt16(44 + 300 * 4, true), 0);
  assert.notEqual(wav.getInt16(46 + 300 * 4, true), 0);
});

test('voice budget caps the mix across a looping timeline seam', () => {
  const effect = parseSpec(`effect budget {
    timeline length=200ms loop=true voiceLimit=2
    cue at=15ms count=3 lifetime=40ms audio=bell
    cue at=180ms lifetime=80ms audio=bell
  }`);
  const mixed = mixTimelineChannels(planTimeline(effect), 8000);
  assert.equal(mixed.voices, 2);
  assert.equal(mixed.dropped, 2);
  assert.ok(mixed.left.slice(0, 120).every((sample) => sample === 0));
});

test('foley and elemental controls change the rendered waveforms and follow live material and hit speed', () => {
  const effect = parseSpec(`effect foley {
    timeline length=1300ms seed=19
    input name=detail default=58 min=0 max=100 unit=%
    cue name=step at=10ms audio=step soundMaterial=scene resonanceMix=$detail impactScale=100%
    cue name=crack at=200ms audio=breakage soundMaterial=scene crackle=$detail stressCurve=0:0.2/0.22:1.5/1:0.1 lifetime=500ms
    cue name=scrape at=590ms audio=friction soundMaterial=scene scrape=$detail lifetime=500ms
    cue name=pass at=300ms audio=flyby doppler=10st lifetime=800ms
    cue name=arc at=370ms audio=lightning electricHum=$detail crackle=$detail lifetime=600ms
    cue name=ice at=680ms audio=frost iceCrystal=$detail iceAir=70% lifetime=490ms
  }`);
  const payload = serializeRuntime(effect);
  const metal = planRuntime(payload, { event: { material: 'metal', impactSpeed: 120 } });
  const earth = planRuntime(payload, { event: { material: 'dirt', impactSpeed: 30 }, inputs: { detail: 25 } });
  assert.equal(metal.events[0].soundMaterial, 'metal');
  assert.equal(earth.events[0].gainScale, 0.5);
  const left = mixTimelineChannels(metal, 12000);
  const right = mixTimelineChannels(earth, 12000);
  assert.ok(left.rms > 0.015 && right.rms > 0.01);
  assert.ok(left.left.every(Number.isFinite));
  assert.notDeepEqual(left.left, right.left);
  const revised = { ...metal, events: metal.events.map((event) => event.audio !== 'flyby' ? event : { ...event, doppler: 0 }) };
  assert.notDeepEqual(left.left, mixTimelineChannels(revised, 12000).left);
});

test('comparison loudness attenuates audible samples while preserving silence and the original mix', () => {
  const louder = { left: new Float32Array([0.5, -0.5, 0, 0]), right: null, rms: 0.35 };
  const quiet = { left: new Float32Array([0.25, -0.25, 0, 0]), right: null, rms: 0.17 };
  assert.equal(matchComparisonAudio(quiet, louder, 25), quiet);
  const matched = matchComparisonAudio(louder, quiet, 25);
  assert.equal(matched.compensation, 0.5);
  assert.deepEqual(matched.left, quiet.left);
  assert.equal(louder.left[0], 0.5);
});

test('bus arbitration and linked ceilings preserve stereo stem parity under occlusion and independent clocks', () => {
  const effect = parseSpec(`effect mixing {
    timeline length=1000ms voiceLimit=5
    clock channel=audio at=100ms length=560ms rate=50%
    bus audioGroup=fx voiceLimit=2 ceiling=18%
    cue name=wood at=140ms audio=force audioGroup=fx gain=100% soundMaterial=wood resonanceMix=80%
      audioClock=wall occlusion=76% occlusionCutoff=740Hz target=impact lifetime=500ms count=4 every=4ms
    cue name=priority at=148ms audio=bell audioGroup=fx gain=100% pan=60% priority=3 lifetime=740ms
    cue name=air at=135ms audio=friction audioGroup=ambience gain=13% audioClock=stretch lifetime=500ms
  }`);
  const scene = { listener: { x: 20, y: 85 }, impact: { x: 200, y: 85 } };
  const payload = serializeRuntime(effect, { scene });
  const clear = planRuntime(payload);
  const plan = planRuntime(payload, { event: { audioObstacles: [{ x: 95, y: 70, width: 4, height: 35 }] } });
  assert.equal(plan.events.find(({ name }) => name === 'wood').occludedCutoff, 740);
  assert.ok(plan.events.find(({ name }) => name === 'wood').gainScale < clear.events.find(({ name }) => name === 'wood').gainScale);
  assert.equal(eventAudioDuration(plan.events.find(({ name }) => name === 'wood'), new Map(), plan), 350);
  assert.ok(eventAudioDuration(plan.events.find(({ name }) => name === 'air'), new Map(), plan) > 550);
  const mix = mixTimelineChannels(plan, 8000, new Map(), { includeStems: true, includeGroupStems: true });
  assert.equal(mix.dropped, 3);
  assert.ok(mix.stems.has('priority'));
  const fx = mix.groupStems.get('fx');
  assert.ok(waveformStats(fx.left).peak <= 0.180001 && waveformStats(fx.right).peak <= 0.180001);
  for (const channel of ['left', 'right']) for (const [index, sample] of mix[channel].entries()) {
    const layers = [...mix.stems.values()].reduce((sum, track) => sum + track[channel][index], 0);
    const buses = [...mix.groupStems.values()].reduce((sum, track) => sum + track[channel][index], 0);
    assert.ok(Math.abs(layers - sample) < 1e-7 && Math.abs(buses - sample) < 1e-7);
  }
});

test('sample trim snapping uses a nearby crossing and stereo routing supports swap and side', () => {
  assert.equal(snapSampleIndex(new Float32Array([0.4, 0.3, 0.2, -0.001, -0.7]), 2, 2), 3);
  const stereo = parseSpec(`effect sample_route {
    timeline length=220ms
    cue at=0ms audio=sample sample=audio/test.wav sampleChannels=stereo release=0ms
  }`);
  const rate = 8000;
  const left = new Float32Array(440).fill(0.35);
  const right = new Float32Array(440).fill(-0.11);
  const samples = left.map((value, i) => (value + right[i]) / 2);
  const assets = new Map([['audio/test.wav', { rate, samples, left, right }]]);
  const render = (mode) => mixTimelineChannels(planTimeline({ ...stereo, cues: [{ ...stereo.cues[0], sampleChannels: mode }] }), rate, assets);
  assert.deepEqual(render('stereo').left, render('swap').right);
  assert.equal(render('side').right, null);
  assert.ok(render('side').left[50] > render('mono').left[50]);
});
