import { impactAt, seededRandom, valueAt, visibilityAt } from './timeline.mjs';
import { spriteFrameAt } from './sprites.mjs';
import { motionContactsAt, motionPoint, motionZonesAt, poseAt } from './motion.mjs';
import { clockElapsed } from './clocks.mjs';
import { activeMotionTime } from './motion-state.mjs';

const fullCircle = Math.PI * 2;
const white = '#f7f4ff';
const radians = Math.PI / 180;
const blendModes = { normal: 'source-over', add: 'lighter', screen: 'screen', multiply: 'multiply' };

function stroke(context, color, width, points) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.beginPath();
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.stroke();
}

function light(context, color, radius, strength) {
  if (radius <= 0) return;
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, `${color}00`);
  context.globalAlpha *= strength;
  context.fillStyle = gradient;
  context.fillRect(-radius, -radius, radius * 2, radius * 2);
}

function ring(context, { size, color, bloom, thickness }, t) {
  const radius = size * (0.24 + t * 1.55);
  context.shadowBlur = bloom ?? 7;
  context.shadowColor = color;
  context.strokeStyle = color;
  context.lineWidth = thickness ?? 0.6 + (1 - t) * 2.2;
  context.beginPath();
  context.ellipse(0, 0, radius, radius * 0.54, 0, 0, fullCircle);
  context.stroke();
  context.strokeStyle = white;
  context.lineWidth = 0.55;
  context.beginPath();
  context.ellipse(0, 0, radius * 0.9, radius * 0.45, 0, 0, fullCircle);
  context.stroke();
}

function flash(context, { size, color, flashShape, direction }, t) {
  light(context, color, size * (0.65 + t * 0.85), (1 - t) ** 1.8);
  const ray = size * (0.45 + t * 0.95);
  if (flashShape === 'directional') {
    if (direction) context.rotate(direction * radians);
    stroke(context, white, 1.1, [[-ray * 0.18, 0], [ray * 1.4, 0]]);
    stroke(context, color, 0.9, [[0, -ray * 0.08], [ray * 1.02, -ray * 0.45]]);
    stroke(context, color, 0.9, [[0, ray * 0.08], [ray * 0.84, ray * 0.42]]);
    return;
  }
  stroke(context, white, 0.75, [[-ray, 0], [ray, 0]]);
  stroke(context, color, 0.8, [[0, -ray * 0.62], [0, ray * 0.62]]);
}

function glow(context, { size, color }, t) {
  light(context, color, size * (0.8 + t * 0.7), Math.sin(Math.PI * t) ** 0.65);
}

function bounceParticle(vx, vy, gravity, floor, bounce, friction, time) {
  const impactSpeed = Math.sqrt(vy * vy + 2 * gravity * floor);
  const first = (impactSpeed - vy) / gravity;
  if (time < first) return { x: vx * time, y: vy * time + gravity * time * time / 2 };
  let x = vx * first;
  let remaining = time - first;
  let speed = impactSpeed;
  for (let index = 0; index < 16; index++) {
    speed *= bounce;
    vx *= 1 - friction;
    if (speed < 1) break;
    const flight = 2 * speed / gravity;
    if (remaining < flight) return { x: x + vx * remaining, y: floor - speed * remaining + gravity * remaining ** 2 / 2 };
    x += vx * flight;
    remaining -= flight;
  }
  return { x, y: floor };
}

export function particleStates(event, t) {
  const { size, seed, amount = 17, cone = 360, direction = 0, lifetime = 280, gravity, speedMin, speedMax, lifeSpread = 0, spin = 0,
    floor, bounce = 0, friction = 0 } = event;
  const random = seededRandom(seed);
  const particles = [];
  const seconds = t * lifetime / 1000;
  for (let index = 0; index < amount; index++) {
    const angle = (direction + (random() - (cone === 360 ? 0 : 0.5)) * cone) * radians;
    const variation = random();
    const length = size * (0.05 + random() * 0.18) * (1 - t);
    const lifespan = lifeSpread ? 1 - random() * lifeSpread / 100 : 1;
    if (t >= lifespan) continue;
    const base = speedMin ?? speedMax;
    const speed = base != null ? base + ((speedMax ?? base) - base) * variation : null;
    const radius = speed == null ? size * (0.5 + variation * 1.95) * (1 - (1 - t) ** 2) : speed * seconds;
    const initial = speed ?? size * (0.5 + variation * 1.95) * 2000 / lifetime;
    const point = floor != null && gravity > 0
      ? bounceParticle(Math.cos(angle) * initial, Math.sin(angle) * initial, gravity, floor, bounce / 100, friction / 100, seconds)
      : { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius + (gravity == null ? t * t * size * 1.3 : gravity * seconds * seconds / 2) };
    particles.push({ ...point, length, angle: angle + spin * radians * seconds, index });
  }
  return particles;
}

function particles(context, event, t) {
  const { size, color, bloom, shape, thickness } = event;
  context.shadowBlur = bloom ?? Math.min(9, size / 4);
  context.shadowColor = color;
  for (const { x, y, length, angle, index } of particleStates(event, t)) {
    const lineWidth = thickness ?? (index % 6 ? 0.8 : 1.5);
    if (shape === 'dot' || shape === 'square') {
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      context.fillStyle = index % 4 ? color : white;
      if (shape === 'square') context.fillRect(-lineWidth, -lineWidth, lineWidth * 2, lineWidth * 2);
      else {
        context.beginPath();
        context.ellipse(0, 0, lineWidth, lineWidth, 0, 0, fullCircle);
        context.fill();
      }
      context.restore();
      continue;
    }
    stroke(context, index % 4 ? color : white, lineWidth,
      [[x, y], [x - Math.cos(angle) * length, y - Math.sin(angle) * length]]);
  }
}

function trail(context, { size, color, seed, trailLength, thickness, direction }, t) {
  const random = seededRandom(seed);
  const strength = context.globalAlpha;
  if (direction) context.rotate(direction * radians);
  for (let index = 0; index < 7; index++) {
    const height = (random() - 0.5) * size * (0.5 + t);
    const distance = (trailLength ?? size) * (0.5 + random() * 1.5) * (0.3 + t);
    context.globalAlpha = strength * (0.44 + random() * 0.56);
    stroke(context, index % 3 ? color : white, thickness ?? 0.65 + (1 - t) * 0.5,
      [[-distance, height], [-distance * 0.2, height + t * size * 0.35]]);
  }
}

function tracer(context, { color, size, thickness, trailLength, bloom, fromX, fromY, x, y }, t) {
  const dx = fromX - x;
  const dy = fromY - y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return;
  const tail = Math.min(1, 1 - t + (trailLength ?? size) / distance);
  const head = 1 - t;
  context.shadowBlur = bloom ?? 9;
  context.shadowColor = color;
  context.lineCap = 'round';
  stroke(context, color, thickness ?? 3, [[dx * tail, dy * tail], [dx * head, dy * head]]);
  context.shadowBlur = 0;
  stroke(context, white, 0.75, [[dx * (tail + head) / 2, dy * (tail + head) / 2], [dx * head, dy * head]]);
}

function arc(context, { size, color, direction, trailLength, thickness, bloom }, t) {
  const spread = (trailLength ?? size) * (0.65 + t * 0.65);
  context.rotate(-0.42 + t * 0.7 + (direction ?? 0) * radians);
  context.shadowBlur = bloom ?? 10;
  context.shadowColor = color;
  context.strokeStyle = color;
  context.lineWidth = thickness ?? Math.max(0.5, size * 0.14 * (1 - t));
  context.beginPath();
  context.moveTo(-spread, -spread * 0.55);
  context.quadraticCurveTo(spread * 1.9, -spread, spread * 0.55, spread * 0.2);
  context.stroke();
  context.shadowBlur = 0;
  context.strokeStyle = white;
  context.lineWidth = 0.8;
  context.stroke();
}

function bolt(context, { size, color, seed, fromX, fromY, x, y }, t) {
  const random = seededRandom(seed + Math.floor(t * 6));
  const local = fromX === x && fromY === y;
  const points = [local ? [0, -size * 2.5] : [fromX - x, fromY - y]];
  for (let index = 1; index < 8; index++) {
    const remaining = 1 - index / 8;
    points.push([(fromX - x) * remaining + (random() - 0.5) * size * remaining, points[0][1] * remaining]);
  }
  points.push([0, 0]);
  context.shadowBlur = 9;
  context.shadowColor = color;
  stroke(context, color, 1.2 + 2.9 * (1 - t), points);
  context.shadowBlur = 0;
  stroke(context, white, 0.7, points);
  for (let index = 2; index < points.length - 1; index += 2) {
    const [x, y] = points[index];
    const direction = index % 4 ? 1 : -1;
    stroke(context, color, 0.55, [[x, y], [x + direction * size * 0.36, y + size * 0.42],
      [x + direction * size * (0.5 + random()), y + size * 0.61]]);
  }
}

function rain(context, { color, size, seed }, t, plan) {
  const random = seededRandom(seed);
  context.lineCap = 'round';
  const strength = context.globalAlpha;
  for (let index = 0; index < 115; index++) {
    const drift = 40 + random() * 170;
    const x = (random() * (plan.width + 34) + drift * (1 - t)) % (plan.width + 12) - plan.width / 2;
    const y = (random() * (plan.height + 18) + t * drift * 3) % (plan.height + 18) - plan.height / 2;
    const length = size * (0.22 + random() * 0.65);
    context.globalAlpha = strength * (0.12 + random() * 0.8);
    stroke(context, color, index % 7 ? 0.55 : 0.85, [[x, y], [x - length * 0.24, y + length]]);
  }
}

function veil(context, { color, x, y }, _time, plan) {
  context.fillStyle = color;
  context.fillRect(-x, -y, plan.width, plan.height);
}

const painters = { ring, flash, glow, particles, trail, tracer, arc, bolt, rain, veil,
  light: (context, { size, color, bloom }) => light(context, color, size, Math.min(1, (bloom ?? 90) / 100)) };

function drawSprite(context, asset, event, age, poseFrame) {
  if (!asset) return;
  const clip = event.playback && event.playback !== 'inherit' ? { ...asset.clip, playback: event.playback } : asset.clip;
  const frame = poseFrame ? clip.frames[poseFrame - 1] : spriteFrameAt(clip, age, event.activeFor ?? event.lifetime);
  if (!frame) return;
  const { page, x, y, width, height, pivot } = frame;
  const scale = event.size / asset.extent;
  if (event.direction) context.rotate(event.direction * radians);
  if (frame.flipX) context.scale(-1, 1);
  context.imageSmoothingEnabled = false;
  context.drawImage(asset.images[page], x, y, width, height, -pivot[0] * scale, -pivot[1] * scale, width * scale, height * scale);
}

function drawMotion(context, motion, time, anchors, sprites) {
  time = activeMotionTime(motion, time);
  if (time === undefined) return;
  const pose = poseAt(motion, time);
  const point = motion.target === 'attached' ? anchors?.[motion.anchor] ?? motion.origin : motion.origin;
  context.save();
  context.translate(point.x + pose.x, point.y + pose.y);
  context.rotate(pose.angle * radians);
  context.scale((motion.flip ? -1 : 1) * pose.scale / 100, pose.scale / 100);
  if (motion.sprite) {
    drawSprite(context, sprites?.get(motion.sprite), motion, Math.max(0, clockElapsed(motion.clock, motion.poses[0].time, time)), pose.frame);
  } else {
    const length = motion.size;
    context.strokeStyle = '#102326';
    context.lineWidth = length * 0.13;
    context.fillStyle = motion.color;
    context.beginPath();
    context.moveTo(-length * 0.52, -length * 0.16);
    context.lineTo(-length * 0.24, -length * 0.46);
    context.lineTo(length * 0.35, -length * 0.42);
    context.lineTo(length * 0.56, -length * 0.05);
    context.lineTo(length * 0.2, length * 0.34);
    context.lineTo(-length * 0.42, length * 0.31);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = '#15353b';
    context.fillRect(-length * 0.21, -length * 0.12, length * 0.59, length * 0.21);
    context.fillStyle = '#fff4c9';
    context.fillRect(length * 0.07, -length * 0.07, length * 0.23, length * 0.08);
  }
  context.restore();
}

export function drawCueEffects(canvas, plan, milliseconds, {
  transparent = false, anchors, sprites, camera, shake = true, flashStrength = 1, showZones = false, view, onlyVisual,
} = {}) {
  const context = canvas.getContext('2d');
  context.save();
  context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
  if (transparent) context.clearRect(0, 0, plan.width, plan.height);
  const impact = impactAt(plan, milliseconds);
  const stats = visibilityAt(plan, impact.time, camera, milliseconds, onlyVisual);
  if (shake && !transparent && (impact.offsetX || impact.offsetY)) context.translate(impact.offsetX * shake, impact.offsetY * shake);
  const drawables = [...(plan.motions ?? []).map((motion) => ({ motion, layer: motion.layer ?? 0 })),
    ...stats.visible.map((item) => ({ ...item, layer: item.event.layer ?? 0 }))];
  if (drawables.some(({ layer }) => layer !== 0)) drawables.sort((a, b) => a.layer - b.layer);
  for (const { motion, event, age } of drawables) {
    if (motion) { drawMotion(context, motion, impact.time, anchors, sprites); continue; }
    if (event.visual === 'afterimage') {
      const motion = plan.motionByName.get(event.motion);
      const opacity = valueAt(event, 'opacity', age, event.opacity);
      context.save();
      context.globalCompositeOperation = blendModes[event.blend] ?? 'source-over';
      for (let i = event.echoCount; i > 0; i--) {
        const time = impact.time - event.echoGap * i;
        if (time < 0) continue;
        context.globalAlpha = opacity * (1 - age / event.lifetime) * (1 - i / (event.echoCount + 1));
        drawMotion(context, motion, time, anchors, sprites);
      }
      context.restore();
      continue;
    }
    const paint = painters[event.visual];
    const sprite = event.visual === 'sprite' ? sprites?.get(event.sprite) : undefined;
    if (!paint && !sprite) continue;
    if (event.visual === 'flash' && !flashStrength) continue;
    const t = age / event.lifetime;
    context.save();
    if (view && event.parallax != null && event.parallax !== 100) {
      const depth = event.parallax / 100;
      const scale = Math.max(0.05, 1 + (view.scale - 1) * depth) / view.scale;
      context.translate(plan.width / 2 * (1 - scale) + view.x * (1 - scale * depth),
        plan.height / 2 * (1 - scale) + view.y * (1 - scale * depth));
      context.scale(scale, scale);
    }
    const joint = event.follows && plan.joints?.get(event.entity);
    const anchor = joint ? motionPoint(plan.motionByName.get(joint.motion), impact.time, joint, anchors)
      : event.follows && event.entity != null && anchors?.[event.entity];
    const offsetX = anchor ? anchor.x - event.anchorX : 0;
    const offsetY = anchor ? anchor.y - event.anchorY : 0;
    context.translate(event.x + offsetX, event.y + offsetY);
    context.globalCompositeOperation = blendModes[event.blend] ?? blendModes[sprite?.clip.blend] ?? (transparent ? 'source-over' : 'screen');
    const adjusted = event.curves || event.facingOffset ? { ...event, size: valueAt(event, 'size', age),
      direction: valueAt(event, 'direction', age, event.direction ?? 0) + (event.facingOffset ?? 0),
      bloom: valueAt(event, 'bloom', age) } : event;
    context.globalAlpha = event.curves?.opacity ? valueAt(event, 'opacity', age) : sprite ? event.opacity : event.opacity * (1 - t) ** 0.8;
    if (event.visual === 'flash') context.globalAlpha *= flashStrength;
    if (sprite) drawSprite(context, sprite, adjusted, age);
    else paint(context, adjusted, t, plan);
    context.restore();
  }
  if (showZones) for (const { role, x, y, radius } of motionZonesAt(plan, impact.time, anchors)) {
    context.strokeStyle = { contact: '#ffbc8d', receiver: '#86ded1', sensor: '#c4abff' }[role];
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, radius, 0, fullCircle);
    context.stroke();
  }
  if (showZones) for (const { point, normal } of motionContactsAt(plan, impact.time, anchors)) {
    const { x, y } = point;
    stroke(context, '#fff3b7', 1.5, [[x, y], [x + normal.x * 14, y + normal.y * 14]]);
    context.fillStyle = '#fff3b7';
    context.fillRect(x - 2, y - 2, 4, 4);
  }
  context.restore();
  return { active: stats.visible.length, total: stats.total, particles: stats.particles, omittedParticles: stats.omittedParticles };
}
