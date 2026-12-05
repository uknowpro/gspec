import { seededRandom, visibleEvents } from './timeline.mjs';

const fullCircle = Math.PI * 2;
const white = '#f7f4ff';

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

function ring(context, { size, color }, t) {
  const radius = size * (0.24 + t * 1.55);
  context.shadowBlur = 7;
  context.shadowColor = color;
  context.strokeStyle = color;
  context.lineWidth = 0.6 + (1 - t) * 2.2;
  context.beginPath();
  context.ellipse(0, 0, radius, radius * 0.54, 0, 0, fullCircle);
  context.stroke();
  context.strokeStyle = white;
  context.lineWidth = 0.55;
  context.beginPath();
  context.ellipse(0, 0, radius * 0.9, radius * 0.45, 0, 0, fullCircle);
  context.stroke();
}

function flash(context, { size, color }, t) {
  light(context, color, size * (0.65 + t * 0.85), (1 - t) ** 1.8);
  const ray = size * (0.45 + t * 0.95);
  stroke(context, white, 0.75, [[-ray, 0], [ray, 0]]);
  stroke(context, color, 0.8, [[0, -ray * 0.62], [0, ray * 0.62]]);
}

function glow(context, { size, color }, t) {
  light(context, color, size * (0.8 + t * 0.7), Math.sin(Math.PI * t) ** 0.65);
}

function particles(context, { size, color, seed }, t) {
  const random = seededRandom(seed);
  context.shadowBlur = Math.min(9, size / 4);
  context.shadowColor = color;
  for (let index = 0; index < 17; index++) {
    const direction = random() * fullCircle;
    const radius = size * (0.5 + random() * 1.95) * (1 - (1 - t) ** 2);
    const x = Math.cos(direction) * radius;
    const y = Math.sin(direction) * radius + t * t * size * 1.3;
    const length = size * (0.05 + random() * 0.18) * (1 - t);
    stroke(context, index % 4 ? color : white, index % 6 ? 0.8 : 1.5,
      [[x, y], [x - Math.cos(direction) * length, y - Math.sin(direction) * length]]);
  }
}

function trail(context, { size, color, seed }, t) {
  const random = seededRandom(seed);
  const strength = context.globalAlpha;
  for (let index = 0; index < 7; index++) {
    const height = (random() - 0.5) * size * (0.5 + t);
    const distance = size * (0.5 + random() * 1.5) * (0.3 + t);
    context.globalAlpha = strength * (0.44 + random() * 0.56);
    stroke(context, index % 3 ? color : white, 0.65 + (1 - t) * 0.5,
      [[-distance, height], [-distance * 0.2, height + t * size * 0.35]]);
  }
}

function arc(context, { size, color }, t) {
  const spread = size * (0.65 + t * 0.65);
  context.rotate(-0.42 + t * 0.7);
  context.shadowBlur = 10;
  context.shadowColor = color;
  context.strokeStyle = color;
  context.lineWidth = Math.max(0.5, size * 0.14 * (1 - t));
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

const painters = { ring, flash, glow, particles, trail, arc, bolt, rain };

export function drawCueEffects(canvas, plan, milliseconds, { transparent = false } = {}) {
  const context = canvas.getContext('2d');
  context.save();
  context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
  if (transparent) context.clearRect(0, 0, plan.width, plan.height);
  for (const { event, age } of visibleEvents(plan, milliseconds)) {
    const paint = painters[event.visual];
    if (!paint) continue;
    const t = age / event.lifetime;
    context.save();
    context.translate(event.x, event.y);
    context.globalCompositeOperation = transparent ? 'source-over' : 'screen';
    context.globalAlpha = event.opacity * (1 - t) ** 0.8;
    paint(context, event, t, plan);
    context.restore();
  }
  context.restore();
}
