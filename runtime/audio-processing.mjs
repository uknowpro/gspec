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
