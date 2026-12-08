import { areaContains } from './area-shapes.mjs';
import { curveAt } from './parameters.mjs';

const radians = Math.PI / 180;
const clamp = (value, minimum = 0, maximum = 1) => Math.max(minimum, Math.min(maximum, value));
const mix = (from, to, fraction) => from + (to - from) * fraction;

export function stagePoint(point, projection, width, height) {
  const { depth = 0, height: elevation = 0 } = point;
  const { horizon = height * 0.5, focalLength = 260, depthSlope = 0.35, heightScale = 1, mode = 'parallel' } = projection ?? {};
  const scale = mode === 'perspective' ? focalLength / Math.max(focalLength / 4, focalLength + depth) : 1;
  const x = width * 0.5 + (point.x - width * 0.5) * scale;
  const groundY = horizon + (point.y - horizon + depth * depthSlope) * scale;
  return { x, y: groundY - elevation * scale * heightScale, scale, groundY };
}

export function spaceTrackPoint(keys, time) {
  if (!keys?.length) return undefined;
  const found = keys.findIndex(({ at }) => at >= time);
  const index = found < 0 ? keys.length - 1 : found;
  const a = keys[Math.max(0, index - 1)], b = keys[index];
  const fraction = a === b ? 0 : clamp((time - a.at) / (b.at - a.at));
  return Object.fromEntries(['x', 'y', 'depth', 'height', 'angle'].map((key) => [key, mix(a[key] ?? 0, b[key] ?? 0, fraction)]));
}

export function collapseFrame(elevation, speed, gravity, bounce, friction, seconds) {
  let time = Math.max(0, seconds), loss = 1, distanceTime = 0;
  let duration = (speed + Math.sqrt(speed ** 2 + 2 * elevation * gravity)) / gravity;
  for (let impact = 0; impact < 12; impact++) {
    const next = Math.min(duration, time);
    distanceTime += next * loss;
    if (time <= duration) return { height: Math.max(0, elevation + speed * time - gravity * time ** 2 / 2), distanceTime };
    time -= duration;
    speed = (gravity * duration - speed) * bounce;
    loss *= 1 - friction;
    elevation = 0;
    if (speed < 3) break;
    duration = 2 * speed / gravity;
  }
  return { height: 0, distanceTime };
}

export function billboardFaces(yaw, count, feather = 0.18) {
  const continuous = (yaw / 360 * count + 0.5) % count;
  const position = (continuous + count) % count;
  const face = Math.floor(position);
  const mixAmount = feather > 0 ? clamp((position - face - 1 + feather) / feather) : 0;
  return { face, next: (face + 1) % count, blend: mixAmount };
}

export function surfaceProjection(normal) {
  const { x, y, z } = normal ?? { x: 0, y: 0, z: 1 };
  return { aspect: Math.max(0.12, Math.abs(z)), angle: Math.hypot(x, y) < 0.001 ? 0 : Math.atan2(y, x) / radians + 90 };
}

export function usesSpatialPlacement(event) {
  return Boolean(event.spaceTrack || event.spaceDepth != null || event.spaceHeight != null || event.heightGravity ||
    event.visual === 'billboard' || event.visual === 'depthFog' || event.ringCameraAlign != null || event.surfaceTilt || event.spaceMask);
}

export function spatialPlacement(plan, event, age, time, origin = event) {
  if (!plan.spatial || !usesSpatialPlacement(event)) return undefined;
  const { projection, tracks } = plan.spatial;
  const tracked = !event.spatialContact && event.spaceTrack && Object.hasOwn(tracks, event.spaceTrack) && spaceTrackPoint(tracks[event.spaceTrack], time);
  const units = projection.heightUnit === 'unit' ? projection.pixelsPerUnit : 1;
  const t = clamp(age / event.lifetime);
  const depth = (tracked?.depth ?? 0) * units + (event.spaceDepth ?? 0) * (event.depthCurve ? curveAt(event.depthCurve, t) : 1);
  const authoredHeight = (event.spaceHeight ?? 0) * (event.heightCurve ? curveAt(event.heightCurve, t) : 1);
  const gravity = event.heightGravity && collapseFrame(authoredHeight, event.heightSpeed ?? 0, event.heightGravity,
    (event.heightBounce ?? 40) / 100, (event.heightFriction ?? 0) / 100, age / 1000);
  const height = (tracked?.height ?? 0) * units + (gravity ? gravity.height : authoredHeight);
  const x = (tracked?.x ?? origin.x) + (event.depthTravelX ?? 0) * (gravity?.distanceTime ?? age / 1000);
  const y = (tracked?.y ?? origin.y) + (event.depthTravelY ?? 0) * (gravity?.distanceTime ?? age / 1000);
  const source = { x, y, depth, height, angle: (tracked?.angle ?? 0) + (event.spin ?? 0) * age / 1000 };
  const projected = stagePoint(source, projection, plan.width, plan.height);
  const shadow = { x: projected.x, y: projected.groundY, opacity: Math.max(0.06, 0.42 / (1 + height / 38)) };
  const billboard = event.visual === 'billboard' && billboardFaces((projection.yaw ?? 0) - source.angle, event.billboardSides ?? 4);
  const surface = event.surfaceTilt && surfaceProjection(event.spatialNormal ?? plan.spatial.surfaceNormal);
  const blur = Math.max(0, (1 - projected.scale) * (event.depthBlur ?? 0));
  const ring = event.ringCameraAlign != null ? { aspect: mix(0.36, 1, event.ringCameraAlign / 100),
    angle: (projection.yaw ?? 0) * (1 - event.ringCameraAlign / 100) } : undefined;
  return { source, ...projected, shadow, blur, ...(surface && { surface }), ...(ring && { ring }), ...(billboard && { billboard }) };
}

export function spatialOccluders(plan, frame) {
  return (plan.spatial?.occluders ?? []).filter(({ depth }) => !frame || depth < frame.source.depth).map((actor) => {
    const point = stagePoint({ x: actor.x, y: actor.y + actor.height, depth: actor.depth }, plan.spatial.projection, plan.width, plan.height);
    return { ...actor, x: point.x, y: point.y - actor.height * point.scale, width: actor.width * point.scale, height: actor.height * point.scale };
  });
}

function distanceOnTrack(track, start, end, units) {
  const span = [spaceTrackPoint(track, start), ...track.filter(({ at }) => at > start && at < end), spaceTrackPoint(track, end)];
  return span.slice(1).reduce((length, point, index) => {
    const previous = span[index];
    return length + Math.hypot(point.x - previous.x, point.y - previous.y, ((point.height ?? 0) - (previous.height ?? 0)) * units,
      ((point.depth ?? 0) - (previous.depth ?? 0)) * units);
  }, 0);
}

export function spatialMaskAllows(plan, event, frame) {
  if (!frame || !event.spaceMask) return true;
  const { source } = frame;
  return source.height >= (event.maskMinHeight ?? 0) && source.height <= (event.maskMaxHeight ?? Infinity) &&
    (plan.areaShapes?.[event.spaceMask] ?? []).some((shape) => areaContains(shape, source));
}

export function spatialBeam(plan, beam, placement) {
  if (!placement) return beam;
  const { source } = placement;
  const project = (point) => stagePoint({ ...source, x: point.x, y: point.y }, plan.spatial.projection, plan.width, plan.height);
  return { ...beam, from: project(beam.from), to: project(beam.to),
    ...(beam.segments && { segments: beam.segments.map((segment) => ({ ...segment, from: project(segment.from), to: project(segment.to) })) }),
    ...(beam.contacts && { contacts: beam.contacts.map((contact) => ({ ...contact, point: project(contact.point) })) }) };
}

export function spatialRibbonPoints(plan, event, time) {
  if (!event.spaceTrack || !Object.hasOwn(plan.spatial?.tracks ?? {}, event.spaceTrack)) return undefined;
  const start = Math.max(event.time, time - (event.ribbonTime ?? 230));
  if (start >= time) return [];
  const count = event.ribbonSamples ?? 22;
  const track = plan.spatial.tracks[event.spaceTrack];
  const projection = plan.spatial.projection;
  const units = projection.heightUnit === 'unit' ? projection.pixelsPerUnit : 1;
  return Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    const age = mix(start, time, t) - event.time;
    const { source } = spatialPlacement(plan, event, age, age + event.time);
    const roll = t * (event.ribbonTwist ?? 0) * radians;
    const width = mix(event.tailWidth ?? 2, event.trailWidth ?? 12, t) / 2;
    const rail = (side) => stagePoint({ ...source, height: source.height + width * Math.cos(roll) * side,
      depth: source.depth + width * Math.sin(roll) * side, y: source.y + width * 0.25 * Math.sin(roll) * side },
    plan.spatial.projection, plan.width, plan.height);
    return { ...rail(-1), edge: rail(1), spatialDepth: source.depth,
      textureDistance: distanceOnTrack(track, event.time, age + event.time, units) };
  });
}
