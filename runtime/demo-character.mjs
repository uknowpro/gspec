import { spriteFrameAt } from './sprites.mjs';

export const demoRoles = ['caster', 'target'];
export const demoPhases = ['idle', 'charge', 'action', 'recovery'];
export const demoAnchorNames = ['hand', 'muzzle', 'mouth'];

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

export function demoPlacement(frame, slot, x, y, scale) {
  const flip = slot.flip !== frame.flipX;
  const foot = [x + slot.x, y + slot.y];
  const factor = scale * slot.scale / 100;
  const angle = slot.angle * Math.PI / 180;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const shift = (point) => {
    const dx = (point[0] - frame.pivot[0]) * factor * (flip ? -1 : 1);
    const dy = (point[1] - frame.pivot[1]) * factor;
    return [foot[0] + dx * cosine - dy * sine, foot[1] + dx * sine + dy * cosine];
  };
  const anchors = {
    hand: [frame.width * .73, frame.height * .43],
    muzzle: [frame.width * .92, frame.height * .38],
    mouth: [frame.width * .66, frame.height * .27],
    ...frame.anchors,
  };
  return { foot, factor, flip, angle, anchors: Object.fromEntries(Object.entries(anchors).map(([name, point]) => [name, shift(point)])) };
}

export function paintDemoCharacter(context, asset, slot, x, y, time, phase, { guides = false } = {}) {
  const frame = demoFrame(asset, time, phase);
  if (!frame) return undefined;
  const span = asset.size ?? Math.max(1, ...asset.clip.frames.map(({ height }) => height));
  const placement = demoPlacement(frame, slot, x, y, 42 / span);
  const { foot: [fx, fy], factor, flip, angle, anchors } = placement;
  context.save();
  context.fillStyle = '#061224a0';
  context.beginPath();
  context.ellipse(fx, fy + .5, 11 * slot.scale / 100, 2 * slot.scale / 100, 0, 0, Math.PI * 2);
  context.fill();
  context.translate(fx, fy);
  if (asset.pixelArt) context.imageSmoothingEnabled = false;
  if (angle) context.rotate(angle);
  context.scale(flip ? -factor : factor, factor);
  context.drawImage(asset.images[frame.page], frame.x, frame.y, frame.width, frame.height,
    -frame.pivot[0], -frame.pivot[1], frame.width, frame.height);
  context.restore();
  if (guides) {
    context.save();
    context.lineWidth = .75;
    context.font = '7px system-ui';
    for (const [name, [ax, ay]] of [['foot', [fx, fy]], [slot.anchor, anchors[slot.anchor]]]) {
      context.strokeStyle = context.fillStyle = name === 'foot' ? '#b9f2ce' : '#fff1a7';
      context.beginPath();
      context.moveTo(ax - 3, ay);
      context.lineTo(ax + 3, ay);
      context.moveTo(ax, ay - 3);
      context.lineTo(ax, ay + 3);
      context.stroke();
      context.fillText(name, ax + 4, ay - 3);
    }
    context.restore();
  }
  return placement;
}

export function demoCue(path) {
  if (!demoSpritePath(path)) throw new TypeError('Invalid character sprite path.');
  return `cue "character" {\n  timing {\n    at = 0ms\n    lifetime = 1s\n  }\n  visual "sprite" {\n    sprite = ${path}\n    size = 42px\n  }\n}`;
}
