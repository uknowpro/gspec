import { seededRandom, valueAt } from './timeline.mjs';
import { clockElapsed, wallDuration } from './clocks.mjs';
import { stretchWithPitch } from './audio-stretch.mjs';
import { designedLength, designedVoice } from './sound-design.mjs';
import { sampleChannels, voiceProcessor } from './audio-processing.mjs';
import { grainTexture } from './sound-texture.mjs';
import { roomReflections } from './sound-space.mjs';
import { readSample, sampleAttackPlayback, sampleWindow } from './sample-loop.mjs';
import { scoreOscillator } from './score.mjs';

const tau = Math.PI * 2;
const voiceLength = { impact: 0.34, thunder: 1.45, bell: 0.43, rain: 2, whoosh: 0.52 };

function oscillator(frequency, time) {
  return Math.sin(frequency * tau * time);
}

function voiceSeconds(event, source, clock, start) {
  const speed = 2 ** (((event.tune ?? 0) + (event.pitchOffset ?? 0)) / 12);
  const window = source && sampleWindow(event, source);
  const playback = source && sampleAttackPlayback(event, speed);
  const sourceDuration = source ? playback?.duration(window.length / source.rate) ?? window.length / source.rate / speed : event.audio === 'score' ? event.lifetime / 1000
    : designedLength(event) ?? voiceLength[event.audio] ?? 0;
  const remaining = (event.activeFor ?? event.lifetime) - (event.delay ?? 0);
  const stateTime = event.stateEnd === undefined ? Infinity : clockElapsed(clock, start, event.stateEnd);
  const maximum = Math.max(0, Math.min(remaining, stateTime) / 1000);
  if (!event.sampleLoop || !window?.length) return Math.min(maximum, sourceDuration);
  const afterRelease = window.sustain && event.sampleReleaseAt != null
    ? event.sampleReleaseAt / 1000 + (window.end - window.loopOut - (window.exitPhase ?? 0)) / source.rate / speed : Infinity;
  return Math.min(maximum, afterRelease);
}

function makeVoice(event, rate, source, seconds, samples = source?.samples, subtract, textureSource) {
  const speed = 2 ** (((event.tune ?? 0) + (event.pitchOffset ?? 0)) / 12);
  const pitchScale = 2 ** ((event.pitchOffset ?? 0) / 12);
  const voice = new Float32Array(Math.round(seconds * rate));
  const random = seededRandom(event.seed);
  const basePitch = event.pitch ?? 370 + event.seed % 250;
  let filtered = 0;
  let low = 0;
  let phaseRadians = 0;
  const attack = (event.attack ?? 1.67) / 1000;
  const release = (event.release ?? 7.14) / 1000;
  const filterCoefficient = 1 - Math.exp(-tau * (event.cutoff ?? 1800) / rate);
  const window = source && sampleWindow(event, source);
  const playback = source && sampleAttackPlayback(event, speed);
  const resumed = source && event.sampleLoop ? (event.sampleElapsed ?? 0) * source.rate * speed / 1000 : 0;
  const releaseAt = event.sampleReleaseAt == null ? Infinity : event.sampleReleaseAt / 1000;
  const designed = !source && designedVoice(event, rate);
  const texture = grainTexture(event, textureSource, rate);
  const process = voiceProcessor(event, rate);

  for (let index = 0; index < voice.length; index++) {
    const time = index / rate;
    const phase = time / seconds;
    const pitch = valueAt(event, 'pitch', time * 1000, basePitch) * pitchScale;
    const noise = random() * 2 - 1;
    filtered += (noise - filtered) * 0.08;
    const fade = Math.min(1, attack ? time / attack : 1, release ? (seconds - time) / release : 1);
    let value;
    if (source) {
      const position = playback ? playback.position(time) * source.rate : time * source.rate * speed;
      const released = Math.max(0, (time - releaseAt) * source.rate * speed);
      value = readSample(samples, window, position, event.sampleLoop, resumed, released);
      if (subtract) value = (value - readSample(subtract, window, position, event.sampleLoop, resumed, released)) / 2;
    } else if (designed) {
      value = designed(time, noise, pitch);
    } else {
      switch (event.audio) {
        case 'score':
          value = scoreOscillator(event, time, phaseRadians, noise, filtered);
          break;
        case 'impact':
          value = (noise * Math.exp(-time * 33) * 0.52 + oscillator(85 - time * 105, time) * 0.55) * Math.exp(-time * 8);
          break;
        case 'thunder':
          value = (filtered * 0.85 + oscillator(49 - phase * 22, time) * 0.42) * (1 - phase) ** 2 + noise * Math.exp(-time * 30) * 0.24;
          break;
        case 'bell':
          value = (Math.sin(phaseRadians) * 0.65 + Math.sin(phaseRadians * 2.01) * 0.20 + Math.sin(phaseRadians * 3.77) * 0.13) * Math.exp(-time * 12);
          break;
        case 'rain':
          value = (noise * 0.36 + filtered * 0.58) * Math.sin(Math.PI * phase) ** 0.65;
          break;
        case 'whoosh':
          value = (noise - filtered * 0.6) * 0.65 * Math.sin(Math.PI * phase) ** 1.65;
          break;
        default:
          value = 0;
      }
    }
    phaseRadians += tau * pitch / rate;
    if (texture) value += texture(index, phase);
    low += (value - low) * filterCoefficient;
    if (event.filter === 'lowpass') value = low;
    if (event.filter === 'highpass') value -= low;
    if (process) value = process(value);
    voice[index] = value * fade * Math.min(1, valueAt(event, 'gain', time * 1000, event.gain ?? 0.8) * (event.gainScale ?? 1));
  }
  return voice;
}

export function mixTimelineAudio(plan, rate = 44100, assets = new Map()) {
  const { left, right } = mixTimelineChannels(plan, rate, assets);
  return right ? left.map((value, index) => (value + right[index]) / 2) : left;
}

export function synthStageSamples(event, stage, rate = 44100, assets = new Map()) {
  const { delay, stateEnd, time } = event;
  const staying = Math.min(event.activeFor ?? event.lifetime, (stateEnd ?? Infinity) - time) - (delay ?? 0);
  const voice = { ...event, delay: 0, stateEnd: undefined, activeFor: staying, soundStage: stage };
  const seconds = voiceSeconds(voice, undefined, undefined, 0);
  return makeVoice(voice, rate, undefined, seconds, undefined, undefined, assets.get(event.textureSample));
}

function sampleTakes(event, assets) {
  if (event.audio !== 'sample') return [];
  if (event.sampleBlend) {
    const { near, far, mix } = event.sampleBlend;
    const close = assets.get(near);
    const distant = assets.get(far);
    if (close?.samples.length && distant?.samples.length) return [
      { source: close, weight: Math.cos(mix * Math.PI / 2) },
      { source: distant, weight: Math.sin(mix * Math.PI / 2) },
    ];
    const available = close?.samples.length ? close : distant;
    if (available?.samples.length) return [{ source: available, weight: 1 }];
  }
  const source = assets.get(event.sample);
  return source?.samples.length ? [{ source, weight: 1 }] : [];
}

function mixedVoice(event, rate, takes, seconds, texture, right = false) {
  if (!takes.length) return makeVoice(event.stereoSpread ? { ...event, sideChannel: right ? 1 : -1 } : event, rate,
    undefined, seconds, undefined, undefined, texture);
  const tracks = takes.map(({ source, weight, seconds: length }) => {
    const channels = sampleChannels(event, source);
    return { samples: makeVoice(event, rate, source, length, right ? channels.second ?? channels.main : channels.main,
      channels.subtract, texture), weight };
  });
  if (tracks.length === 1) return tracks[0].samples;
  const mixed = new Float32Array(Math.round(seconds * rate));
  for (const { samples, weight } of tracks) for (let index = 0; index < samples.length; index++) mixed[index] += samples[index] * weight;
  return mixed;
}

export function voicePreviewSamples(event, rate, assets = new Map(), maximumMs = 600) {
  const local = { ...event, time: 0, delay: 0, stateEnd: undefined };
  const takes = sampleTakes(local, assets).map((take) => ({ ...take,
    seconds: Math.min(maximumMs / 1000, voiceSeconds(local, take.source, undefined, 0)),
  }));
  if (local.audio === 'sample' && !takes.length) return new Float32Array();
  const seconds = takes.length ? Math.max(...takes.map((take) => take.seconds))
    : Math.min(maximumMs / 1000, voiceSeconds(local, undefined, undefined, 0));
  return mixedVoice(local, rate, takes, seconds, assets.get(local.textureSample));
}

function withReflections(voice, taps, rate, right = false, storm = voice) {
  if (!taps || !voice.length) return voice;
  const combined = new Float32Array(voice.length + taps.at(-1)[0]);
  combined.set(voice);
  for (const [delay, amount, bias, filter = 1850, cloud] of taps) {
    const source = cloud ? storm : voice;
    const cutoff = 1 - Math.exp(-tau * filter / rate);
    const gain = amount * (right ? 2 - bias : bias);
    let filtered = 0;
    for (let index = 0; index < source.length; index++) {
      filtered += (source[index] - filtered) * cutoff;
      combined[index + delay] += filtered * gain;
    }
  }
  return combined;
}

export function eventAudioDuration(event, assets = new Map(), plan) {
  const bus = plan?.buses?.[event.audioGroup];
  if (event.audio === 'none' || event.mute || bus?.mute || bus?.gain === 0) return 0;
  const takes = sampleTakes(event, assets);
  if (event.audio === 'sample' && !takes.length) return 0;
  const start = eventAudioStart(event, assets, plan, takes[0]?.source);
  const clock = audioClock(event, plan);
  const dry = takes.length ? Math.max(...takes.map(({ source }) => voiceSeconds(event, source, clock, start))) : voiceSeconds(event, undefined, clock, start);
  const tail = dry && (roomReflections(event.placement, 1000, event)?.at(-1)[0] ?? 0);
  const duration = audioWallDuration(event, clock, start, dry * 1000 + tail, plan);
  return Math.max(0, Math.min(duration, (event.stateEnd ?? Infinity) - start));
}

export function eventAudioStart(event, assets = new Map(), plan, source = assets.get(event.sample)) {
  const nominal = event.time + (event.delay ?? 0);
  if (event.sampleContact == null || !source) return nominal;
  const { start, end } = sampleWindow(event, source);
  const sourceContact = Math.min(end, Math.max(start, Math.round(event.sampleContact * source.rate / 1000)));
  const sourceOffset = (sourceContact - start) / source.rate;
  const speed = 2 ** (((event.tune ?? 0) + (event.pitchOffset ?? 0)) / 12);
  const playback = sampleAttackPlayback(event, speed);
  const lead = (playback?.duration(sourceOffset) ?? sourceOffset / speed) * 1000;
  const clock = audioClock(event, plan);
  if (!clock || !lead) return nominal - lead;
  let low = nominal - lead - 120000, high = nominal;
  for (let i = 0; i < 38; i++) {
    const probe = (low + high) / 2;
    if (clockElapsed(clock, probe, nominal) >= lead) low = probe;
    else high = probe;
  }
  return (low + high) / 2;
}

function audioWallDuration(event, clock, start, duration, plan) {
  if (!clock) return duration;
  const length = plan.loop ? plan.duration : undefined;
  const end = Math.min(event.stateEnd ?? Infinity, length ? start + length : plan.duration);
  return wallDuration(clock, start, duration, Math.max(0, end - start), length);
}

function stemName(event) {
  return event.name ?? `layer-${Number(event.id.split(':')[0]) + 1}`;
}

const audioGroupName = (event) => event.audioGroup ?? 'fx';
const audioClock = (event, plan) => event.audioClock === 'wall' ? undefined : event.ambientClock ?? event.packAudioClock ?? plan?.clocks?.audio;

export function previewFallbackSound(plan) {
  if (!plan || plan.events.some(({ audio }) => audio !== 'none')) return undefined;
  const visual = plan.events.find(({ visual }) => visual !== 'none');
  if (!visual) return undefined;
  const bell = !['weather', 'particles', 'ribbon', 'flame', 'afterimage'].includes(visual.visual);
  return { ...plan, events: [{ ...visual, id: '0:preview-audio', name: 'preview-audio', visual: 'none',
    audio: bell ? 'bell' : 'whoosh', gain: bell ? 22 : 36, pitch: bell ? 328 : 130, filter: 'lowpass',
    cutoff: bell ? 1800 : 950, attack: bell ? 12 : 66, release: bell ? 105 : 180, audioGroup: 'fx', mute: false }] };
}

function readVoice(voice, pitched, index, clock, elapsedSamples) {
  if (pitched) return pitched[index];
  if (!clock) return voice[index] ?? 0;
  const offset = elapsedSamples(index);
  const base = Math.floor(offset);
  const blend = offset - base;
  return (voice[base] ?? 0) * (1 - blend) + (voice[base + 1] ?? 0) * blend;
}

function followVoice(path, rate) {
  if (!path?.length) return undefined;
  let cursor = 0;
  let lowLeft = 0, lowRight = 0;
  const output = { sample: 0, second: 0, pan: 0, width: 1, gain: 1 };
  return (time, sample, second) => {
    while (path[cursor + 1]?.at <= time) cursor++;
    const from = path[cursor], to = path[cursor + 1] ?? from;
    const mix = to === from ? 0 : Math.max(0, (time - from.at) / (to.at - from.at));
    const cutoff = from.cutoff + (to.cutoff - from.cutoff) * mix;
    const coefficient = cutoff < 19999 ? 1 - Math.exp(-tau * cutoff / rate) : 1;
    lowLeft += (sample - lowLeft) * coefficient;
    lowRight += (second - lowRight) * coefficient;
    output.sample = lowLeft;
    output.second = lowRight;
    output.pan = (from.pan + (to.pan - from.pan) * mix) / 100;
    output.width = from.width + (to.width - from.width) * mix;
    output.gain = from.gain + (to.gain - from.gain) * mix;
    return output;
  };
}

export function mixTimelineChannels(plan, rate = 44100, assets = new Map(), {
  solo, group, includeStems = false, listStems = false, includeGroupStems = false, listGroupStems = false,
} = {}) {
  const audible = plan.events.filter((event) => {
    const bus = plan.buses?.[event.audioGroup];
    return event.audio !== 'none' && !event.mute && !bus?.mute && bus?.gain !== 0
      && (!event.segments || event.segments.some(({ active }) => active))
      && (group === undefined || event.audioGroup === group) && (solo === undefined || event.id.split(':')[0] === String(solo));
  });
  if (!audible.length) {
    if (listStems || listGroupStems) return { ...(listStems && { stemNames: [] }), ...(listGroupStems && { groupStemNames: [] }) };
    return { left: new Float32Array(0), right: null, peak: 0, rms: 0, clipped: 0, voices: 0, dropped: 0,
      ...(includeStems && { stems: new Map() }), ...(includeGroupStems && { groupStems: new Map() }) };
  }
  const output = new Float32Array(Math.round(plan.duration * rate / 1000));
  const right = audible.some((event) => event.pan || event.placement?.room || event.stereoSpread || event.stormReflections || event.audioPath
    || sampleTakes(event, assets).some(({ source }) => sampleChannels(event, source).second))
    ? new Float32Array(output.length) : null;
  const width = Math.max(1, Math.round(rate * 0.005));
  const occupancy = new Uint8Array(Math.ceil(output.length / width));
  const occupancyByGroup = new Map();
  const duckingByGroup = new Map();
  const limit = plan.voiceLimit ?? 48;
  const loopLength = plan.loop ? plan.duration : undefined;
  let voices = 0;
  let dropped = 0;
  let merged = 0;

  const scheduled = audible.map((event) => ({ event, start: Math.round(eventAudioStart(event, assets, plan, sampleTakes(event, assets)[0]?.source) * rate / 1000) }))
    .sort((a, b) => a.start - b.start);
  const lastByCue = new Map();
  const candidates = scheduled.filter(({ event, start }) => {
    if (event.stateEnd !== undefined && start >= Math.round(event.stateEnd * rate / 1000)) return false;
    if (!event.cooldown) return true;
    const key = `${event.sourceId ?? ''}:${event.name ?? event.id.split(':')[0]}`;
    if (start - lastByCue.get(key) < event.cooldown * rate / 1000) { merged++; return false; }
    lastByCue.set(key, start);
    return true;
  }).sort((a, b) => (b.event.priority ?? 0) - (a.event.priority ?? 0)
    || (a.event.placement?.distance ?? 0) - (b.event.placement?.distance ?? 0) || a.start - b.start);
  const accepted = [];
  for (const { event, start } of candidates) {
    const sources = sampleTakes(event, assets);
    if (event.audio === 'sample' && !sources.length) continue;
    const startMs = start * 1000 / rate;
    const clock = audioClock(event, plan);
    const takes = sources.map((take) => ({ ...take, seconds: voiceSeconds(event, take.source, clock, startMs) }));
    const seconds = takes.length ? Math.max(...takes.map((take) => take.seconds)) : voiceSeconds(event, undefined, clock, startMs);
    if (!seconds) continue;
    const taps = roomReflections(event.placement, rate, event);
    const tail = (taps?.at(-1)[0] ?? 0) * 1000 / rate;
    const duration = Math.min(audioWallDuration(event, clock, startMs, seconds * 1000 + tail, plan), (event.stateEnd ?? Infinity) - startMs);
    const length = Math.round(duration * rate / 1000);
    const count = plan.loop ? length : Math.min(length, output.length - start);
    if (count <= 0 || !output.length) continue;
    const firstAudible = plan.loop ? 0 : Math.max(0, -start);
    const local = (time) => Math.max(firstAudible, Math.min(count, Math.ceil((event.time + time) * rate / 1000 - start - 1e-8)));
    const audioSegments = event.segments?.filter(({ sprite }) => !sprite);
    const spans = audioSegments?.length ? audioSegments.filter(({ active }) => active)
      .map(({ at, length }) => [local(at), local(at + length)]).filter(([from, to]) => to > from) : (count > firstAudible ? [[firstAudible, count]] : []);
    if (!spans.length) continue;
    const rangeList = spans.flatMap(([from, to]) => {
      const offset = ((start + from) % output.length + output.length) % output.length;
      const end = Math.min(output.length, offset + to - from);
      const first = Math.floor(offset / width);
      const last = Math.ceil(end / width);
      const wrap = Math.min(first, Math.ceil((offset + to - from - end) / width));
      return wrap ? [[0, wrap], [first, last]] : [[first, last]];
    }).sort((a, b) => a[0] - b[0]);
    const ranges = [];
    for (const [from, to] of rangeList) {
      const previous = ranges.at(-1);
      if (previous && from <= previous[1]) previous[1] = Math.max(previous[1], to);
      else ranges.push([from, to]);
    }
    const groupName = audioGroupName(event);
    const groupLimit = plan.buses?.[groupName]?.voiceLimit;
    if (groupLimit && !occupancyByGroup.has(groupName)) occupancyByGroup.set(groupName, new Uint8Array(occupancy.length));
    const groupOccupancy = occupancyByGroup.get(groupName);
    if (ranges.some(([from, to]) => occupancy.subarray(from, to).some((count) => count >= limit)
        || groupOccupancy?.subarray(from, to).some((count) => count >= groupLimit))) {
      dropped++;
      continue;
    }
    for (const [from, to] of ranges) {
      for (let block = from; block < to; block++) {
        voices = Math.max(voices, ++occupancy[block]);
        if (groupOccupancy) groupOccupancy[block]++;
      }
    }
    accepted.push({ event, spans, count, start, takes, seconds, clock, taps });
    if (!event.duck) continue;
    for (const target of event.duckGroups ?? ['ambience']) {
      if (target === audioGroupName(event)) continue;
      if (!duckingByGroup.has(target)) duckingByGroup.set(target, new Float32Array(occupancy.length));
      const ducking = duckingByGroup.get(target);
      for (const [from, to] of spans) {
        const first = Math.floor((((start + from) % output.length + output.length) % output.length) / width);
        const countBlocks = Math.max(1, Math.ceil((to - from) / width));
        for (let step = 0; step < countBlocks + 12; step++) {
          if (!plan.loop && first + step >= ducking.length) break;
          const block = (first + step) % ducking.length;
          const fade = Math.min(1, (step + 0.5) / 2, 1 - Math.max(0, step - countBlocks) / 12);
          ducking[block] = Math.max(ducking[block], event.duck / 100 * fade);
        }
      }
    }
  }
  const stemNames = includeStems || listStems ? [...new Set(accepted.map(({ event }) => stemName(event)))] : [];
  const groupStemNames = includeGroupStems || listGroupStems ? [...new Set(accepted.map(({ event }) => audioGroupName(event)))] : [];
  const limitedGroups = [...new Set(accepted.map(({ event }) => audioGroupName(event)))].filter((name) => plan.buses?.[name]?.ceiling);
  if (output.length * (stemNames.length + groupStemNames.length + limitedGroups.length) * (right ? 2 : 1) > 24_000_000) {
    throw new RangeError('The audio stems are too large. Export a shorter effect or disable stems.');
  }
  if (listStems || listGroupStems) return { ...(listStems && { stemNames }), ...(listGroupStems && { groupStemNames }) };
  const allocate = (names) => new Map(names.map((name) => [name, { left: new Float32Array(output.length), right: right && new Float32Array(output.length) }]));
  const stems = includeStems ? allocate(stemNames) : null;
  const groupStems = includeGroupStems ? allocate(groupStemNames) : null;
  const limited = allocate(limitedGroups);
  const limitedStems = new Map(limitedGroups.map((name) => [name, new Set()]));
  const busLevels = {};
  const stemTracks = [...(stems?.values() ?? []), ...(groupStems?.values() ?? [])];
  for (const { event, spans, count, start, takes, seconds, clock, taps } of accepted) {
    const texture = assets.get(event.textureSample);
    const dry = mixedVoice(event, rate, takes, seconds, texture);
    const secondDry = event.stereoSpread || takes.some(({ source }) => sampleChannels(event, source).second)
      ? mixedVoice(event, rate, takes, seconds, texture, true) : undefined;
    const storm = event.audio === 'storm' && event.stormReflections && event.stormDirect != null && event.stormDirect !== 100
      ? mixedVoice({ ...event, stormDirect: 100 }, rate, takes, seconds, texture) : dry;
    const voice = withReflections(dry, taps, rate, false, storm);
    const secondVoice = secondDry || taps ? withReflections(secondDry ?? dry, taps, rate, true, storm) : undefined;
    const groupName = audioGroupName(event);
    const tracks = [stems?.get(stemName(event)), groupStems?.get(groupName)].filter(Boolean);
    const groupMix = limited.get(groupName);
    if (groupMix) for (const track of tracks) limitedStems.get(groupName).add(track);
    const leftOutput = groupMix?.left ?? output;
    const rightOutput = groupMix?.right ?? right;
    const ducking = duckingByGroup.get(groupName);
    const pan = (event.pan ?? 0) / 100;
    const stereoWidth = event.placement?.width ?? 1;
    const follow = followVoice(event.audioPath, rate);
    const groupGain = (plan.buses?.[event.audioGroup]?.gain ?? 100) / 100 * (event.packGain ?? 1);
    const startMs = start * 1000 / rate;
    const elapsedSamples = (index) => clockElapsed(clock, startMs, (start + index) * 1000 / rate, loopLength) * rate / 1000;
    const keepPitch = clock && (event.audioClock === 'stretch' || event.audioClock !== 'follow' && clock.keepPitch);
    const pitched = keepPitch ? stretchWithPitch(voice, count, rate, elapsedSamples) : undefined;
    const pitchedRight = secondVoice && keepPitch ? stretchWithPitch(secondVoice, count, rate, elapsedSamples) : undefined;
    for (const [from, to] of spans) for (let index = from; index < to; index++) {
      const frame = ((start + index) % output.length + output.length) % output.length;
      const sample = readVoice(voice, pitched, index, clock, elapsedSamples);
      const second = secondVoice ? readVoice(secondVoice, pitchedRight, index, clock, elapsedSamples) : sample;
      const moving = follow?.((start + index) * 1000 / rate - event.time, sample, second);
      const currentPan = moving?.pan ?? pan;
      const dryLeft = moving?.sample ?? sample;
      const dryRight = moving?.second ?? second;
      const center = (dryLeft + dryRight) / 2;
      const side = (dryLeft - dryRight) / 2 * (moving?.width ?? stereoWidth);
      let gain = groupGain * (moving?.gain ?? 1);
      if (event.duelFadeStart != null && event.duelFadeEnd > event.duelFadeStart) {
        const time = (start + index) * 1000 / rate;
        if (time > event.duelFadeStart) gain *= Math.max(0, (event.duelFadeEnd - time) / (event.duelFadeEnd - event.duelFadeStart));
      }
      if (ducking) {
        const block = Math.floor(frame / width);
        const current = ducking[block];
        const following = ducking[block + 1] ?? (plan.loop ? ducking[0] : current);
        gain *= 1 - (current + (following - current) * (frame % width) / width);
      }
      const mixedLeft = (center + side) * gain * (1 - Math.max(0, currentPan));
      const mixedRight = (center - side) * gain * (1 + Math.min(0, currentPan));
      leftOutput[frame] += mixedLeft;
      if (rightOutput) rightOutput[frame] += mixedRight;
      for (const stem of tracks) {
        stem.left[frame] += mixedLeft;
        if (stem.right) stem.right[frame] += mixedRight;
      }
    }
  }

  for (const [name, track] of limited) {
    const ceiling = plan.buses[name].ceiling / 100;
    const contributions = limitedStems.get(name);
    let gain = 1;
    const release = 1 - Math.exp(-1 / (rate * 0.024));
    let before = 0;
    let limitedFrames = 0;
    for (let i = 0; i < output.length; i++) {
      const amplitude = Math.max(Math.abs(track.left[i]), Math.abs(track.right?.[i] ?? 0));
      before = Math.max(before, amplitude);
      if (amplitude > ceiling) limitedFrames++;
      gain = Math.min(gain + (1 - gain) * release, ceiling / (amplitude || ceiling));
      output[i] += track.left[i] * gain;
      if (right) right[i] += track.right[i] * gain;
      for (const stem of contributions) {
        stem.left[i] *= gain;
        if (stem.right) stem.right[i] *= gain;
      }
    }
    busLevels[name] = { ceiling, before, limitedFrames };
  }

  let peak = 0;
  let clipped = 0;
  for (const channel of right ? [output, right] : [output]) for (const value of channel) {
    peak = Math.max(peak, Math.abs(value));
    if (Math.abs(value) > 1) clipped++;
  }
  const normalization = Math.min(1, 0.9 / (peak || 1));
  const cutoff = plan.loop ? 0 : Math.min(output.length, Math.round(rate * 0.008));
  let energy = 0;
  for (let index = 0; index < output.length; index++) {
    const endFade = cutoff ? Math.min(1, (output.length - 1 - index) / cutoff) : 1;
    const scale = endFade * normalization;
    output[index] *= scale;
    energy += output[index] ** 2;
    if (right) right[index] *= scale;
    if (right) energy += right[index] ** 2;
    for (const stem of stemTracks) {
      stem.left[index] *= scale;
      if (stem.right) stem.right[index] *= scale;
    }
  }
  const rms = Math.sqrt(energy / Math.max(1, output.length * (right ? 2 : 1)));
  return { left: output, right, peak, rms, clipped, voices, dropped, merged, busLevels, ...(stems && { stems }), ...(groupStems && { groupStems }) };
}

export function decodeWav(bytes) {
  const view = new DataView(bytes);
  const text = (offset) => Array.from({ length: 4 }, (_, index) => String.fromCharCode(view.getUint8(offset + index))).join('');
  if (view.byteLength < 44 || text(0) !== 'RIFF' || text(8) !== 'WAVE') throw new Error('Invalid WAV header.');

  let format;
  let data;
  let loop;
  for (let offset = 12; offset + 8 <= view.byteLength;) {
    const length = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > view.byteLength) throw new Error('Truncated WAV chunk.');
    if (text(offset) === 'fmt ' && length >= 16) {
      format = {
        encoding: view.getUint16(start, true), channels: view.getUint16(start + 2, true),
        rate: view.getUint32(start + 4, true), bits: view.getUint16(start + 14, true),
      };
    }
    if (text(offset) === 'data') data = { start, length };
    if (text(offset) === 'smpl' && length >= 60 && view.getUint32(start + 28, true) > 0 && view.getUint32(start + 40, true) === 0) {
      loop = { start: view.getUint32(start + 44, true), end: view.getUint32(start + 48, true) + 1 };
    }
    offset = start + length + length % 2;
  }
  const depth = format?.bits / 8;
  const supported = format?.encoding === 1 && [2, 3].includes(depth) || format?.encoding === 3 && depth === 4;
  if (!data || !supported || ![1, 2].includes(format.channels)
      || format.rate < 8000 || format.rate > 192000 || data.length % (depth * format.channels)) {
    throw new Error('Use mono or stereo PCM16, PCM24, or 32-bit float WAV.');
  }
  const samples = new Float32Array(data.length / (depth * format.channels));
  const left = format.channels === 2 && new Float32Array(samples.length);
  const right = left && new Float32Array(samples.length);
  function sample(offset) {
    if (depth === 2) return view.getInt16(offset, true) / 32768;
    if (depth === 3) return (view.getInt8(offset + 2) * 65536 + view.getUint16(offset, true)) / 8388608;
    const value = view.getFloat32(offset, true);
    return Number.isFinite(value) ? value : 0;
  }
  for (let frame = 0; frame < samples.length; frame++) {
    const offset = data.start + depth * frame * format.channels;
    const first = sample(offset);
    if (left) {
      left[frame] = first;
      right[frame] = sample(offset + depth);
    }
    samples[frame] = left ? (first + right[frame]) / 2 : first;
  }
  return { samples, rate: format.rate, ...(left && { left, right }),
    ...(loop?.end > loop?.start + 1 && loop.end <= samples.length && { loop }) };
}

export const decodePCM16Wav = decodeWav;
