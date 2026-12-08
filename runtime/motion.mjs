import { clockElapsed } from './clocks.mjs';
import { activeMotionTime, activeParentPart } from './motion-state.mjs';
import { spriteFrameAt } from './sprites.mjs';
import { prepareMotionClip } from './motion-clip.mjs';
import { actorSprite, actorWardrobe, facingFor, twoBoneReach } from './actor-rig.mjs';
import { hostAnchorAt } from './anchor-track.mjs';

export const easings = {
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) ** 2,
  smooth: (t) => t * t * (3 - 2 * t),
  step: () => 0,
};

export function planMotions(effect, scene, markerTimes, clock, spriteClips, flight) {
  const tracks = new Map();
  const roots = new Map();
  const strideMotions = new Set(effect.motions?.filter(({ stride }) => stride).map(({ name }) => name));
  const inPlace = scene.rootMotion === 'inPlace';
  for (const { motion, at, sync, offset, x, y, ease } of effect.roots ?? []) {
    const time = sync ? markerTimes.get(sync.slice(1)) + offset : at;
    if (!roots.has(motion)) roots.set(motion, []);
    roots.get(motion).push({ time, x, y, angle: 0, scale: 100, ease });
  }
  for (const { motion, at, sync, offset, x, y, angle, scale, frame, ease, layer, plant, stitch } of effect.poses ?? []) {
    const time = sync ? markerTimes.get(sync.slice(1)) + offset : at;
    if (!tracks.has(motion)) tracks.set(motion, []);
    const suppress = inPlace && !roots.has(motion) && !strideMotions.has(motion);
    tracks.get(motion).push({ time, x: suppress ? 0 : x, y: suppress ? 0 : y, angle, scale, frame, ease, ...(layer != null && { layer }),
      ...(plant !== undefined && { plant }), ...(stitch && !suppress && { stitch }) });
  }

  const direction = effect.actor && facingFor(scene.direction, effect.actor.facings);
  const wardrobe = effect.actor && actorWardrobe(effect, scene);
  const parts = (effect.motions ?? []).map((definition) => {
    const slot = definition.partSlot ?? definition.equipmentSlot;
    const tint = wardrobe && Object.hasOwn(wardrobe.swatches, definition.tintChannel) && wardrobe.swatches[definition.tintChannel];
    const motion = wardrobe ? { ...definition, ...actorSprite(definition, direction, wardrobe.equipment, effect.actorViews, effect.equipment),
      ...(slot && (wardrobe.hidden.has(slot) || wardrobe.blocked.has(slot)) && { hidden: true }),
      ...(tint && { color: tint, tint }) } : definition;
    const { target, anchor } = motion;
    const origin = target === 'screen' ? { x: scene.width / 2, y: scene.height / 2 }
      : target === 'impact' ? scene.impact ?? scene.origin
      : target === 'attached' ? scene.anchors?.[anchor] ?? scene.origin : scene.origin;
    const spriteClip = spriteClips?.[motion.sprite];
    const declared = effect.motionclip?.motion === motion.name ? effect.motionclip : undefined;
    const clip = spriteClip && declared ? prepareMotionClip(spriteClip, declared, effect.cels) :
      spriteClip && motion.playback !== 'inherit' ? { ...spriteClip, playback: motion.playback } : spriteClip;
    const generated = flight?.tracks.get(motion.name);
    const fallback = tracks.get(motion.name)?.sort((a, b) => a.time - b.time);
    const root = roots.get(motion.name)?.sort((a, b) => a.time - b.time);
    if (!generated && !fallback) return null;
    if (fallback?.some(({ stitch }) => stitch)) stitchPoses(fallback, clip, motion.size, motion.footLock ?? 'foot');
    let layer;
    for (const pose of fallback ?? []) {
      if (pose.layer != null) layer = pose.layer;
      else if (layer != null) pose.layer = layer;
    }
    const stridePath = motion.stride ? strideDistances(root ?? generated?.poses ?? fallback) : undefined;
    const plants = motion.footLock && fallback.filter(({ plant }) => plant !== undefined);
    return { ...motion, ...(generated ?? { origin, poses: fallback, ...(clock && { clock }) }),
      ...(plants?.length && { plants }), ...(motion.reachTo && { reachScene: { anchors: scene.anchors, anchorTracks: scene.anchorTracks,
        ...(motion.reachTo === 'impact' && { impact: scene.impact }) } }),
      ...(root && { root, ...(inPlace && { hideRoot: true }) }),
      ...(stridePath && { stridePath, ...(inPlace && !root && !generated && { hideTranslation: true }) }),
      ...(declared && { declared, clipRootMode: inPlace ? 'inPlace' : 'authored', clipDuration: clockElapsed(clock, fallback[0].time, effect.timeline.length) }),
      ...(motion.speedReference && Number.isFinite(scene.motionSpeed) && { playbackRate: Math.max(0, Math.min(4, scene.motionSpeed / motion.speedReference)) }),
      ...(clip && { clip, extent: clip.frames.reduce((max, frame) => Math.max(max, frame.width, frame.height), 1) }) };
  }).filter(Boolean).sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
  if (effect.actor) {
    const byName = new Map(parts.map((motion) => [motion.name, motion]));
    const joints = new Map((effect.joints ?? []).map((joint) => [joint.name, joint]));
    for (const motion of parts) if (motion.partJoints) motion.parents = motion.partJoints.map((name) => {
      const joint = joints.get(name);
      const parent = byName.get(joint.motion);
      if (motion.reachTo && parent.reachTo === motion.reachTo && !motion.upperArm) motion.boneLength = parent.forearm;
      return { motion: parent, joint };
    });
  }
  return parts;
}

function stitchPoses(poses, clip, size, anchor) {
  const extent = clip?.frames.reduce((max, frame) => Math.max(max, frame.width, frame.height), 1);
  const relative = (pose) => {
    const cel = clip?.frames[(pose.frame ?? 1) - 1];
    const point = cel?.anchors?.[anchor] ?? cel?.pivot;
    if (!point) return { x: 0, y: 0 };
    return transformPoint({ x: 0, y: 0, angle: pose.angle, scale: pose.scale * size / (100 * extent), flip: cel.flipX },
      { x: point[0] - cel.pivot[0], y: point[1] - cel.pivot[1] });
  };
  let x = 0, y = 0;
  for (const [index, pose] of poses.entries()) {
    if (pose.stitch && index) {
      const previous = poses[index - 1];
      const from = relative(previous), to = relative(pose);
      x = previous.x + from.x - pose.x - to.x;
      y = previous.y + from.y - pose.y - to.y;
    }
    pose.x += x;
    pose.y += y;
  }
}

function trackIndex(poses, time) {
  let low = 0;
  let high = poses.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (poses[middle].time > time) high = middle;
    else low = middle + 1;
  }
  return low;
}

function sampleTrack(poses, clock, time) {
  const low = trackIndex(poses, time);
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
    ...(from.layer !== undefined && { layer: from.layer }),
  };
}

function strideDistances(poses) {
  let accumulated = 0;
  return poses.map((pose, index) => {
    const previous = poses[index - 1];
    if (previous) accumulated += Math.hypot(pose.x - previous.x, pose.y - previous.y);
    return { ...pose, distance: accumulated };
  });
}

export function poseAt(motion, time) {
  const pose = sampleTrack(motion.poses, motion.clock, time);
  if (motion.hideTranslation) return { ...pose, x: 0, y: 0 };
  if (!motion.root || motion.hideRoot) return pose;
  const root = sampleTrack(motion.root, motion.clock, time);
  return { ...pose, x: pose.x + root.x, y: pose.y + root.y };
}

export function motionPoseAt(motion, wall, local = activeMotionTime(motion, wall)) {
  if (local === undefined) return undefined;
  const pose = poseAt(motion, local);
  const transition = motion.blends?.find(({ start, end }) => wall >= start && wall < end);
  if (!transition) return pose;
  const { from, duration } = transition;
  const mix = local <= transition.localStart ? 0 : duration ? easings.smooth(Math.min(1, (local - transition.localStart) / duration)) : 1;
  const angle = ((pose.angle - from.angle) % 360 + 540) % 360 - 180;
  return { ...pose, x: from.x + (pose.x - from.x) * mix, y: from.y + (pose.y - from.y) * mix,
    angle: from.angle + angle * mix, scale: from.scale + (pose.scale - from.scale) * mix };
}

function localMotionAnchor(motion, time, pose, offset, flip) {
  const cel = offset.anchor && motionFrameAt(motion, time, pose);
  const celFlipped = Boolean(cel?.flipX) !== Boolean(motion.preMirrored);
  const flipped = Boolean(flip) !== celFlipped;
  const anchor = flipped && offset.mirrorAnchor ? offset.mirrorAnchor : offset.anchor;
  const spritePoint = cel?.anchors && Object.hasOwn(cel.anchors, anchor) ? cel.anchors[anchor] : undefined;
  const spriteScale = spritePoint ? motion.size / motion.extent : 0;
  const localX = offset.x + (spritePoint ? (spritePoint[0] - cel.pivot[0]) * (celFlipped ? -1 : 1) * spriteScale : 0);
  const localY = offset.y + (spritePoint ? (spritePoint[1] - cel.pivot[1]) * spriteScale : 0);
  return { x: localX, y: localY };
}

function transformPoint(transform, point) {
  const radians = transform.angle * Math.PI / 180;
  const x = point.x * transform.scale * (transform.flip ? -1 : 1);
  const y = point.y * transform.scale;
  return { x: transform.x + x * Math.cos(radians) - y * Math.sin(radians), y: transform.y + x * Math.sin(radians) + y * Math.cos(radians) };
}

function unplantedPose(motion, time, local, anchors, pose) {
  const parent = activeParentPart(motion, time);
  if (!parent) {
    const origin = motion.target === 'attached' && !motion.flightSpan ? anchors?.[motion.anchor] ?? motion.origin : motion.origin;
    return reachPose(motion, { x: origin.x + pose.x + (motion.viewX ?? 0), y: origin.y + pose.y + (motion.viewY ?? 0),
      angle: pose.angle, scale: pose.scale / 100, flip: Boolean(motion.flip) }, anchors, time);
  }
  const parentPose = motionPoseAt(parent.motion, time, parent.local);
  const basis = worldMotionPose(parent.motion, time, parent.local, anchors, parentPose);
  const anchor = localMotionAnchor(parent.motion, parent.local, parentPose, parent.joint, basis.flip);
  const result = { ...transformPoint(basis, { x: anchor.x + pose.x + (motion.viewX ?? 0), y: anchor.y + pose.y + (motion.viewY ?? 0) }),
    angle: basis.angle + pose.angle * (basis.flip ? -1 : 1), scale: basis.scale * pose.scale / 100,
    flip: basis.flip !== Boolean(motion.flip) };
  if (basis.reach && motion.reachTo === parent.motion.reachTo && !motion.upperArm) {
    const { reach } = basis;
    return { ...result, ...reach.elbow, angle: reachAngle(reach.elbow, reach.hand, result.flip) };
  }
  return reachPose(motion, result, anchors, time);
}

function reachAngle(from, to, flip) {
  return Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI - (flip ? 180 : 0);
}

function reachPose(motion, basis, anchors, time) {
  const target = motion.upperArm && (hostAnchorAt(motion.reachScene, motion.reachTo, time, anchors) ?? motion.reachScene?.impact);
  if (!target || !basis.scale) return basis;
  const point = { x: target.x + (motion.reachX ?? 0), y: target.y + (motion.reachY ?? 0) };
  const reach = twoBoneReach(basis, point, motion.upperArm * basis.scale, motion.forearm * basis.scale, motion.elbowSide === 'up' ? -1 : 1);
  return { ...basis, angle: reachAngle(basis, reach.elbow, basis.flip), reach };
}

export function worldMotionPose(motion, time, local, anchors, pose = motionPoseAt(motion, time, local)) {
  const basis = unplantedPose(motion, time, local, anchors, pose);
  const plant = motion.plants?.[trackIndex(motion.plants, local) - 1];
  if (!plant?.plant) return basis;
  const span = motion.intervals?.find(({ start, end }) => time >= start && time < end);
  const start = span ? span.start + plant.time - (span.enterAt ?? 0) : plant.time;
  if (motion.intervals && activeMotionTime(motion, start) === undefined || motion.parents?.length && !activeParentPart(motion, start)) return basis;
  const firstPose = motionPoseAt(motion, start, plant.time);
  const firstBasis = unplantedPose(motion, start, plant.time, anchors, firstPose);
  const offset = { x: 0, y: 0, anchor: motion.footLock };
  const planted = transformPoint(firstBasis, localMotionAnchor(motion, plant.time, firstPose, offset, firstBasis.flip));
  const current = transformPoint(basis, localMotionAnchor(motion, local, pose, offset, basis.flip));
  return { ...basis, x: basis.x + planted.x - current.x, y: basis.y + planted.y - current.y };
}

export function motionPoint(motion, time, offset, anchors) {
  const local = activeMotionTime(motion, time) ?? (motion.flightSpan ? time : 0);
  const pose = motionPoseAt(motion, time, local);
  const basis = worldMotionPose(motion, time, local, anchors, pose);
  return { ...transformPoint(basis, localMotionAnchor(motion, local, pose, offset, basis.flip)), scale: basis.scale };
}

export function motionFacingAt(motion, time, anchors) {
  const local = motion && activeMotionTime(motion, time);
  if (local == null) return undefined;
  const pose = worldMotionPose(motion, time, local, anchors);
  return pose.angle + (pose.flip ? 180 : 0);
}

export function motionFrameAt(motion, time, pose = poseAt(motion, time)) {
  if (!motion.clip) return undefined;
  if (pose.frame) return motion.clip.frames[pose.frame - 1];
  let age = Math.max(0, clockElapsed(motion.clock, motion.poses[0].time, time));
  if (motion.stridePath) {
    const index = Math.max(0, trackIndex(motion.stridePath, time) - 1);
    const from = motion.stridePath[index];
    const position = sampleTrack(motion.stridePath, motion.clock, time);
    const distance = from.distance + Math.hypot(position.x - from.x, position.y - from.y);
    age = (distance / motion.stride % 1) * motion.clip.duration;
  }
  const rate = (motion.playbackRate ?? 1) * (motion.cycleRate ?? 100) / 100;
  return spriteFrameAt(motion.clip, age * rate, rate && motion.clipDuration != null ? motion.clipDuration * rate : Infinity);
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
