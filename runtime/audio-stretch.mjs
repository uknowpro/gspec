export function stretchWithPitch(samples, count, rate, sourceOffset) {
  const output = new Float32Array(count);
  const hop = Math.max(8, Math.round(rate * 0.018));
  const search = Math.max(2, Math.round(rate * 0.008));
  const stride = Math.max(1, Math.floor(rate / 8000));
  for (let index = 0; index < count; index += hop) {
    const nominal = Math.max(0, Math.round(sourceOffset(index)));
    let source = nominal;
    const overlap = Math.min(hop, count - index);
    if (index && nominal < samples.length) {
      let score = -Infinity;
      for (let candidate = Math.max(0, nominal - search); candidate <= Math.min(samples.length - 1, nominal + search); candidate += stride) {
        let correlation = 0;
        let energy = 0;
        for (let sample = 0; sample < overlap; sample += 8) {
          const value = samples[candidate + sample] ?? 0;
          correlation += output[index + sample] * value;
          energy += value * value;
        }
        const rank = energy ? correlation / Math.sqrt(energy) - 0.0001 * Math.abs(candidate - nominal) : -Infinity;
        if (rank > score) { score = rank; source = candidate; }
      }
    }
    for (let sample = 0; sample < Math.min(2 * hop, count - index); sample++) {
      const value = samples[source + sample] ?? 0;
      if (!index || sample >= hop) output[index + sample] = value;
      else output[index + sample] += (value - output[index + sample]) * (0.5 - Math.cos(Math.PI * sample / hop) / 2);
    }
  }
  return output;
}
