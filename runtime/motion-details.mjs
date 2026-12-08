import { motionPoseAt, poseAt } from './motion.mjs';

export function defineMotionBlends(visits, motions) {
  for (const { start, end, enterAt = 0, motion, fromMotion, blendTime = 0, blendHold = 0, exitAt } of visits) {
    if ((!blendTime && !blendHold) || start <= 0) continue;
    const previous = motions.get(fromMotion);
    const next = motions.get(motion);
    const pose = previous && (exitAt === undefined ? motionPoseAt(previous, start - 1e-6) : poseAt(previous, exitAt));
    if (!pose || !next) continue;
    const from = { ...pose, x: pose.x + (previous.origin.x - next.origin.x), y: pose.y + (previous.origin.y - next.origin.y) };
    (next.blends ??= []).push({ start, end: Math.min(end, start + blendHold + blendTime), duration: blendTime,
      localStart: enterAt + blendHold, from });
  }
}

function movementMoments(poses) {
  const moments = { start: [], stop: [], apex: [], reverse: [] };
  let previous = { x: 0, y: 0 };
  let lastHorizontal = 0;
  for (const [index, pose] of poses.entries()) {
    const next = poses[index + 1];
    const incoming = Boolean(previous.x || previous.y);
    const outgoing = next && { x: next.x - pose.x, y: next.y - pose.y } || { x: 0, y: 0 };
    const moving = Boolean(outgoing.x || outgoing.y);
    if (!incoming && moving) moments.start.push(pose.time);
    if (incoming && !moving) moments.stop.push(pose.time);
    if (previous.y < 0 && outgoing.y >= 0) moments.apex.push(pose.time);
    if (outgoing.x) {
      if (lastHorizontal && Math.sign(outgoing.x) !== lastHorizontal) moments.reverse.push(pose.time);
      lastHorizontal = Math.sign(outgoing.x);
    }
    previous = outgoing;
  }
  return moments;
}

export function addMotionMarkers(markers, definitions, motions, duration) {
  const cache = new Map();
  for (const { name, motion, motionEvent, occurrence } of definitions ?? []) {
    const track = motions.get(motion);
    if (!track) continue;
    if (!cache.has(motion)) cache.set(motion, movementMoments(track.root ?? track.poses));
    const candidates = cache.get(motion)[motionEvent] ?? [];
    const times = track.intervals ? track.intervals.flatMap(({ start, end, enterAt = 0 }) => candidates.map((at) => start + at - enterAt)
      .filter((time) => time >= start && time < end)) : candidates;
    const at = times[(occurrence ?? 1) - 1];
    // A held endpoint can identify the stop. Cues still have to start within the timeline.
    if (at !== undefined && at < duration) markers.set(name, at);
  }
}

export function planMotionPhases(phases, motions, duration) {
  return (phases ?? []).flatMap(({ name, motion, at, length }) => {
    const track = motions.get(motion);
    if (!track) return [];
    const visits = track.intervals ?? [track.flightSpan ?? { start: 0, end: duration }];
    return visits.flatMap(({ start: entry, end: exit, state, enterAt = 0 }) => {
      const origin = entry + at - enterAt;
      const start = Math.max(entry, origin);
      const end = Math.min(exit, origin + length);
      return start < end ? [{ name, motion, start, end, ...(state && { state }) }] : [];
    });
  });
}
