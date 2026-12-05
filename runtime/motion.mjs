import { clockElapsed } from './clocks.mjs';
import { activeMotionTime } from './motion-state.mjs';

export const easings = {
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) ** 2,
  smooth: (t) => t * t * (3 - 2 * t),
  step: () => 0,
};

export function planMotions(effect, scene, markerTimes, clock) {
  const tracks = new Map();
  for (const { motion, at, sync, offset, x, y, angle, scale, frame, ease } of effect.poses ?? []) {
    const time = sync ? markerTimes.get(sync.slice(1)) + offset : at;
    if (!tracks.has(motion)) tracks.set(motion, []);
    tracks.get(motion).push({ time, x, y, angle, scale, frame, ease });
  }

  return (effect.motions ?? []).map((motion) => {
    const { target, anchor } = motion;
    const origin = target === 'screen' ? { x: scene.width / 2, y: scene.height / 2 }
      : target === 'impact' ? scene.impact ?? scene.origin
      : target === 'attached' ? scene.anchors?.[anchor] ?? scene.origin : scene.origin;
    return { ...motion, origin, poses: tracks.get(motion.name).sort((a, b) => a.time - b.time), ...(clock && { clock }) };
  }).sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
}

export function poseAt({ poses, clock }, time) {
  let low = 0;
  let high = poses.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (poses[middle].time > time) high = middle;
    else low = middle + 1;
  }
  if (low === 0) return poses[0];
  if (low === poses.length || poses[low - 1].time === time) return poses[low - 1];
  const from = poses[low - 1];
  const to = poses[low];
  const progress = easings[to.ease](clockElapsed(clock, from.time, time) / clockElapsed(clock, from.time, to.time));
  return {
    x: from.x + (to.x - from.x) * progress,
    y: from.y + (to.y - from.y) * progress,
    angle: from.angle + (to.angle - from.angle) * progress,
    scale: from.scale + (to.scale - from.scale) * progress,
    frame: from.frame,
  };
}

export function motionPoint(motion, time, offset, anchors) {
  const pose = poseAt(motion, activeMotionTime(motion, time) ?? 0);
  const origin = motion.target === 'attached' ? anchors?.[motion.anchor] ?? motion.origin : motion.origin;
  const angle = pose.angle * Math.PI / 180;
  const scale = pose.scale / 100;
  const x = offset.x * scale * (motion.flip ? -1 : 1);
  const y = offset.y * scale;
  return { x: origin.x + pose.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: origin.y + pose.y + x * Math.sin(angle) + y * Math.cos(angle), scale };
}

export function motionZonesAt(plan, time, anchors) {
  return (plan.zones ?? []).filter(({ at, lifetime, motion }) => time >= at && time < at + lifetime
    && activeMotionTime(plan.motionByName.get(motion), time) !== undefined).map((zone) => {
    const { x, y, scale } = motionPoint(plan.motionByName.get(zone.motion), time, zone, anchors);
    return { name: zone.name, role: zone.role, x, y, radius: zone.radius * scale };
  });
}
