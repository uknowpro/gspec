const channels = ['motion', 'visual', 'camera', 'audio'];

function rateAt({ at, length, rate, ramp }, time) {
  if (!ramp) return rate / 100;
  const edge = Math.min(time - at, at + length - time, ramp);
  return 1 + (rate / 100 - 1) * edge / ramp;
}

export function planClocks(definitions = []) {
  const clocks = {};
  for (const channel of channels) {
    const regions = definitions.filter((row) => row.channel === channel).sort((a, b) => a.at - b.at);
    if (!regions.length) continue;
    const spans = [];
    let added = 0;
    for (const region of regions) {
      const { at, length, ramp } = region;
      const edges = ramp ? [...new Set([at, at + ramp, at + length - ramp, at + length])] : [at, at + length];
      for (let i = 1; i < edges.length; i++) {
        const start = edges[i - 1];
        const end = edges[i];
        const rate = rateAt(region, start);
        const slope = (rateAt(region, end) - rate) / (end - start);
        spans.push({ start, end, added, rate, slope });
        added += (rate - 1) * (end - start) + slope * (end - start) ** 2 / 2;
      }
    }
    clocks[channel] = { spans, added, ...(channel === 'audio' && regions[0].pitchMode === 'keep' && { keepPitch: true }) };
  }
  return clocks;
}

function localTime(clock, time) {
  const { spans, added } = clock;
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (time < spans[middle].end) high = middle;
    else low = middle + 1;
  }
  const span = spans[low];
  if (!span) return time + added;
  const elapsed = Math.max(0, time - span.start);
  return time + span.added + (span.rate - 1) * elapsed + span.slope * elapsed ** 2 / 2;
}

export function clockElapsed(clock, start, end, loopLength) {
  if (!clock) return end - start;
  if (!loopLength || end <= loopLength) return localTime(clock, end) - localTime(clock, start);
  const cycles = Math.floor(end / loopLength) - Math.floor(start / loopLength);
  return localTime(clock, end % loopLength) - localTime(clock, start % loopLength) + localTime(clock, loopLength) * cycles;
}

export function wallDuration(clock, start, localDuration, limit, loopLength) {
  if (!localDuration || !limit) return 0;
  if (!clock) return Math.min(limit, localDuration);
  if (clockElapsed(clock, start, start + limit, loopLength) < localDuration) return limit;
  let low = 0;
  let high = limit;
  for (let index = 0; index < 28; index++) {
    const middle = (low + high) / 2;
    if (clockElapsed(clock, start, start + middle, loopLength) < localDuration) low = middle;
    else high = middle;
  }
  return high;
}
