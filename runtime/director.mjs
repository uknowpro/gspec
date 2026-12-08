export function interruptionFor(timeline, signals = []) {
  const signal = [...(signals ?? [])].filter(({ at, name }) => at < timeline.length && (name === timeline.cancelSignal || name === timeline.skipSignal))
    .sort((a, b) => a.at - b.at)[0];
  if (!signal) return undefined;
  return { at: signal.at, reason: signal.name === timeline.skipSignal ? 'skip' : 'cancel', signal: signal.name,
    restore: ['camera', 'lights', 'captions'] };
}

export function matchesLocale(value, selected = 'en') {
  const locale = typeof selected === 'string' ? selected.toLowerCase() : 'en';
  const entry = value?.toLowerCase();
  return !entry || entry === locale || locale.startsWith(entry + '-');
}

export function planCaptions(captions, markers, end, locale) {
  return (captions ?? []).flatMap(({ text, speaker, at, sync, offset = 0, duration, captionPosition = 'bottom', captionCue, locale: language }) => {
    if (!matchesLocale(language, locale)) return [];
    const start = sync ? markers.get(sync.slice(1)) + offset : at;
    if (!(start < end)) return [];
    return [{ text, ...(speaker && { speaker }), position: captionPosition, start: Math.max(0, start), end: Math.min(end, start + duration),
      ...(captionCue && { voiceCue: captionCue }) }];
  }).filter(({ start, end: stop }) => start < stop).sort((a, b) => a.start - b.start);
}

export function activeCaptions(plan, time) {
  if (!plan?.captions?.length || plan.interruption && time >= plan.interruption.at) return [];
  const local = plan.loop && plan.duration ? time % plan.duration : time;
  return plan.captions.filter(({ start, end }) => local >= start && local < end);
}

export function directorExport(plans, bakeCamera) {
  const camera = plans.some((plan) => plan.cameraTrack || plan.impacts?.some(({ shake }) => shake));
  const lights = plans.some((plan) => plan.events.some(({ visual }) => visual === 'light'));
  const captions = plans.some((plan) => plan.captions?.length);
  if (!(camera || lights || captions)) return undefined;
  return { ...(camera && { camera: bakeCamera ? 'baked' : 'runtime' }),
    ...(lights && { lights: 'png-and-runtime' }), ...(captions && { captions: 'runtime' }) };
}
