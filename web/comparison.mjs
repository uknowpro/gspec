export function alignComparisonAudio(mix, offset, duration, rate) {
  const shift = Math.round(offset * rate);
  const length = Math.round(duration * rate);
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

function audibleRms(mix, rate) {
  const channels = mix.right ? [mix.left, mix.right] : [mix.left];
  const width = Math.max(1, Math.floor(rate * 0.04));
  let energy = 0;
  let total = 0;
  for (let start = 0; start < mix.left.length; start += width) {
    const end = Math.min(start + width, mix.left.length);
    const count = (end - start) * channels.length;
    let sum = 0;
    for (const channel of channels) for (let i = start; i < end; i++) sum += channel[i] ** 2;
    if (sum / count > 1e-5) {
      energy += sum;
      total += count;
    }
  }
  return total ? Math.sqrt(energy / total) : 0;
}

export function matchComparisonAudio(mix, reference, rate) {
  const own = audibleRms(mix, rate);
  const other = audibleRms(reference, rate);
  if (!own || !other || own <= other) return mix;
  const compensation = other / own;
  return { ...mix, left: mix.left.map((value) => value * compensation), right: mix.right?.map((value) => value * compensation) ?? null,
    rms: mix.rms * compensation, compensation };
}
