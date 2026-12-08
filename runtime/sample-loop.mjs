import { sampleChannels, snapSampleIndex, waveformStats } from './audio-processing.mjs';

export function sampleWindow(event, source) {
  let end = event.sampleEnd == null ? source.samples.length : Math.min(source.samples.length, Math.round(event.sampleEnd * source.rate / 1000));
  let start = Math.min(end, Math.round((event.sampleStart ?? 0) * source.rate / 1000));
  if (event.trimSnap && end > start) {
    const radius = Math.round(event.trimSnap * source.rate / 1000);
    const samples = sampleChannels(event, source).main;
    const snappedStart = start > 0 ? snapSampleIndex(samples, start, radius) : start;
    const snappedEnd = end < samples.length ? snapSampleIndex(samples, end, radius) : end;
    if (snappedStart < snappedEnd) { start = snappedStart; end = snappedEnd; }
  }
  const length = end - start;
  const embedded = source.loop;
  const authored = event.sampleLoopIn != null || event.sampleLoopOut != null;
  const loopIn = event.sampleLoopIn ?? embedded?.start ?? start;
  const loopOut = event.sampleLoopOut ?? embedded?.end ?? end;
  const sustain = Boolean(event.sampleLoop && (authored || embedded) && loopIn >= start && loopOut <= end && loopOut > loopIn + 1);
  const size = sustain ? loopOut - loopIn : length;
  const crossfade = event.sampleLoop ? Math.min(Math.floor(size / 2), event.sampleLoopFade ?? Math.round((event.sampleCrossfade ?? 0) * source.rate / 1000)) : 0;
  return { start, end, length, crossfade, sustain, loopIn: sustain ? loopIn : start, loopOut: sustain ? loopOut : end,
    ...(event.sampleLoopPhase && { loopPhase: size ? event.sampleLoopPhase % Math.max(1, size - crossfade) : 0 }),
    ...(event.sampleExitPhase && sustain && { exitPhase: Math.min(event.sampleExitPhase, Math.max(0, end - loopOut - 2)) }) };
}

export function sampleAttackPlayback(event, sustainSpeed) {
  if (!event.sampleAttackSpan) return undefined;
  const hold = event.sampleAttackSpan / 1000;
  const ramp = 0.008;
  const attackSpeed = 2 ** ((event.sampleAttackTune ?? 0) / 12);
  const slope = (sustainSpeed - attackSpeed) / ramp;
  const attackEnd = hold * attackSpeed;
  const rampEnd = attackEnd + ramp * (attackSpeed + sustainSpeed) / 2;
  return {
    position(time) {
      if (time <= hold) return time * attackSpeed;
      const local = time - hold;
      if (local < ramp) return attackEnd + local * (attackSpeed + slope * local / 2);
      return rampEnd + (local - ramp) * sustainSpeed;
    },
    duration(length) {
      if (length <= attackEnd) return length / attackSpeed;
      if (length >= rampEnd) return hold + ramp + (length - rampEnd) / sustainSpeed;
      const distance = length - attackEnd;
      return hold + 2 * distance / (attackSpeed + Math.sqrt(attackSpeed ** 2 + 2 * slope * distance));
    },
  };
}

function interpolate(samples, position, end, next = 0) {
  const index = Math.floor(position);
  const blend = position - index;
  return (samples[index] ?? 0) * (1 - blend) + (index + 1 < end ? samples[index + 1] : next) * blend;
}

export function readSample(samples, window, time, loop, resumed = 0, released = 0) {
  const { start, end, length, crossfade, loopIn, loopOut, sustain } = window;
  if (!length) return 0;
  const playback = start + time + resumed;
  if (!loop) return playback < end ? interpolate(samples, playback, end) : 0;
  const repeat = loopOut - loopIn - crossfade;
  const headStart = loopIn + crossfade + (window.loopPhase ?? 0);
  const shifted = playback < loopOut ? playback : loopIn + crossfade + (playback - loopOut + (window.loopPhase ?? 0)) % repeat;
  const position = shifted;
  const head = samples[headStart] ?? 0;
  let value = interpolate(samples, position, loopOut, head);
  if (crossfade && position >= loopOut - crossfade) {
    const overlap = position - loopOut + crossfade;
    const next = window.loopPhase ? loopIn + (overlap + window.loopPhase) % (loopOut - loopIn) : loopIn + overlap;
    value += (interpolate(samples, next, loopOut, samples[loopIn]) - value) * overlap / crossfade;
  }
  if (!(sustain && released > 0)) return value;
  const tail = loopOut + (window.exitPhase ?? 0) + released;
  if (tail >= end) return 0;
  const blend = Math.min(1, released / Math.min(end - loopOut, Math.max(16, crossfade)));
  return value * (1 - blend) + interpolate(samples, tail, end) * blend;
}

export function inspectLoop(samples, start, end, rate, overlap = 0) {
  if (!samples?.length || end <= start + 1 || start < 0 || end > samples.length) return undefined;
  const width = Math.max(1, Math.min(Math.floor((end - start) / 2), Math.round(rate * 0.012)));
  const head = waveformStats(samples, start, start + width);
  const tail = waveformStats(samples, end - width, end);
  const jump = Math.abs(samples[start] - samples[end - 1]);
  const slopeChange = Math.abs(samples[start + 1] - samples[start] - (samples[end - 1] - samples[end - 2]));
  let shared = 0;
  for (let index = 0; index < width; index++) shared += samples[start + index] * samples[end - width + index];
  const correlation = head.rms && tail.rms ? shared / (width * head.rms * tail.rms) : 0;
  const energyDeltaDb = 20 * Math.log10((head.rms + 1e-6) / (tail.rms + 1e-6));
  return { start, end, overlap, jump, slopeChange, correlation, energyDeltaDb,
    clickRisk: !overlap && jump > Math.max(0.018, Math.max(head.rms, tail.rms) * 0.85) };
}

export function audioLoopMetadata(plan, mix, rate, assets) {
  const loop = plan?.loop && mix?.length > 1 ? inspectLoop(mix, 0, mix.length, rate) : undefined;
  const sources = [];
  const visited = new Set();
  for (const event of plan?.events ?? []) {
    if (event.audio !== 'sample' || !event.sampleLoop) continue;
    const source = assets.get(event.sample);
    if (!source) continue;
    const { start, end, loopIn, loopOut, crossfade, sustain } = sampleWindow(event, source);
    const cue = event.name ?? event.id.split(':')[0];
    const key = `${cue}:${event.sample}:${loopIn}:${loopOut}:${crossfade}`;
    if (visited.has(key)) continue;
    visited.add(key);
    const seam = inspectLoop(source.samples, loopIn, loopOut, source.rate, crossfade);
    if (seam) sources.push({ cue, file: event.sample, rate: source.rate, ...seam,
      ...(sustain && { introSamples: loopIn - start, tailSamples: end - loopOut, releaseMs: event.sampleReleaseAt }) });
  }
  return loop || sources.length ? { version: 1, rate, ...(loop && { loop }), sources } : undefined;
}
