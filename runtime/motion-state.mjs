function firstTransitionAt(transition, state, enteredAt, signalAt) {
  const earliest = Math.max(enteredAt + state.lock, signalAt);
  if (!transition.windows) return earliest;
  for (const window of transition.windows) {
    const at = Math.max(earliest, enteredAt + window.start);
    if (at < enteredAt + window.end) return at;
  }
  return Infinity;
}

export function planMotionStates(machine, states, transitions, signals, duration, decisions = []) {
  if (!machine) return [];
  const byName = new Map(states.map((state) => [state.name, state]));
  const spans = [];
  let current = byName.get(machine.initial);
  let start = 0;
  let entry;
  let buffered;
  const addSpan = (end) => spans.push({ state: current.name, motion: current.motion, start, end, ...entry });
  const switchTo = (transition, at) => {
    if (at > start) addSpan(at);
    entry = { ...(transition.enterAt > 0 && { enterAt: transition.enterAt }),
      ...((transition.blendTime > 0 || transition.blendHold > 0) && {
        blendTime: transition.blendTime ?? 0, fromMotion: current.motion,
        ...(transition.blendHold > 0 && { blendHold: transition.blendHold }),
        ...(transition.exitAt !== undefined && { exitAt: transition.exitAt }),
      }) };
    current = byName.get(transition.to);
    start = at;
  };
  for (const signal of [...(signals ?? [])].sort((a, b) => a.at - b.at)) {
    if (signal.at >= duration) break;
    if (buffered && buffered.at <= signal.at) {
      switchTo(buffered.transition, buffered.at);
      buffered = undefined;
    }
    const from = current.name;
    const matching = transitions.filter(({ from: state, when }) => state === from && when === signal.event);
    const candidates = matching.filter(({ minSpeed }) => (signal.speed ?? 0) >= minSpeed)
      .map((transition) => ({ transition, at: firstTransitionAt(transition, current, start, signal.at) }))
      .sort((a, b) => (b.transition.priority ?? 0) - (a.transition.priority ?? 0) || b.transition.minSpeed - a.transition.minSpeed);
    const accepted = candidates.find(({ transition, at }) => at <= signal.at + transition.buffer && at < duration);
    if (!accepted) {
      const reason = !matching.length ? 'event' : !candidates.length ? 'speed' : 'window';
      decisions.push({ at: signal.at, event: signal.event, from, reason });
      continue;
    }
    const { transition, at } = accepted;
    if (at === signal.at) {
      if (buffered) buffered.decision.reason = 'superseded';
      decisions.push({ at, event: signal.event, from, to: transition.to, reason: 'accepted' });
      switchTo(transition, at);
      buffered = undefined;
    } else {
      if (buffered) buffered.decision.reason = 'superseded';
      const decision = { at: signal.at, availableAt: at, event: signal.event, from, to: transition.to, reason: 'buffered' };
      decisions.push(decision);
      buffered = { transition, at, decision };
    }
  }
  if (buffered) switchTo(buffered.transition, buffered.at);
  addSpan(duration);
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
  const parent = activeParentPart(motion, time);
  if (motion.parents?.length && !parent) return undefined;
  if (!span && parent) {
    const hold = motion.holds?.find(({ at, end }) => time >= at && time < end);
    const frozen = hold && activeParentPart(motion, hold.at);
    return frozen?.motion === parent.motion ? frozen.local : parent.local;
  }
  const start = span?.start ?? 0;
  const hold = motion.holds?.find(({ at, end }) => at >= start && time >= at && time < end);
  return (hold?.at ?? time) - start + (span?.enterAt ?? 0);
}

export function activeParentPart(motion, time) {
  for (const parent of motion.parents ?? []) {
    const local = activeMotionTime(parent.motion, time);
    if (local !== undefined) return { ...parent, local };
  }
}

export function scheduledPoses(motion) {
  if (!motion.intervals) return motion.poses.map(({ time }) => time);
  return motion.intervals.flatMap(({ start, end, enterAt = 0 }) => motion.poses.map(({ time }) => start + time - enterAt)
    .filter((time) => time >= start && time < end));
}
