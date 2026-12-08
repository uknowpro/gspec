export function frameCoverage(data) {
  let active = 0;
  let opaque = 0;
  for (let index = 3; index < data.length; index += 4) {
    active += Number(data[index] > 0);
    opaque += Number(data[index] === 255);
  }
  return { active, opaque, pixels: data.length / 4 };
}

export function summarizeCoverage(frames) {
  const fraction = (active, pixels) => pixels ? Number((active / pixels).toFixed(6)) : 0;
  return {
    frames: frames.length, nonempty: frames.filter(({ active }) => active > 0).length,
    peakCoverage: Math.max(0, ...frames.map(({ active, pixels }) => fraction(active, pixels))),
    meanCoverage: fraction(frames.reduce((sum, { active }) => sum + active, 0), frames.reduce((sum, { pixels }) => sum + pixels, 0)),
    meanOpaque: fraction(frames.reduce((sum, { opaque }) => sum + opaque, 0), frames.reduce((sum, { pixels }) => sum + pixels, 0)),
  };
}

export function audioOnsets(left, right, rate, { threshold = 0.025, minimumGapMs = 45 } = {}) {
  const onsets = [];
  let previous = -Infinity;
  const gap = Math.round(rate * minimumGapMs / 1000);
  for (let index = 0; index < left.length; index++) {
    if (Math.max(Math.abs(left[index]), Math.abs(right?.[index] ?? 0)) < threshold) continue;
    if (index - previous >= gap) onsets.push(Number((index * 1000 / rate).toFixed(3)));
    previous = index;
  }
  return onsets;
}

export function audioPeaks(left, right, rate, { threshold = 0.025, windowMs = 10 } = {}) {
  const window = Math.max(1, Math.round(rate * windowMs / 1000));
  const bins = [];
  for (let start = 0; start < left.length; start += window) {
    let amplitude = 0;
    let sample = start;
    for (let index = start, end = Math.min(start + window, left.length); index < end; index++) {
      const value = Math.max(Math.abs(left[index]), Math.abs(right?.[index] ?? 0));
      if (value > amplitude) { amplitude = value; sample = index; }
    }
    bins.push({ sample, amplitude });
  }
  return bins.flatMap(({ sample, amplitude }, index) => amplitude >= threshold && amplitude > (bins[index - 1]?.amplitude ?? 0) &&
    amplitude >= (bins[index + 1]?.amplitude ?? 0) ? [sample / rate] : []);
}

export function audioLandmarks(left, right, threshold = 0.025) {
  let first, last, peak;
  let amplitude = 0;
  for (let sample = 0; sample < left.length; sample++) {
    const current = Math.max(Math.abs(left[sample]), Math.abs(right?.[sample] ?? 0));
    if (current > amplitude) { amplitude = current; peak = sample; }
    if (current < threshold) continue;
    first ??= sample;
    last = sample;
  }
  return { first, last, peak, amplitude };
}

export function audioMarkerOffsets(markers, onsets, maximumMs = 120) {
  return markers.flatMap(({ name, timeMs }) => {
    const next = onsets.findIndex((onset) => onset >= timeMs);
    const upper = next < 0 ? undefined : onsets[next];
    const lower = next < 0 ? onsets.at(-1) : onsets[next - 1];
    const best = upper === undefined || lower !== undefined && timeMs - lower < upper - timeMs ? lower : upper;
    if (best === undefined || Math.abs(best - timeMs) > maximumMs) return [];
    return [{ name, timeMs, onsetMs: best, offsetMs: Number((best - timeMs).toFixed(3)) }];
  });
}
