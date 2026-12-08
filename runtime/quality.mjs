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

export function frameTimingReport(layout) {
  let gap = 0;
  const duration = layout.frames.reduce((total, frame, index) => {
    gap = Math.max(gap, Math.abs(frame.timeMs - (index ? layout.frames[index - 1].timeMs + layout.frames[index - 1].durationMs : 0)));
    return total + frame.durationMs;
  }, 0);
  return { authoredMs: layout.durationMs, summedMs: duration, largestGapMs: gap, frameCount: layout.frames.length,
    driftMs: Math.abs(layout.durationMs - duration) };
}

export function alphaEdgeReport(left, right) {
  if (left.length !== right.length || left.length % 4) throw new RangeError('Compare equally sized RGBA frames.');
  let alphaDifference = 0, semiTransparent = 0, haloLight = 0, haloDark = 0;
  for (let i = 0; i < left.length; i += 4) {
    const a = left[i + 3] / 255, b = right[i + 3] / 255;
    alphaDifference += +(Math.abs(left[i + 3] - right[i + 3]) > 2);
    if (a === 0 && b === 0 || a === 1 && b === 1) continue;
    semiTransparent++;
    for (let channel = 0; channel < 3; channel++) {
      const black = left[i + channel] * a - right[i + channel] * b;
      haloDark = Math.max(haloDark, Math.abs(black));
      haloLight = Math.max(haloLight, Math.abs(black + (b - a) * 255));
    }
  }
  return { semiTransparent, alphaDifference, haloLight: Math.round(haloLight), haloDark: Math.round(haloDark) };
}

export function auditScene(effect, plan, { audio = new Map(), sprites = new Map() } = {}) {
  const present = new Set([...(effect.joints ?? []).map(({ name }) => name), ...Object.keys(plan.anchorScene?.anchors ?? {}),
    ...Object.keys(plan.anchorScene?.anchorTracks ?? {})]);
  const issues = [];
  for (const cue of effect.cues ?? []) {
    const add = (type, value) => issues.push({ type, value, cue: cue.name, line: cue.line });
    for (const field of ['sprite', 'maskWith', 'areaStencil']) {
      if (cue[field] && !cue[field].startsWith('$') && !sprites.get(cue[field])) add('missing-image', cue[field]);
    }
    for (const field of new Set([cue.sample, cue.farSample, cue.textureSample, ...(cue.sampleSet ?? [])])) {
      if (field && !field.startsWith('$') && !audio.get(field)) add('missing-audio', field);
    }
    for (const field of new Set([cue.anchor, cue.anchorTo, cue.beamFrom, cue.beamTo])) {
      if (field && !field.startsWith('$') && !present.has(field)) add('unresolved-anchor', field);
    }
    if ((cue.sampleLoop || cue.ambient) && plan.loop && cue.sampleExitPhase == null && cue.sampleReleaseAt == null &&
      !cue.state && !cue.until && !effect.timeline?.cancelSignal) add('continuous-audio', cue.sample ?? cue.audio);
  }
  return issues;
}
