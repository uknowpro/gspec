import { clockElapsed } from './clocks.mjs';
import { activeMotionTime } from './motion-state.mjs';
import { spriteFrameAt } from './sprites.mjs';

export const easings = {
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) ** 2,
  smooth: (t) => t * t * (3 - 2 * t),
  step: () => 0,
};

export function planMotions(effect, scene, markerTimes, clock, spriteClips, flight) {
  const tracks = new Map();
  const inPlace = scene.rootMotion === 'inPlace';
  for (const { motion, at, sync, offset, x, y, angle, scale, frame, ease } of effect.poses ?? []) {
    const time = sync ? markerTimes.get(sync.slice(1)) + offset : at;
    if (!tracks.has(motion)) tracks.set(motion, []);
    tracks.get(motion).push({ time, x: inPlace ? 0 : x, y: inPlace ? 0 : y, angle, scale, frame, ease });
  }

  return (effect.motions ?? []).map((motion) => {
    const { target, anchor } = motion;
    const origin = target === 'screen' ? { x: scene.width / 2, y: scene.height / 2 }
      : target === 'impact' ? scene.impact ?? scene.origin
      : target === 'attached' ? scene.anchors?.[anchor] ?? scene.origin : scene.origin;
    const spriteClip = spriteClips?.[motion.sprite];
    const clip = spriteClip && motion.playback !== 'inherit' ? { ...spriteClip, playback: motion.playback } : spriteClip;
    const generated = flight?.tracks.get(motion.name);
    const fallback = tracks.get(motion.name)?.sort((a, b) => a.time - b.time);
    if (!generated && !fallback) return null;
    return { ...motion, ...(generated ?? { origin, poses: fallback, ...(clock && { clock }) }),
      ...(clip && { clip, extent: clip.frames.reduce((max, frame) => Math.max(max, frame.width, frame.height), 1) }) };
  }).filter(Boolean).sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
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
  const motionTime = activeMotionTime(motion, time) ?? (motion.flightSpan ? time : 0);
  const pose = poseAt(motion, motionTime);
  const origin = motion.target === 'attached' && !motion.flightSpan ? anchors?.[motion.anchor] ?? motion.origin : motion.origin;
  const angle = pose.angle * Math.PI / 180;
  const scale = pose.scale / 100;
  const cel = offset.anchor && motionFrameAt(motion, motionTime, pose);
  const spritePoint = cel?.anchors && Object.hasOwn(cel.anchors, offset.anchor) ? cel.anchors[offset.anchor] : undefined;
  const spriteScale = spritePoint ? motion.size / motion.extent : 0;
  const localX = offset.x + (spritePoint ? (spritePoint[0] - cel.pivot[0]) * (cel.flipX ? -1 : 1) * spriteScale : 0);
  const localY = offset.y + (spritePoint ? (spritePoint[1] - cel.pivot[1]) * spriteScale : 0);
  const x = localX * scale * (motion.flip ? -1 : 1);
  const y = localY * scale;
  return { x: origin.x + pose.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: origin.y + pose.y + x * Math.sin(angle) + y * Math.cos(angle), scale };
}

export function motionFrameAt(motion, time, pose = poseAt(motion, time)) {
  if (!motion.clip) return undefined;
  if (pose.frame) return motion.clip.frames[pose.frame - 1];
  const age = Math.max(0, clockElapsed(motion.clock, motion.poses[0].time, time));
  return spriteFrameAt(motion.clip, age);
}

export function motionZonesAt(plan, time, anchors) {
  return (plan.zones ?? []).filter(({ at, lifetime, motion }) => time >= at && time < at + lifetime
    && activeMotionTime(plan.motionByName.get(motion), time) !== undefined).map((zone) => {
    const { x, y, scale } = motionPoint(plan.motionByName.get(zone.motion), time, zone, anchors);
    return { name: zone.name, role: zone.role, x, y, radius: zone.radius * scale };
  });
}

export function motionContactsAt(plan, time, anchors) {
  const zones = motionZonesAt(plan, time, anchors);
  const receivers = zones.filter(({ role }) => role === 'receiver');
  return zones.filter(({ role }) => role !== 'receiver').flatMap((source) => receivers.flatMap((target) => {
    const x = target.x - source.x;
    const y = target.y - source.y;
    const distance = Math.hypot(x, y);
    if (distance > source.radius + target.radius) return [];
    const normal = distance ? { x: x / distance, y: y / distance } : { x: 1, y: 0 };
    const depth = source.radius + target.radius - distance;
    const contact = source.radius - depth / 2;
    return [{ source: source.name, target: target.name, kind: source.role, depth, normal,
      point: { x: source.x + normal.x * contact, y: source.y + normal.y * contact } }];
  }));
}
