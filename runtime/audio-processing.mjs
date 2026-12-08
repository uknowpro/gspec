const tau = Math.PI * 2;

export function snapSampleIndex(samples, index, radius) {
  if (samples.length < 2 || !radius) return index;
  const from = Math.max(1, index - radius);
  const to = Math.min(samples.length - 1, index + radius);
  let best = index;
  let score = Infinity;
  for (let i = from; i <= to; i++) {
    const previous = samples[i - 1];
    const y = samples[i];
    if (y * previous > 0) continue;
    const next = Math.abs(i - index) / radius + Math.abs(y) * 0.35;
    if (next < score) {
      best = i;
      score = next;
    }
  }
  return best;
}

export function sampleChannels(event, source) {
  if (!source?.left || !source.right) return { main: source?.samples };
  switch (event.sampleChannels) {
    case 'stereo': return { main: source.left, second: source.right };
    case 'swap': return { main: source.right, second: source.left };
    case 'left': return { main: source.left };
    case 'right': return { main: source.right };
    case 'side': return { main: source.left, subtract: source.right };
    default: return { main: source.samples };
  }
}

export function voiceProcessor(event, rate) {
  if (!event.removeDC && !event.noiseGate && !event.eqLow && !event.eqHigh && !event.compression && !event.occludedCutoff) return undefined;
  const lowFactor = 1 - Math.exp(-tau * 190 / rate);
  const highFactor = 1 - Math.exp(-tau * 2750 / rate);
  const dcFactor = 1 - Math.exp(-tau * 17 / rate);
  const screenFactor = event.occludedCutoff ? 1 - Math.exp(-tau * event.occludedCutoff / rate) : 0;
  const lowGain = 10 ** ((event.eqLow ?? 0) / 20) - 1;
  const highGain = 10 ** ((event.eqHigh ?? 0) / 20) - 1;
  const ratio = 1 + (event.compression ?? 0) / 15;
  const threshold = 10 ** ((event.compressAt ?? -18) / 20);
  const gate = event.noiseGate ? 10 ** (event.noiseGate / 20) : 0;
  const rise = 1 - Math.exp(-1 / (rate * 0.004));
  const fall = 1 - Math.exp(-1 / (rate * 0.055));
  let dc = 0;
  let lows = 0;
  let highs = 0;
  let blocked = 0;
  let envelope = 0;
  return (sample) => {
    if (event.removeDC) {
      dc += (sample - dc) * dcFactor;
      sample -= dc;
    }
    lows += (sample - lows) * lowFactor;
    highs += (sample - highs) * highFactor;
    sample += lows * lowGain + (sample - highs) * highGain;
    if (screenFactor) {
      blocked += (sample - blocked) * screenFactor;
      sample = blocked;
    }
    const amplitude = Math.abs(sample);
    envelope += (amplitude - envelope) * (amplitude > envelope ? rise : fall);
    if (gate && envelope < gate) sample *= (envelope / gate) ** 2;
    if (ratio > 1 && envelope > threshold) sample *= (threshold / envelope) ** (1 - 1 / ratio);
    return sample;
  };
}

export function waveformStats(samples, from = 0, to = samples.length) {
  let peak = 0;
  let energy = 0;
  let dc = 0;
  let clipped = 0;
  for (let index = from; index < to; index++) {
    const value = samples[index];
    peak = Math.max(peak, Math.abs(value));
    energy += value ** 2;
    dc += value;
    if (Math.abs(value) >= 0.999) clipped++;
  }
  const count = Math.max(1, to - from);
  const rms = Math.sqrt(energy / count);
  return { peak, rms, dc: dc / count, clipped };
}

export function stereoFoldReport(left, right) {
  let mono = 0, cross = 0, leftEnergy = 0, rightEnergy = 0;
  for (let index = 0; index < left.length; index++) {
    const l = left[index], r = right?.[index] ?? l;
    leftEnergy += l * l;
    rightEnergy += r * r;
    cross += l * r;
    mono += ((l + r) / 2) ** 2;
  }
  const stereo = (leftEnergy + rightEnergy) / 2;
  return {
    correlation: leftEnergy && rightEnergy ? cross / Math.sqrt(leftEnergy * rightEnergy) : 0,
    retainedEnergy: stereo ? mono / stereo : 1,
    cancellation: Boolean(stereo && mono / stereo < 0.25),
  };
}

export function mixedBusStats(track, limiter, rate) {
  const left = waveformStats(track.left);
  const right = track.right && waveformStats(track.right);
  return { peak: Math.max(left.peak, right?.peak ?? 0), rms: right ? Math.sqrt((left.rms ** 2 + right.rms ** 2) / 2) : left.rms,
    ...(limiter && { ...limiter, limitedMs: limiter.limitedFrames * 1000 / rate }) };
}

export function auditSound(samples, rate) {
  const stats = waveformStats(samples);
  const filter = 1 - Math.exp(-tau * 3100 / rate);
  let low = 0, highEnergy = 0, openingStep = Math.abs(samples[0] ?? 0);
  let closingStep = Math.abs(samples.at(-1) ?? 0);
  const edge = Math.max(1, Math.round(rate * 0.0007));
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    low += (value - low) * filter;
    highEnergy += (value - low) ** 2;
    if (i && i < edge) openingStep = Math.max(openingStep, Math.abs(value - samples[i - 1]));
    if (i && i > samples.length - edge) closingStep = Math.max(closingStep, Math.abs(value - samples[i - 1]));
  }
  const highResponse = 2 * (1 - filter) / (2 - filter);
  const highShare = stats.rms && highResponse > 0 ? Math.min(1, highEnergy / ((stats.rms * highResponse) ** 2 * samples.length)) : 0;
  return { ...stats, samples: samples.length, durationMs: samples.length * 1000 / rate, highShare, openingStep, closingStep,
    silent: stats.peak < 0.0001, sharpStart: openingStep > 0.18, sharpEnd: closingStep > 0.18, bright: highShare > 0.45 };
}

export function audibleEnergy(mix, rate) {
  const channels = mix.right ? [mix.left, mix.right] : [mix.left];
  const width = Math.max(1, Math.floor(rate * 0.04));
  const highPass = 1 - Math.exp(-tau * Math.min(72, rate * 0.10) / rate);
  const highShelf = 1 - Math.exp(-tau * Math.min(1480, rate * 0.23) / rate);
  const states = channels.map(() => ({ dc: 0, mid: 0 }));
  let energy = 0, total = 0;
  for (let start = 0; start < mix.left.length; start += width) {
    const end = Math.min(start + width, mix.left.length);
    const count = (end - start) * channels.length;
    let sum = 0;
    for (const [index, channel] of channels.entries()) {
      const state = states[index];
      for (let i = start; i < end; i++) {
        const value = channel[i];
        state.dc += (value - state.dc) * highPass;
        const band = value - state.dc;
        state.mid += (band - state.mid) * highShelf;
        sum += (band + (band - state.mid) * 0.45) ** 2;
      }
    }
    if (sum / count > 1e-5) { energy += sum; total += count; }
  }
  return total ? Math.sqrt(energy / total) : 0;
}

export function auditionGain(samples, rate, target = 0.08, ceiling = 0.88) {
  const { peak } = waveformStats(samples);
  const energy = audibleEnergy({ left: samples }, rate);
  if (!energy || !peak) return 1;
  return Math.min(4, ceiling / peak, target / energy);
}

export function speakerBand(samples, rate) {
  const high = 1 - Math.exp(-tau * 320 / rate);
  const low = 1 - Math.exp(-tau * Math.min(3950, rate * .40) / rate);
  let bass = 0, secondBass = 0, mid = 0;
  return samples.map((sample) => {
    bass += (sample - bass) * high;
    secondBass += (sample - bass - secondBass) * high;
    mid += (sample - bass - secondBass - mid) * low;
    return mid;
  });
}

export function soundFingerprint(samples, rate) {
  const band = (cutoff) => 1 - Math.exp(-tau * cutoff / rate);
  const lower = band(240), upper = band(Math.min(2700, rate / 3));
  const size = Math.max(1, Math.round(rate * .03));
  const shape = new Float32Array(24);
  let low = 0, mid = 0, energy = 0;
  for (let i = 0; i < Math.min(samples.length, size * 8); i++) {
    const point = samples[i];
    low += (point - low) * lower;
    mid += (point - mid) * upper;
    const slot = Math.floor(i / size) * 3;
    shape[slot] += low ** 2;
    shape[slot + 1] += (mid - low) ** 2;
    shape[slot + 2] += (point - mid) ** 2;
    energy += low ** 2 + (mid - low) ** 2 + (point - mid) ** 2;
  }
  return { shape, energy };
}

export function compareTimbre(first, second) {
  if (!first.energy || !second.energy) return first.energy || second.energy ? 1 : 0;
  const fraction = first.shape.reduce((sum, energy, i) => sum + Math.sqrt(energy * second.shape[i] / (first.energy * second.energy)), 0);
  return Math.sqrt(Math.max(0, 1 - fraction));
}

const truePeakKernels = [.25, .50, .75].map((phase) => {
  const weights = Array.from({ length: 12 }, (_, index) => {
    const x = index - 5 - phase;
    return Math.sin(Math.PI * x) / (Math.PI * x) * (0.5 + 0.5 * Math.cos(Math.PI * x / 6));
  });
  const sum = weights.reduce((total, weight) => total + weight, 0);
  return weights.map((weight) => weight / sum);
});

export function truePeak(samples) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    peak = Math.max(peak, Math.abs(samples[i]));
    if (i + 1 >= samples.length) continue;
    for (const taps of truePeakKernels) {
      let value = 0;
      for (let j = 0; j < taps.length; j++) value += taps[j] * (samples[i + j - 5] ?? 0);
      peak = Math.max(peak, Math.abs(value));
    }
  }
  return peak;
}

export function soundMeter(track, rate) {
  return { ...mixedBusStats(track, null, rate), truePeak: Math.max(truePeak(track.left), track.right ? truePeak(track.right) : 0),
    audibleRms: audibleEnergy(track, rate) };
}

export function lowBandOverlap(stems, rate, { cutoff = 160, windowMs = 75, minimumRms = 0.032 } = {}) {
  if (stems.size < 2) return [];
  const width = Math.max(1, Math.round(rate * windowMs / 1000));
  const alpha = 1 - Math.exp(-tau * Math.min(cutoff, rate / 3) / rate);
  const tracks = [...stems].map(([name, { left, right }]) => ({ name, left, right, lowLeft: 0, lowRight: 0 }));
  const length = Math.max(...tracks.map(({ left }) => left.length));
  const windows = [];
  for (let start = 0; start < length; start += width) {
    const end = Math.min(length, start + width);
    const active = [];
    for (const track of tracks) {
      let energy = 0;
      const channels = track.right ? 2 : 1;
      for (let index = start; index < end; index++) {
        track.lowLeft += ((track.left[index] ?? 0) - track.lowLeft) * alpha;
        energy += track.lowLeft ** 2;
        if (track.right) {
          track.lowRight += ((track.right[index] ?? 0) - track.lowRight) * alpha;
          energy += track.lowRight ** 2;
        }
      }
      const rms = Math.sqrt(energy / ((end - start) * channels));
      if (rms >= minimumRms) active.push({ name: track.name, rms });
    }
    if (active.length > 1) {
      active.sort((a, b) => b.rms - a.rms);
      windows.push({ startMs: start * 1000 / rate, endMs: end * 1000 / rate, stems: active });
    }
  }
  return windows;
}
