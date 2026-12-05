import { seededRandom, valueAt } from './timeline.mjs';

const tau = Math.PI * 2;
const voiceLength = { impact: 0.34, thunder: 1.45, bell: 0.43, rain: 2, whoosh: 0.52 };

function oscillator(frequency, time) {
  return Math.sin(frequency * tau * time);
}

function makeVoice(event, rate, source) {
  const seconds = Math.min(event.lifetime / 1000, source ? source.samples.length / source.rate : voiceLength[event.audio] ?? 0);
  const voice = new Float32Array(Math.round(seconds * rate));
  const random = seededRandom(event.seed);
  const basePitch = event.pitch ?? 370 + event.seed % 250;
  let filtered = 0;

  for (let index = 0; index < voice.length; index++) {
    const time = index / rate;
    const phase = time / seconds;
    const pitch = valueAt(event, 'pitch', time * 1000, basePitch);
    const noise = random() * 2 - 1;
    filtered += (noise - filtered) * 0.08;
    const fade = Math.min(1, time * 600, (seconds - time) * 140);
    let value;
    if (source) {
      const offset = time * source.rate;
      const start = Math.floor(offset);
      value = (source.samples[start] ?? 0) * (1 - (offset - start)) + (source.samples[start + 1] ?? 0) * (offset - start);
    } else {
      switch (event.audio) {
        case 'impact':
          value = (noise * Math.exp(-time * 33) * 0.52 + oscillator(85 - time * 105, time) * 0.55) * Math.exp(-time * 8);
          break;
        case 'thunder':
          value = (filtered * 0.85 + oscillator(49 - phase * 22, time) * 0.42) * (1 - phase) ** 2 + noise * Math.exp(-time * 30) * 0.24;
          break;
        case 'bell':
          value = (oscillator(pitch, time) * 0.65 + oscillator(pitch * 2.01, time) * 0.20 + oscillator(pitch * 3.77, time) * 0.13) * Math.exp(-time * 12);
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
    voice[index] = value * fade * valueAt(event, 'gain', time * 1000, event.gain ?? 0.8);
  }
  return voice;
}

export function mixTimelineAudio(plan, rate = 44100, assets = new Map()) {
  const audible = plan.events.filter((event) => event.audio !== 'none');
  if (!audible.length) return new Float32Array(0);
  const output = new Float32Array(Math.round(plan.duration * rate / 1000));
  if (!output.length) return output;

  for (const event of audible) {
    const source = assets.get(event.sample);
    if (event.audio === 'sample' && !source) continue;
    const voice = makeVoice(event, rate, source);
    const start = Math.round(event.time * rate / 1000);
    const count = plan.loop ? voice.length : Math.min(voice.length, output.length - start);
    for (let index = 0; index < count; index++) output[(start + index) % output.length] += voice[index];
  }

  let peak = 0.9;
  for (const value of output) peak = Math.max(peak, Math.abs(value));
  const cutoff = plan.loop ? 0 : Math.min(output.length, Math.round(rate * 0.008));
  for (let index = 0; index < output.length; index++) {
    const endFade = cutoff ? Math.min(1, (output.length - 1 - index) / cutoff) : 1;
    output[index] *= endFade * 0.9 / peak;
  }
  return output;
}

export function decodePCM16Wav(bytes) {
  const view = new DataView(bytes);
  const text = (offset) => Array.from({ length: 4 }, (_, index) => String.fromCharCode(view.getUint8(offset + index))).join('');
  if (view.byteLength < 44 || text(0) !== 'RIFF' || text(8) !== 'WAVE') throw new Error('Invalid WAV header.');

  let format;
  let data;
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
    offset = start + length + length % 2;
  }
  if (!data || format?.encoding !== 1 || format.bits !== 16 || ![1, 2].includes(format.channels)
      || format.rate < 8000 || format.rate > 192000 || data.length % (2 * format.channels)) {
    throw new Error('Use mono or stereo 16-bit PCM WAV.');
  }
  const samples = new Float32Array(data.length / (2 * format.channels));
  for (let frame = 0; frame < samples.length; frame++) {
    let mixed = 0;
    for (let channel = 0; channel < format.channels; channel++) {
      mixed += view.getInt16(data.start + 2 * (frame * format.channels + channel), true);
    }
    samples[frame] = mixed / (32768 * format.channels);
  }
  return { samples, rate: format.rate };
}
