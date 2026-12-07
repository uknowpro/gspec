import { audibleEnergy } from '../runtime/audio-processing.mjs';

export function alignComparisonAudio(mix, offset, duration, rate, playbackRate = 1) {
  const shift = Math.round(offset * rate);
  const length = Math.round(duration * rate);
  if (playbackRate !== 1) {
    const align = (channel) => {
      if (!channel) return null;
      const result = new Float32Array(length);
      for (let index = 0; index < length; index++) {
        const cursor = index * playbackRate + shift;
        if (cursor < 0 || cursor >= channel.length) continue;
        const from = Math.floor(cursor);
        result[index] = channel[from] + ((channel[from + 1] ?? 0) - channel[from]) * (cursor - from);
      }
      return result;
    };
    return { ...mix, left: align(mix.left), right: align(mix.right) };
  }
  if (!mix.left.length || (!shift && mix.left.length === length)) return mix;
  const start = Math.max(0, -shift);
  const end = Math.min(length, mix.left.length - shift);
  const align = (channel) => {
    if (!channel) return null;
    const aligned = new Float32Array(length);
    if (start < end) aligned.set(channel.subarray(start + shift, end + shift), start);
    return aligned;
  };
  return { ...mix, left: align(mix.left), right: align(mix.right) };
}

export function matchComparisonAudio(mix, reference, rate) {
  const own = audibleEnergy(mix, rate);
  const other = audibleEnergy(reference, rate);
  if (!own || !other || own <= other) return mix;
  const compensation = other / own;
  return { ...mix, left: mix.left.map((value) => value * compensation), right: mix.right?.map((value) => value * compensation) ?? null,
    rms: mix.rms * compensation, compensation };
}
