export { parseSpec, SpecError } from './spec.mjs';

export function synthesize(sound, sampleRate = 44100) {
  const samples = new Float32Array(Math.round(sound.duration * sampleRate / 1000));
  let phase = 0;
  let seed = 1487;
  const noiseMix = sound.noise / 100;
  const noiseDuration = Math.min(0.045, sound.duration / 1000);

  for (let index = 0; index < samples.length; index++) {
    const time = index / sampleRate;
    const progress = index / (samples.length - 1);
    const frequency = sound.from * (sound.to / sound.from) ** progress;
    const oscillator = sound.wave === 'sine' ? Math.sin(phase) : 2 / Math.PI * Math.asin(Math.sin(phase));
    const envelope = Math.min(1, time / 0.003) * (1 - progress) ** 2;
    const noiseEnvelope = Math.min(1, time / 0.001) * Math.max(0, 1 - time / noiseDuration) ** 3;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;

    samples[index] = oscillator * envelope * (0.68 - noiseMix * 0.32) + noise * noiseEnvelope * noiseMix * 0.7;
    phase += 2 * Math.PI * frequency / sampleRate;
  }

  return samples;
}

export function synthesizeEffect(effect, sampleRate = 44100) {
  const impact = synthesize(effect.sound, sampleRate);
  if (!effect.cinematic) return impact;

  const lead = Math.round(effect.cinematic.windup * sampleRate / 1000);
  const samples = new Float32Array(lead + impact.length);
  for (let index = 0; index < lead; index++) {
    const time = index / sampleRate;
    const progress = index / lead;
    const phase = 2 * Math.PI * time * effect.sound.from * (0.44 + progress * 0.76);
    const envelope = Math.sin(progress * Math.PI) ** 1.4;
    samples[index] = envelope * (Math.sin(phase) * 0.13 + Math.sin(phase * 2.02) * 0.045 + Math.sin(phase * 3.04) * 0.022);
  }

  const echoes = [0.053, 0.097, 0.173].map((delay) => Math.round(delay * sampleRate));
  const noiseMix = effect.sound.noise / 100;
  const pitch = effect.sound.from;

  for (let index = 0; index < impact.length; index++) {
    const time = index / sampleRate;
    const progress = index / (impact.length - 1);
    const enter = Math.min(1, time * 1750);
    const tail = (1 - progress) ** 1.5;
    const metal = Math.sin(2 * Math.PI * pitch * 7.17 * time) * Math.exp(-time * 22) * 0.19;
    const shimmer = Math.sin(2 * Math.PI * pitch * 2.73 * time) * Math.sin(time * 34) * Math.exp(-time * 4.1) * 0.11;
    const body = Math.sin(2 * Math.PI * time * (effect.sound.to * 1.9 + Math.exp(-time * 5) * pitch * 0.4)) * Math.exp(-time * 4.2) * 0.23;
    const reflection = echoes.reduce((sum, delay, echo) => sum + (impact[index - delay] ?? 0) * (0.15 - echo * 0.032), 0);
    const mixed = (impact[index] * 0.8 + body + reflection + metal * noiseMix + shimmer) * tail * enter;
    samples[lead + index] = Math.tanh(mixed * 1.35);
  }

  return samples;
}

export function synthesizeStorm(effect, strikes, sampleRate = 44100) {
  const base = synthesizeEffect(effect, sampleRate);
  const crackDuration = Math.min(0.19, effect.sound.duration / 1000);
  const end = Math.round((strikes.at(-1).time + crackDuration + 0.13) * sampleRate);
  const samples = new Float32Array(Math.max(base.length, end));
  samples.set(base);

  for (const [index, strike] of strikes.entries()) {
    const offset = Math.round(strike.time * sampleRate);
    const level = index === 0 ? 0.39 : 0.19;
    const pitch = 360 + strike.tile * 19;
    let seed = 8111 + strike.tile * 167;
    let previous = 0;

    for (let sample = 0; sample < crackDuration * sampleRate; sample++) {
      const time = sample / sampleRate;
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const high = noise - previous * 0.74;
      previous = noise;
      const fade = Math.min(1, time * 2100) * (1 - time / crackDuration) ** 1.6;
      const arc = Math.sin(Math.PI * 2 * (pitch * time + 62 * (1 - Math.exp(-time * 22))));
      const bang = (high * Math.exp(-time * 39) + arc * 0.29 * Math.exp(-time * 17)) * fade;
      samples[offset + sample] += bang * level;
      samples[offset + sample + Math.round(sampleRate * 0.128)] += bang * level * 0.24;
    }
  }

  for (let index = 0; index < samples.length; index++) {
    samples[index] = Math.tanh(samples[index] * 1.12);
  }

  return samples;
}

export function encodeWav(samples, sampleRate, right, format = 'pcm16', loop) {
  if (right && right.length !== samples.length) throw new RangeError('WAV channel lengths must match.');
  if (loop && (!Number.isInteger(loop.start) || !Number.isInteger(loop.end) || loop.start < 0 ||
    loop.end <= loop.start + 1 || loop.end > samples.length)) throw new RangeError('WAV loop must cover at least two sample frames within the audio.');
  const bytes = format === 'pcm16' ? 2 : format === 'pcm24' ? 3 : format === 'float32' ? 4 : 0;
  if (!bytes) throw new RangeError('Choose pcm16, pcm24, or float32.');
  const channels = right ? 2 : 1;
  const stride = channels * bytes;
  const dataSize = samples.length * stride;
  const padding = dataSize % 2;
  const samplerSize = loop ? 68 : 0;
  const view = new DataView(new ArrayBuffer(44 + dataSize + padding + samplerSize));
  const writeText = (offset, value) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
  };

  writeText(0, 'RIFF');
  view.setUint32(4, view.byteLength - 8, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format === 'float32' ? 3 : 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * stride, true);
  view.setUint16(32, stride, true);
  view.setUint16(34, bytes * 8, true);
  writeText(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let index = 0; index < samples.length; index++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, (channel ? right : samples)[index]));
      const offset = 44 + index * stride + channel * bytes;
      if (format === 'float32') view.setFloat32(offset, Number.isFinite(sample) ? sample : 0, true);
      else if (format === 'pcm16') view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
      else {
        const quantized = Math.round(sample * (sample < 0 ? 8388608 : 8388607));
        view.setUint16(offset, quantized & 0xffff, true);
        view.setUint8(offset + 2, quantized >>> 16 & 0xff);
      }
    }
  }

  if (loop) {
    const chunk = 44 + dataSize + padding;
    writeText(chunk, 'smpl');
    view.setUint32(chunk + 4, samplerSize - 8, true);
    view.setUint32(chunk + 16, Math.round(1e9 / sampleRate), true);
    view.setUint32(chunk + 20, 60, true);
    view.setUint32(chunk + 36, 1, true);
    view.setUint32(chunk + 52, loop.start, true);
    view.setUint32(chunk + 56, loop.end - 1, true);
  }

  return view.buffer;
}
