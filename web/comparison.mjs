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
