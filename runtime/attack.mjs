import { attackPhases } from './game-event.mjs';

export function planAttack(attack, duration) {
  if (!attack) return undefined;
  const { start, release, recovery, end, stop, stopReason, minTargetInterval, impactWindow, maxConcurrent, fullCharge } = attack;
  const cap = Math.min(end, stop ?? end, duration);
  const stopped = stop != null && stop < Math.min(end, duration);
  const canceled = stopped && stopReason !== 'defeat';
  const resolve = Math.min(release, cap);
  const strength = Math.max(0, Math.min(100, (resolve - start) / fullCharge * 100));
  const accepted = [];
  const rejected = [];
  const lastByTarget = new Map();
  let firstActive = 0;
  for (const contact of attack.contacts) {
    const { target, at } = contact;
    while (firstActive < accepted.length && at - accepted[firstActive].at >= impactWindow) firstActive++;
    const previous = target ? lastByTarget.get(target) : undefined;
    const reason = at >= cap ? 'finished'
      : previous !== undefined && at - previous < minTargetInterval ? 'target-interval'
        : accepted.length - firstActive >= maxConcurrent ? 'concurrent-budget' : undefined;
    if (reason) {
      rejected.push({ ...contact, reason });
      continue;
    }
    accepted.push(contact);
    if (target) lastByTarget.set(target, at);
  }
  const ranges = Object.fromEntries(attackPhases.map((name) => [name, []]));
  const add = (name, first, last, metadata = {}) => {
    if (last > first) ranges[name].push({ start: first, end: last, ...metadata });
  };
  add('prepare', start, Math.min(release, cap));
  add('release', release, Math.min(recovery, cap));
  for (const contact of accepted) add('contact', contact.at, cap, { contact });
  add('recovery', recovery, cap);
  if (canceled) add('cancel', stop, duration);
  const markers = new Map([
    ['prepare', start], ['release', release], ['contact', accepted[0]?.at ?? (release + recovery) / 2],
    ['recovery', recovery], ['finish', cap], ...(canceled ? [['cancel', stop]] : []),
  ]);
  return { strength, cap, stopped, canceled, markers, ranges, accepted, rejected };
}

export function attackTargetPositions(attack, time) {
  const byTarget = new Map();
  for (const { target, point, before, after, displacementTime, at } of attack?.accepted ?? []) {
    if (!target || at > time || !before) continue;
    const ratio = after ? Math.min(1, (time - at) / displacementTime) : 0;
    const current = after ? { x: before.x + (after.x - before.x) * ratio, y: before.y + (after.y - before.y) * ratio } : before;
    byTarget.set(target, { target, before, current, point });
  }
  return [...byTarget.values()];
}
