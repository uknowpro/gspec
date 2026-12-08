import { spriteFrameAt } from './sprites.mjs';
import { spritePicture } from './sprite-paint.mjs';
import { motionPoint, motionPoseAt, worldMotionPose } from './motion.mjs';
import { activeMotionTime } from './motion-state.mjs';

export const demoRoles = ['caster', 'target'];
export const demoPhases = ['idle', 'charge', 'action', 'recovery'];
export const demoAnchorNames = ['hand', 'muzzle', 'mouth', 'origin', 'foot', 'head'];

export function demoSpritePath(value) {
  return typeof value === 'string' && /^(?:sprites|sprite-samples)\/[a-z][\w-]{0,63}\.sprite\.json$/i.test(value);
}

function bounded(value, fallback, min, max) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function demoSlot(value = {}) {
  return {
    sprite: value?.sprite === 'none' || demoSpritePath(value?.sprite) ? value.sprite : '',
    scale: bounded(value?.scale, 100, 25, 300),
    x: bounded(value?.x, 0, -240, 240),
    y: bounded(value?.y, 0, -240, 240),
    angle: bounded(value?.angle, 0, -180, 180),
    flip: value?.flip === true,
    anchor: demoAnchorNames.includes(value?.anchor) ? value.anchor : 'hand',
  };
}

export function demoSettings(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || (value.version !== undefined && value.version !== 1) || Object.keys(value).some((key) => key !== 'version' && !demoRoles.includes(key))) {
    throw new TypeError('Invalid character preview settings.');
  }
  return { version: 1, ...Object.fromEntries(demoRoles.map((role) => [role, demoSlot(value[role])])) };
}

export function demoPhase(time, action, { windup = 500, actionTime = 180, recovery = 360 } = {}) {
  const age = time - action;
  if (age < -windup || age >= actionTime + recovery) return 'idle';
  if (age < 0) return 'charge';
  return age < actionTime ? 'action' : 'recovery';
}

export function demoFrame(asset, time, phase) {
  if (asset.poses) return asset.clip.frames[asset.poses[phase] ?? asset.poses.idle ?? 0];
  const clip = asset.clip;
  const milliseconds = clip.playback === 'once' ? Math.min(time, clip.duration - 0.001) : time;
  return spriteFrameAt(clip, Math.max(0, milliseconds));
}

export function demoGroundPoint(terrain, x) {
  let left;
  let right;
  for (const point of terrain ?? []) {
    if (point.x <= x && (!left || point.x >= left.x)) left = point;
    if (point.x > x && (!right || point.x < right.x)) right = point;
  }
  if (!left || !right) return (left ?? right) && { y: (left ?? right).y, angle: 0 };
  const rise = (right.y - left.y) / (right.x - left.x);
  return { y: left.y + (x - left.x) * rise, angle: Math.atan(rise) * 180 / Math.PI };
}

export function demoCastPositions(plan, scene, time, floor) {
  const contact = plan.flight?.landing ?? scene.impact;
  const action = plan.flight?.launch ?? plan.markers?.find(({ name }) =>
    ['trigger', 'cast', 'release', 'ignite', 'first_pulse'].includes(name))?.timeMs ?? plan.events[0]?.time ?? 0;
  const impact = plan.flight?.end ?? action;
  const route = plan.motionByName?.get('demo_route');
  const travel = route && motionPoseAt(route, time);
  const casterPhase = travel && time < plan.duration - 180
    ? (Math.floor(time / 210) % 2 ? 'action' : 'charge')
    : travel ? 'recovery' : demoPhase(time, action);
  const atAction = route && motionPoseAt(route, action);
  const originAt = (pose) => ({ x: scene.origin.x + (pose?.x ?? 0), y: scene.origin.y + (pose?.y ?? 0) });
  const origin = originAt(travel);
  const tooClose = Math.abs(contact.x - scene.origin.x) < 24 && Math.abs(contact.y - scene.origin.y) < 18;
  const caster = { x: origin.x, y: floor === undefined ? Math.min(plan.height - 5, origin.y + 14) : floor + (travel?.y ?? 0) };
  const target = { x: contact.x + (tooClose ? 34 : 0), y: floor ?? Math.min(plan.height - 5, contact.y + 14) };
  const socket = (name, at) => {
    const joint = plan.joints?.get(name);
    const motion = joint && plan.motionByName.get(joint.motion);
    const local = motion && activeMotionTime(motion, at);
    if (local === undefined) return undefined;
    const { angle, flip } = worldMotionPose(motion, at, local, scene.anchors);
    return { ...motionPoint(motion, at, joint, scene.anchors), angle, flip };
  };
  return { caster, target, anchors: { caster: origin, target: contact }, reference: { caster: originAt(atAction), target: contact },
    socket, terrain: floor === undefined ? scene.terrain : undefined, markers: plan.markers, time, action, impact, casterPhase };
}

export function paintDemoCast(context, members, assets, positions, { guides = false, onPlacement } = {}) {
  const { time, action, impact, casterPhase } = positions;
  for (const item of members) {
    const asset = assets.get(item.sprite);
    if (!asset) continue;
    const anchors = item.anchorClock === 'action' ? positions.reference ?? positions.anchors : positions.anchors;
    const marker = item.actionMarker && positions.markers?.find(({ name }) => name === item.actionMarker);
    const clock = marker?.timeMs ?? (item.role === 'target' ? impact : action);
    const socket = item.socket && positions.socket?.(item.socket, item.anchorClock === 'action' ? clock : time);
    const position = item.align === 'anchor' ? socket || anchors?.[item.role] : undefined;
    const { x, y } = position ?? positions[item.role] ?? positions.caster;
    const ground = item.groundMode === 'surface' && !position && demoGroundPoint(positions.terrain, x + item.x);
    const phase = marker ? demoPhase(time, clock) : item.role === 'target' ? demoPhase(time, impact) : item.role === 'ally' ? 'idle' : casterPhase;
    const referenceFrame = item.anchorClock === 'action' && item.align === 'anchor'
      ? demoFrame(asset, clock, item.role === 'ally' && !marker ? 'idle' : 'action') : undefined;
    const placement = paintDemoCharacter(context, asset, { ...item, referenceFrame, angle: item.angle + (position?.angle ?? ground?.angle ?? 0),
      flip: item.flip !== Boolean(position?.flip) }, x, ground?.y ?? y, time, phase, { guides });
    if (placement) onPlacement?.(item, placement);
  }
}

export function demoPlacement(frame, slot, x, y, scale) {
  const flip = Boolean(slot.flip) !== Boolean(frame.flipX);
  const shadow = [x + slot.x, y + slot.y];
  const foot = [shadow[0], shadow[1] - (slot.elevation ?? 0)];
  const factor = scale * slot.scale / 100;
  const angle = slot.angle * Math.PI / 180;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const shift = (point) => {
    const dx = (point[0] - frame.pivot[0]) * factor * (flip ? -1 : 1);
    const dy = (point[1] - frame.pivot[1]) * factor;
    return [foot[0] + dx * cosine - dy * sine, foot[1] + dx * sine + dy * cosine];
  };
  const anchors = {
    origin: frame.pivot,
    foot: frame.pivot,
    hand: [frame.width * .73, frame.height * .43],
    muzzle: [frame.width * .92, frame.height * .38],
    mouth: [frame.width * .66, frame.height * .27],
    head: [frame.width * .52, frame.height * .17],
    ...frame.anchors,
  };
  const anchor = Object.hasOwn(anchors, slot.anchor) ? slot.anchor : 'origin';
  return { foot, shadow, factor, flip, angle, anchor, pixels: anchors[anchor],
    anchors: Object.fromEntries(Object.entries(anchors).map(([name, point]) => [name, shift(point)])) };
}

export function alignedDemoPlacement(frame, slot, x, y, scale) {
  const placement = demoPlacement(frame, slot, x, y, scale);
  if (slot.align !== 'anchor') return placement;
  const reference = slot.referenceFrame ? demoPlacement(slot.referenceFrame, slot, x, y, scale) : placement;
  const [ax, ay] = reference.anchors[reference.anchor];
  return demoPlacement(frame, slot, x + reference.shadow[0] - ax, y + reference.shadow[1] - ay, scale);
}

export function compareDemoAnchors(reference, candidate) {
  const local = (placement, name) => {
    const point = placement.anchors[name];
    return point && [point[0] - placement.shadow[0], point[1] - placement.shadow[1]];
  };
  const reach = (placement) => {
    const [x, y] = local(placement, Object.keys(placement.anchors).find((name) => /(?:blade-?tip|weapon-?tip)/i.test(name)) ?? 'muzzle');
    return Math.hypot(x, y);
  };
  return { points: Object.fromEntries(['head', 'hand', 'foot'].map((name) => {
    const previous = local(reference, name), current = local(candidate, name);
    return [name, [current[0] - previous[0], current[1] - previous[1]]];
  })), reach: reach(candidate) - reach(reference) };
}

export function paintDemoCharacter(context, asset, slot, x, y, time, phase, { guides = false } = {}) {
  const frame = demoFrame(asset, time, phase);
  if (!frame) return undefined;
  const span = asset.size ?? Math.max(1, ...asset.clip.frames.map(({ height }) => height));
  const placement = alignedDemoPlacement(frame, slot, x, y, 42 / span);
  const { foot: [fx, fy], shadow: [sx, sy], factor, flip, angle, anchor, anchors } = placement;
  context.save();
  context.fillStyle = '#061224a0';
  context.beginPath();
  context.ellipse(sx, sy + .5, 11 * slot.scale / 100, 2 * slot.scale / 100, 0, 0, Math.PI * 2);
  context.fill();
  context.translate(fx, fy);
  if (asset.pixelArt) context.imageSmoothingEnabled = false;
  if (angle) context.rotate(angle);
  context.scale(flip ? -factor : factor, factor);
  const picture = spritePicture(asset.images[frame.page], frame);
  context.drawImage(picture.image, picture.x, picture.y, frame.width, frame.height,
    -frame.pivot[0], -frame.pivot[1], frame.width, frame.height);
  context.restore();
  if (guides) {
    context.save();
    context.lineWidth = .75;
    context.font = '7px system-ui';
    for (const name of new Set(['foot', anchor])) {
      const [ax, ay] = anchors[name];
      context.strokeStyle = context.fillStyle = name === 'foot' ? '#b9f2ce' : '#fff1a7';
      context.beginPath();
      context.moveTo(ax - 3, ay);
      context.lineTo(ax + 3, ay);
      context.moveTo(ax, ay - 3);
      context.lineTo(ax, ay + 3);
      context.stroke();
      context.fillText(name, ax + 4, ay - 3);
    }
    if (slot.referenceFrame && slot.referenceFrame !== frame) {
      const reference = alignedDemoPlacement(slot.referenceFrame, slot, x, y, 42 / span);
      const [ax, ay] = reference.anchors[reference.anchor];
      const [bx, by] = anchors[anchor];
      context.strokeStyle = '#73c9ff';
      context.beginPath();
      context.moveTo(ax, ay);
      context.lineTo(bx, by);
      context.stroke();
    }
    context.restore();
  }
  return placement;
}

export function demoCue(path) {
  if (!demoSpritePath(path)) throw new TypeError('Invalid character sprite path.');
  return `cue "character" {\n  timing {\n    at = 0ms\n    lifetime = 1s\n  }\n  visual "sprite" {\n    sprite = ${path}\n    size = 42px\n  }\n}`;
}
