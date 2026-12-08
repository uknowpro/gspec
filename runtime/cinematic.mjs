import { distances, ground, pulseDuration, tile } from './terrain.mjs';

const sceneWidth = 360;
const sceneHeight = 200;
const tau = Math.PI * 2;
const glowWhite = '#f8efff';
const clamp = (value) => Math.max(0, Math.min(1, value));
const random = (index) => {
  const value = Math.sin(index * 113.719 + 0.37) * 43758.5453;
  return value - Math.floor(value);
};

let backdrop;

function fill(context, color, x, y, width, height) {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
}

function polygon(context, color, points) {
  context.beginPath();
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.closePath();
  context.fillStyle = color;
  context.fill();
}

function glow(context, x, y, radius, color, opacity) {
  const light = context.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, `${color}00`);
  context.globalAlpha = opacity;
  fill(context, light, x - radius, y - radius, radius * 2, radius * 2);
  context.globalAlpha = 1;
}

export function buildBackdrop(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.scale(width / sceneWidth, height / sceneHeight);
  const night = context.createLinearGradient(0, 0, 0, 167);
  night.addColorStop(0, '#090b19');
  night.addColorStop(0.54, '#1e2142');
  night.addColorStop(1, '#654263');
  fill(context, night, 0, 0, sceneWidth, sceneHeight);
  glow(context, 239, 54, 91, '#645aab', 0.56);
  glow(context, 106, 107, 78, '#ac63ae', 0.2);

  for (let index = 0; index < 74; index++) {
    const x = Math.floor(random(index * 5 + 1) * sceneWidth);
    const y = 12 + Math.floor(random(index * 5 + 2) * 103);
    fill(context, ['#453e6b', '#6b6298', '#a298c4'][index % 3], x, y, index % 19 === 0 ? 2 : 1, 1);
  }

  context.save();
  context.beginPath();
  context.arc(244, 48, 24, 0, tau);
  context.clip();
  const moon = context.createLinearGradient(0, 24, 0, 72);
  moon.addColorStop(0, '#efe1f8');
  moon.addColorStop(1, '#9c8dc9');
  fill(context, moon, 218, 21, 52, 54);
  for (let index = 0; index < 23; index++) {
    const x = 217 + Math.floor(random(index * 3 + 401) * 49);
    const y = 29 + Math.floor(random(index * 3 + 402) * 40);
    fill(context, index % 2 ? '#d2bddc' : '#b2a4d16b', x, y, 6 + index % 8, 1 + (index % 3 === 0));
  }
  context.restore();

  polygon(context, '#24243f', [[0, 97], [19, 75], [32, 83], [52, 61], [78, 82], [95, 74], [130, 103], [159, 79], [188, 93], [218, 87], [241, 100], [272, 85], [299, 86], [319, 75], [360, 103], [360, 154], [0, 151]]);
  polygon(context, '#191d34', [[0, 82], [13, 96], [36, 99], [51, 112], [78, 96], [108, 114], [139, 106], [182, 120], [211, 100], [244, 117], [271, 103], [313, 98], [360, 109], [360, 153], [0, 154]]);

  for (let index = 0; index < 49; index++) {
    const x = index * 8 - 4;
    const y = 104 + Math.floor(random(index + 719) * 27);
    const width = 4 + index % 6;
    fill(context, index % 3 ? '#20223e' : '#252642', x, y, width, 40);
    if (index % 5 === 2) {
      fill(context, '#947ea1', x + 1, y + 6, 1, 1);
      fill(context, '#504b78', x + 3, y + 9, 1, 2);
    }
  }

  const mist = context.createLinearGradient(0, 101, 0, 145);
  mist.addColorStop(0, '#c685b300');
  mist.addColorStop(0.53, '#c685b338');
  mist.addColorStop(1, '#c685b306');
  fill(context, mist, 0, 101, 360, 44);
  fill(context, '#c08cb92e', 22, 123, 235, 1);
  fill(context, '#ab9bc12b', 131, 126, 215, 1);

  for (const [x, y, height] of [[20, 57, 77], [31, 63, 71], [283, 65, 64], [315, 65, 69], [338, 77, 59]]) {
    fill(context, '#141729', x, y, 7, height);
    fill(context, '#34334c', x, y, 2, height);
    fill(context, '#41405d', x - 2, y + 3, 12, 3);
    fill(context, '#262741', x + 4, y + 12, 1, height - 10);
    fill(context, '#85b5ba', x + 2, y + 19, 1, 4);
  }

  const lintel = [[16, 46], [44, 46], [52, 51], [115, 51], [118, 56], [41, 56], [36, 61], [16, 61]];
  polygon(context, '#17192d', lintel);
  fill(context, '#46435c', 16, 46, 28, 1);
  fill(context, '#36374f', 50, 51, 64, 1);
  polygon(context, '#17192e', [[272, 55], [322, 55], [334, 63], [350, 63], [356, 69], [319, 69], [312, 63], [277, 63]]);
  fill(context, '#3e3b53', 272, 55, 49, 1);
  fill(context, '#3b3954', 289, 81, 26, 1);

  ground.forEach((y, index) => {
    const x = index * tile;
    fill(context, '#101226', x, y, tile, 200 - y);
    fill(context, '#30334e', x, y, tile, 4);
    fill(context, index % 4 === 0 ? '#777396' : '#515474', x, y, tile, 1);
    fill(context, '#252941', x + (index % 2), y + 5, tile - 2, 7);
    fill(context, '#333651', x + 1, y + 5, tile - 3, 1);
    fill(context, '#17192e', x, y + 13, tile, 1);
    fill(context, '#252842', x + 5, y + 18, 6, 2);
    if (index % 4 === 1) fill(context, '#556c86', x + 3, y + 3, 4, 1);
    for (let chip = 0; chip < 5; chip++) {
      const seed = index * 13 + chip;
      fill(context, '#1e2039', x + Math.floor(random(seed * 3) * 11), y + 22 + Math.floor(random(seed * 3 + 1) * 34), 2, 1);
    }
  });

  for (const [x, y] of [[6, 144], [40, 143], [65, 153], [258, 147], [331, 150], [352, 149]]) {
    polygon(context, '#111326', [[x - 8, 200], [x - 5, y + 6], [x, y], [x + 3, y + 10], [x + 6, y + 13], [x + 8, 200]]);
    fill(context, '#35334d', x, y, 1, 9);
    fill(context, '#77738b', x + 1, y + 6, 1, 2);
  }

  const fade = context.createLinearGradient(0, 141, 0, 200);
  fade.addColorStop(0, '#08091700');
  fade.addColorStop(1, '#080917db');
  fill(context, fade, 0, 141, 360, 59);
  return canvas;
}

function actor(context, x, y, energy, strike, color) {
  const lean = strike ? 3 : 0;
  const head = x - 7 + lean;
  const scarf = [[head - 1, y - 25], [head - 15 - energy * 10, y - 26], [head - 21 - energy * 9, y - 23], [head - 14, y - 22], [head + 1, y - 21]];
  polygon(context, '#a74b75', scarf);
  polygon(context, '#181728', [[head - 6, y - 19], [head + 5, y - 21], [head + 10, y - 15], [head + 10, y - 9], [head + 1, y - 7], [head - 4, y - 2], [head - 12, y - 1], [head - 8, y - 8]]);
  polygon(context, '#51517b', [[head - 6, y - 18], [head + 4, y - 20], [head + 8, y - 15], [head + 3, y - 13], [head - 5, y - 11]]);
  fill(context, '#817ca0', head - 5, y - 18, 8, 1);
  fill(context, '#262337', head - 4, y - 28, 10, 7);
  fill(context, '#dcd6f1', head - 4, y - 29, 8, 4);
  fill(context, '#f2e8ff', head - 3, y - 29, 7, 1);
  fill(context, '#bdaccd', head + 3, y - 25, 4, 3);
  fill(context, '#f1b8bf', head + 5, y - 24, 2, 1);
  polygon(context, '#26273f', [[head - 1, y - 10], [head + 7, y - 10], [head + 11, y - 3], [head + 16, y - 2], [head + 16, y], [head + 6, y], [head + 3, y - 5]]);
  fill(context, '#747093', head + 6, y - 2, 7, 1);
  fill(context, '#747093', head - 13, y - 1, 7, 1);
  polygon(context, '#9d94c2', [[head + 4, y - 19], [head + 15, y - (strike ? 11 : 18)], [head + 13, y - (strike ? 9 : 15)], [head + 6, y - 14]]);
  if (strike) {
    context.strokeStyle = glowWhite;
    context.shadowBlur = 7;
    context.shadowColor = color;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(head + 14, y - 10);
    context.quadraticCurveTo(x + 15, y - 5, x + 28, y - 2);
    context.stroke();
    context.shadowBlur = 0;
  } else {
    polygon(context, '#bac3dc', [[head + 13, y - 18], [head + 26, y - 27], [head + 29, y - 28], [head + 25, y - 24], [head + 13, y - 16]]);
  }
}

function paintCharge(context, x, y, progress, color) {
  glow(context, x + 15, y - 22, 17 + progress * 29, color, progress ** 2 * 0.62);

  for (let index = 0; index < 44; index++) {
    const phase = (progress * 1.36 + random(index + 97)) % 1;
    const angle = random(index + 195) * tau + phase * 2;
    const radius = (1 - phase) * (14 + random(index + 305) * 49);
    const px = x + 14 + Math.cos(angle) * radius;
    const py = y - 20 + Math.sin(angle) * radius * 0.68;
    context.globalAlpha = Math.sin(phase * Math.PI) * progress * 0.9;
    fill(context, index % 4 ? color : glowWhite, Math.round(px), Math.round(py), index % 3 ? 1 : 2, 1);
  }

  context.globalAlpha = 1;
}

function paintSlash(context, x, y, age, color) {
  const energy = clamp(1 - age / 0.4);
  if (!energy) return;
  const sweep = Math.min(1, 0.58 + age * 5);
  const travel = age * 10;
  context.save();
  context.translate(x + travel, y - 5);
  context.globalCompositeOperation = 'screen';
  glow(context, 2, -13, 61, color, energy * 0.48);
  context.scale(sweep, 1);

  const arc = new Path2D('M -64 -46 Q -9 -61 37 -32 Q 62 -17 41 -6 Q 27 3 -12 1 Q 23 -3 34 -13 Q 43 -22 24 -31 Q -10 -51 -64 -46 Z');
  const colorBand = context.createLinearGradient(-44, -49, 36, -8);
  colorBand.addColorStop(0, `${color}00`);
  colorBand.addColorStop(0.52, color);
  colorBand.addColorStop(1, glowWhite);
  context.globalAlpha = energy;
  context.fillStyle = colorBand;
  context.shadowColor = color;
  context.shadowBlur = 12 * energy;
  context.fill(arc);
  context.shadowBlur = 0;
  context.strokeStyle = glowWhite;
  context.lineWidth = 0.9;
  context.stroke(new Path2D('M -43 -47 Q 6 -51 37 -29 Q 60 -14 34 -6'));
  context.globalAlpha *= 0.58;
  context.strokeStyle = '#8ffbe8';
  context.lineWidth = 0.75;
  context.stroke(new Path2D('M -47 -40 Q 9 -42 27 -27 Q 42 -17 30 -11'));
  context.restore();
}

function paintPulse(context, pulse, time, origin, afterglow) {
  const originDistance = distances[origin];
  const width = pulse.width;

  ground.forEach((y, index) => {
    const x = index * tile;
    const distance = Math.abs(distances[index] - originDistance);
    const age = time - distance / pulse.speed;
    if (age < 0) return;
    const flare = clamp(1 - age / (pulse.duration / 1000));
    const residue = afterglow > 0 ? clamp(1 - age / afterglow) * 0.64 : 0;
    if (!flare && !residue) return;
    const front = clamp(1 - age * pulse.speed / width);

    if (front > 0) glow(context, x + 6, y, 14 + front * 8, pulse.color, front * 0.41);

    context.globalAlpha = Math.max(flare * 0.97, residue);
    fill(context, pulse.color, x, y - 1, 12, flare ? 2 : 1);
    if (front > 0) {
      context.globalAlpha = front;
      fill(context, glowWhite, x + 1, y - 1, 9, 1);
      polygon(context, '#b8fff3', [[x + 9, y - 1], [x + 10, y - 6 - front * 5], [x + 11, y - 2]]);
    }

    const depth = index % 3 + 2;
    context.globalAlpha = residue * (0.6 + 0.4 * Math.sin(time * 13 + index * 1.9) ** 2);
    polygon(context, pulse.color, [[x + 1, y], [x + 6, y + depth], [x + 4, y + depth + 6], [x + 10, y + depth + 11], [x + 5, y + depth + 6], [x + 7, y + depth]]);
    context.globalAlpha = 1;
  });
}

function paintSparks(context, x, y, time, count, color) {
  context.save();
  context.globalCompositeOperation = 'screen';
  for (let index = 0; index < count; index++) {
    const lifetime = 0.22 + random(index * 7 + 67) * 0.94;
    if (time >= lifetime) continue;
    const vx = (random(index * 7 + 68) - 0.5) * 220;
    const vy = 29 + random(index * 7 + 69) * 144;
    const gravity = 122;
    const px = x + vx * time;
    const py = y - 2 - vy * time + gravity * time * time;
    if (py >= y + 2) continue;
    const alpha = 1 - time / lifetime;
    const streak = 0.008 + random(index * 7 + 70) * 0.023;
    const shade = index % 8 === 0 ? '#9ffce4' : index % 3 ? color : glowWhite;
    context.globalAlpha = alpha * alpha;
    context.strokeStyle = shade;
    context.lineWidth = index % 7 === 0 ? 1.8 : 0.65;
    context.beginPath();
    context.moveTo(px, py);
    context.lineTo(px - vx * streak, py + (vy - 2 * gravity * time) * streak);
    context.stroke();
    fill(context, shade, Math.round(px), Math.round(py), 1.2, 1.2);
  }
  context.restore();
}

function paintShock(context, x, y, age, color) {
  const life = clamp(1 - age / 0.34);
  if (!life) return;
  const radius = 8 + age * 165;
  context.save();
  context.globalCompositeOperation = 'screen';
  glow(context, x + 5, y - 1, 34 + age * 53, color, life * life * 0.7);
  context.globalAlpha = life * 0.64;
  context.strokeStyle = color;
  context.lineWidth = 1.05;
  context.beginPath();
  context.ellipse(x + 4, y - 1, radius, radius * 0.18, 0, 0, tau);
  context.stroke();
  context.globalAlpha = life * 0.4;
  context.strokeStyle = glowWhite;
  context.beginPath();
  context.ellipse(x + 4, y - 1, radius * 0.74, radius * 0.10, 0, 0, tau);
  context.stroke();
  context.restore();
}

export function cinematicDuration(effect, origin) {
  const { windup, hitstop, afterglow } = effect.cinematic;
  const travel = pulseDuration(effect.pulse, origin) - effect.pulse.duration / 1000;
  const tail = Math.max(effect.pulse.duration, afterglow) / 1000;
  return (windup + hitstop) / 1000 + Math.max(travel + tail, 0.4);
}

export function drawCinematic(canvas, effect, time, origin, { transparent = false, screenStrength = 1, showActor = true } = {}) {
  if (!transparent && (!backdrop || backdrop.width !== canvas.width || backdrop.height !== canvas.height)) {
    backdrop = buildBackdrop(canvas.width, canvas.height);
  }

  const { windup, hitstop, shake, sparks, afterglow } = effect.cinematic;
  const strikeTime = time - windup / 1000;
  const strike = strikeTime >= 0;
  const age = Math.max(0, strikeTime - hitstop / 1000);
  const color = effect.pulse.color;
  const context = canvas.getContext('2d');
  const x = origin * tile + 7;
  const y = ground[origin];
  const kick = strike && !transparent ? Math.exp(-strikeTime * 15) * shake * screenStrength : 0;
  const dx = Math.sin(strikeTime * 84) * kick;
  const dy = Math.cos(strikeTime * 108) * kick * 0.35;
  context.setTransform(canvas.width / sceneWidth, 0, 0, canvas.height / sceneHeight, 0, 0);
  if (transparent) context.clearRect(0, 0, sceneWidth, sceneHeight);
  else fill(context, '#101222', 0, 0, sceneWidth, sceneHeight);
  context.save();
  context.translate(dx, dy);
  if (!transparent) context.drawImage(backdrop, 0, 0, sceneWidth, sceneHeight);

  if (strike) paintPulse(context, effect.pulse, age, origin, afterglow / 1000);
  else paintCharge(context, x, y, clamp(time / (windup / 1000)), color);

  if (!transparent && showActor) actor(context, x, y, strike ? clamp(1 - age) : clamp(time * 2), strike && age < 0.34, color);

  if (strike) {
    paintSlash(context, x, y, age, color);
    paintShock(context, x, y, age, color);
    paintSparks(context, x + 4, y, age + 0.027, sparks, color);
  }

  context.restore();
  if (!transparent && strike && strikeTime < 0.048) {
    context.globalAlpha = (1 - strikeTime / 0.048) * 0.34;
    fill(context, '#e5caff', 0, 0, sceneWidth, sceneHeight);
    context.globalAlpha = 1;
  }
}
