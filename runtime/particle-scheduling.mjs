import { curveAt } from './parameters.mjs';

export function spacedEmissions(at, end, count, cue, location, random) {
  let previous = location(at);
  if (!previous) return [];
  const points = [{ ...previous, at, sampled: true }];
  let remaining = cue.emitterSpacing, previousDirection, bend = 0;
  const step = Math.max(4, Math.min(12, cue.every || 12));
  const stop = Math.min(end - 0.001, at + Math.max(step, (count - 1) * (cue.every || step)));
  let start = at;
  while (start < stop && points.length < count) {
    const time = Math.min(stop, start + step);
    const next = location(time);
    if (!next) break;
    const dx = next.x - previous.x, dy = next.y - previous.y;
    const span = Math.hypot(dx, dy);
    if (span > 0) {
      const tangent = { x: dx / span, y: dy / span };
      const turn = previousDirection ? Math.max(0, 1 - tangent.x * previousDirection.x - tangent.y * previousDirection.y) : 0;
      bend = Math.max(turn, bend);
      let travel = remaining;
      while (travel <= span && points.length < count) {
        const fraction = travel / span;
        const arrival = start + (time - start) * fraction;
        const progress = (arrival - at) / Math.max(1, stop - at);
        const width = (cue.emitterWidthCurve ? curveAt(cue.emitterWidthCurve, progress) : 1) * cue.spread;
        const offset = (random() - 0.5) * width * (1 + bend * (cue.emitterCurvature ?? 0) / 100);
        points.push({ ...next, x: previous.x + dx * fraction - tangent.y * offset,
          y: previous.y + dy * fraction + tangent.x * offset, at: arrival, sampled: true });
        travel += cue.emitterSpacing;
      }
      remaining = travel - span;
      bend *= Math.exp(-span / (2 * cue.emitterSpacing));
      previousDirection = tangent;
    }
    start = time;
    previous = next;
  }
  return points;
}

export function limitSecondaryEmissions(events, limit) {
  if (!limit) return events;
  const groups = new Map();
  const lineage = new Map();
  for (const event of events) if (event.secondary) {
    const { parent, group, source } = event.secondary;
    const key = group + ':' + source;
    lineage.set(event.id, parent);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }
  const order = (a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.time - b.time;
  const chosen = new Set();
  for (const group of groups.values()) group.sort(order);
  while (chosen.size < limit) {
    let inserted = false;
    for (const group of groups.values()) {
      if (chosen.size >= limit) break;
      const position = group.findIndex((event) =>
        (!lineage.has(event.secondary.parent) || chosen.has(event.secondary.parent)));
      if (position < 0) continue;
      const [event] = group.splice(position, 1);
      chosen.add(event.id);
      inserted = true;
    }
    if (!inserted) break;
  }
  return events.filter(({ secondary, id }) => !secondary || chosen.has(id));
}
