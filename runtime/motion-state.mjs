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
    const unlockedAt = start + current.lock;
    if (signal.at >= unlockedAt) {
      switchTo(transition.to, signal.at);
      buffered = undefined;
    } else if (unlockedAt <= signal.at + transition.buffer && unlockedAt < duration) {
      buffered = { to: transition.to, at: unlockedAt };
    }
  }
  if (buffered) switchTo(buffered.to, buffered.at);
  spans.push({ state: current.name, motion: current.motion, start, end: duration });
  return spans;
}

export function activeMotionTime(motion, time) {
  if (!motion.intervals) return time;
  const span = motion.intervals.find(({ start, end }) => time >= start && time < end);
  return span ? time - span.start : undefined;
}

export function scheduledPoses(motion) {
  if (!motion.intervals) return motion.poses.map(({ time }) => time);
  return motion.intervals.flatMap(({ start, end }) => motion.poses.map(({ time }) => start + time).filter((time) => time < end));
}
