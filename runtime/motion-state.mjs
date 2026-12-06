function firstTransitionAt(transition, state, enteredAt, signalAt) {
  const earliest = Math.max(enteredAt + state.lock, signalAt);
  if (!transition.windows) return earliest;
  for (const window of transition.windows) {
    const at = Math.max(earliest, enteredAt + window.start);
    if (at < enteredAt + window.end) return at;
  }
  return Infinity;
}

export function planMotionStates(machine, states, transitions, signals, duration) {
  if (!machine) return [];
  const byName = new Map(states.map((state) => [state.name, state]));
  const spans = [];
  let current = byName.get(machine.initial);
  let start = 0;
  let buffered;
  const switchTo = (next, at) => {
    if (at > start) spans.push({ state: current.name, motion: current.motion, start, end: at });
    current = byName.get(next);
    start = at;
  };
  for (const signal of [...(signals ?? [])].sort((a, b) => a.at - b.at)) {
    if (signal.at >= duration) break;
    if (buffered && buffered.at <= signal.at) {
      switchTo(buffered.to, buffered.at);
      buffered = undefined;
    }
    const transition = transitions.find(({ from, when, minSpeed }) => from === current.name
      && when === signal.event && (signal.speed ?? 0) >= minSpeed);
    if (!transition) continue;
    const availableAt = firstTransitionAt(transition, current, start, signal.at);
    if (signal.at === availableAt) {
      switchTo(transition.to, signal.at);
      buffered = undefined;
    } else if (availableAt <= signal.at + transition.buffer && availableAt < duration) {
      buffered = { to: transition.to, at: availableAt };
    }
  }
  if (buffered) switchTo(buffered.to, buffered.at);
  spans.push({ state: current.name, motion: current.motion, start, end: duration });
  return spans;
}

export function plannedTransitionWindows(visits, states = [], transitions = []) {
  if (!transitions.some(({ windows }) => windows)) return [];
  const locks = new Map(states.map(({ name, lock }) => [name, lock]));
  return visits.flatMap((visit) => transitions.filter(({ from }) => from === visit.state)
    .flatMap(({ when, to, windows }) => (windows ?? []).flatMap((window) => {
      const start = visit.start + Math.max(window.start, locks.get(visit.state));
      const end = Math.min(visit.end, visit.start + window.end);
      return start <= end && start < visit.start + window.end ? [{ state: visit.state, when, to, start, end }] : [];
    })));
}

export function activeMotionTime(motion, time) {
  if (motion.flightSpan && (time < motion.flightSpan.start || time >= motion.flightSpan.end)) return undefined;
  const span = motion.intervals?.find(({ start, end }) => time >= start && time < end);
  if (motion.intervals && !span) return undefined;
  const start = span?.start ?? 0;
  const hold = motion.holds?.find(({ at, end }) => at >= start && time >= at && time < end);
  return (hold?.at ?? time) - start;
}

export function scheduledPoses(motion) {
  if (!motion.intervals) return motion.poses.map(({ time }) => time);
  return motion.intervals.flatMap(({ start, end }) => motion.poses.map(({ time }) => start + time).filter((time) => time < end));
}
