import { motionPoint } from './motion.mjs';

function interval(keys, time) {
  let low = 0, high = keys.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (keys[middle].at < time) low = middle + 1;
    else high = middle;
  }
  const after = keys[low];
  const before = keys[Math.max(0, low - 1)];
  const fraction = after === before ? 0 : Math.max(0, Math.min(1, (time - before.at) / (after.at - before.at)));
  return { before, after, fraction };
}

export function trackPoint(keys, time) {
  if (!keys?.length) return undefined;
  const { before, after, fraction } = interval(keys, time);
  return {
    x: before.x + (after.x - before.x) * fraction,
    y: before.y + (after.y - before.y) * fraction,
  };
}

export function hostAnchorAt(scene, name, time, override) {
  const own = (entries) => entries && Object.hasOwn(entries, name) ? entries[name] : undefined;
  return own(override) ?? trackPoint(own(scene?.anchorTracks), time) ?? own(scene?.anchors);
}

export function attachmentAt(plan, name, other, time, override) {
  const get = (anchor) => {
    const joint = plan.joints?.get(anchor);
    const motion = joint && plan.motionByName?.get(joint.motion);
    return motion ? motionPoint(motion, time, joint, override) : hostAnchorAt(plan.anchorScene, anchor, time, override);
  };
  const first = get(name);
  if (!other || !first) return first;
  const second = get(other);
  if (!second) return undefined;
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2,
    span: Math.hypot(second.x - first.x, second.y - first.y) };
}

export function placementScale(span, reference) {
  return span != null && reference ? Math.max(0.15, Math.min(3, span / reference)) : 1;
}

export function planBeamDuel(duel, duration) {
  if (!duel || duel.start >= duration) return undefined;
  const stop = Math.min(duration, duel.stop);
  const end = Math.min(duration, stop + duel.fade);
  const points = duel.samples.map(({ at, leftPower, rightPower, point }) => {
    const power = leftPower + rightPower;
    const lean = power ? (leftPower - rightPower) / power : 0;
    const split = 0.5 + lean * 0.44;
    return { at, ...(point ?? { x: duel.left.x + (duel.right.x - duel.left.x) * split,
      y: duel.left.y + (duel.right.y - duel.left.y) * split }), pressure: Math.min(1, power / 140), balance: split * 2 - 1 };
  });
  return { start: duel.start, stop, end, points, anchorTracks: {
    'duel-left': [{ ...duel.left, at: duel.start }],
    'duel-right': [{ ...duel.right, at: duel.start }],
    'duel-contact': points,
  } };
}

export function beamDuelEnvelope(duel, time) {
  if (!duel || time < duel.start || time >= duel.end) return 0;
  if (time <= duel.stop) return 1;
  return (duel.end - time) / (duel.end - duel.stop);
}

export function beamDuelPressure(duel, time) {
  if (!duel?.points.length) return 0;
  const { before, after, fraction } = interval(duel.points, time);
  return before.pressure + (after.pressure - before.pressure) * fraction;
}
