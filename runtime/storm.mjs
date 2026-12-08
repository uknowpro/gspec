import { buildBackdrop } from './cinematic.mjs';
import { demoPhase } from './demo-character.mjs';
import { distances, ground, tile } from './terrain.mjs';

const width = 360;
const height = 200;
const flashLength = 0.31;
const white = '#f3ffff';
const tau = 2 * Math.PI;
const clamp = (value) => Math.max(0, Math.min(1, value));
let backdrop;

export const stormOrigin = 15;

function random(seed) {
  const value = Math.sin(seed * 107.91 + 0.43) * 43758.5453;
  return value - Math.floor(value);
}

export function planStorm(effect, origin) {
  const { bolts, reach, stagger } = effect.storm;
  const { windup, hitstop, afterglow } = effect.cinematic;
  const candidates = ground.map((_, index) => index)
    .filter((index) => index !== origin && Math.abs(index - origin) <= reach);
  const targets = [origin];

  // Pick the most isolated tile each time so sparse and dense strikes both cover the selected area.
  while (targets.length < bolts && candidates.length) {
    const gap = (index) => Math.min(...targets.map((target) => Math.abs(distances[index] - distances[target])));
    const candidate = candidates.reduce((best, index) => gap(index) > gap(best) ? index : best);
    targets.push(candidate);
    candidates.splice(candidates.indexOf(candidate), 1);
  }

  targets.sort((left, right) => Math.abs(left - origin) - Math.abs(right - origin));
  const strikes = targets.map((index, order) => ({
    tile: index,
    time: (windup + order * stagger) / 1000,
    primary: order === 0,
    order,
  }));
  const arrival = distances.map((distance, index) => Math.abs(index - origin) > reach
    ? Infinity
    : Math.min(...strikes.map((strike) => (
      strike.time + hitstop / 1000 + Math.abs(distance - distances[strike.tile]) / effect.pulse.speed
    ))));
  const last = strikes.at(-1).time;
  const lastArrival = Math.max(...arrival.filter(Number.isFinite));

  return {
    origin,
    strikes,
    arrival,
    first: strikes[0].time,
    last,
    lastArrival,
    poster: Math.min(last + 0.042, strikes[0].time + 0.23),
    duration: Math.max(last + flashLength, lastArrival + Math.max(afterglow, effect.pulse.duration) / 1000),
  };
}

function rect(context, color, x, y, w, h) {
  context.fillStyle = color;
  context.fillRect(x, y, w, h);
}

function glow(context, x, y, radius, color, alpha) {
  if (alpha <= 0) return;
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, `${color}00`);
  context.globalAlpha = alpha;
  rect(context, gradient, x - radius, y - radius, radius * 2, radius * 2);
  context.globalAlpha = 1;
}

function stroke(context, points, color, lineWidth, alpha) {
  if (alpha <= 0) return;
  context.globalAlpha = alpha;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.beginPath();
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.stroke();
  context.globalAlpha = 1;
}

function makeSky(canvas) {
  const scene = buildBackdrop(canvas.width, canvas.height);
  const context = scene.getContext('2d');
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.globalCompositeOperation = 'color';
  context.globalAlpha = 0.72;
  rect(context, '#265c85', 0, 0, width, height);
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;

  const night = context.createLinearGradient(0, 0, 0, 133);
  night.addColorStop(0, '#020914c4');
  night.addColorStop(0.42, '#07193599');
  night.addColorStop(1, '#0832520c');
  rect(context, night, 0, 0, width, 133);

  for (let layer = 0; layer < 4; layer++) {
    const y = 14 + layer * 8;
    const cloud = context.createLinearGradient(0, y - 11, 0, y + 20);
    cloud.addColorStop(0, '#0c132700');
    cloud.addColorStop(0.65, layer % 2 ? '#07122691' : '#081126cc');
    cloud.addColorStop(1, '#07112600');
    context.fillStyle = cloud;
    context.beginPath();
    context.moveTo(-14, y - 5);
    for (let segment = 0; segment < 11; segment++) {
      const x = segment * 36;
      const curve = (random(layer * 19 + segment) - 0.5) * 34;
      context.quadraticCurveTo(x + 15, y + curve, x + 34, y + 5);
    }
    context.lineTo(width + 25, y + 24);
    context.lineTo(-25, y + 24);
    context.fill();
  }

  return scene;
}

function paintRain(context, time, active) {
  for (let index = 0; index < 78; index++) {
    const seed = index * 5;
    const speed = 47 + random(seed + 4) * 82;
    const x = (random(seed + 1) * 391 - time * speed * 0.24 + 4000) % 391;
    const y = (random(seed + 2) * 169 + time * speed) % 169;
    const length = 1.4 + random(seed + 3) * 6.2;
    stroke(context, [[x, y], [x - length * 0.43, y + length]], '#9cd8ff', 0.4, (active ? 0.21 : 0.12) * random(seed + 5));
  }
}

function paintSummoner(context, x, y, charge, active, color) {
  const yLift = active ? 2 : charge * 3;
  context.save();
  context.translate(Math.round(x), Math.round(y - yLift));
  if (active) glow(context, 2, -15, 15, color, 0.38);
  rect(context, '#091326', -7, -13, 12, 8);
  rect(context, '#263d5d', -5, -16, 9, 8);
  rect(context, '#6b92ad', -5, -16, 7, 1);
  rect(context, '#11223c', -6, -7, 10, 4);
  rect(context, '#345269', -5, -4, 3, 4 + yLift);
  rect(context, '#223951', 2, -5, 3, 5 + yLift);
  rect(context, '#94afc6', -4, -23, 7, 4);
  rect(context, '#d2e2f0', -3, -23, 7, 1);
  rect(context, '#456183', -1, -19, 5, 3);
  rect(context, white, 3, -18, 1, 1);
  stroke(context, [[-4, -14], [-12 - charge * 3, -15], [-19, -12 + charge * 3]], '#6b6096', 1.7, 0.87);
  stroke(context, [[2, -13], [9, -19], [12, -25 - charge * 2]], '#a6bfd6', 1.7, 1);
  if (charge > 0) glow(context, 12, -26 - charge * 2, 5 + charge * 8, color, charge * 0.73);
  context.restore();
}

function paintStormCharacters(context, demo, layout, time, charge, color) {
  const milliseconds = time * 1000;
  const phase = demoPhase(milliseconds, layout.first * 1000);
  const target = layout.strikes.find(({ tile: cell }) => cell > layout.origin + 2) ?? layout.strikes.at(-1);
  const targetTile = target.tile === layout.origin ? Math.max(0, Math.min(ground.length - 1, layout.origin + (layout.origin + 4 < ground.length ? 4 : -4))) : target.tile;
  demo.paint(context, 'target', targetTile * tile + 6, ground[targetTile], milliseconds,
    demoPhase(milliseconds, target.time * 1000));
  const caster = demo.paint(context, 'caster', layout.origin * tile + 6, ground[layout.origin], milliseconds, phase);
  if (!caster) return;
  const energy = phase === 'charge' ? charge : phase === 'action' ? Math.exp(-(time - layout.first) * 7) : 0;
  if (energy > 0) {
    const [handX, handY] = caster.anchors[demo.anchor('caster')];
    glow(context, handX, handY, 5 + energy * 9, color, energy * 0.74);
  }
}

function paintCharge(context, layout, charge, time, color) {
  const center = layout.origin * tile + 6;
  glow(context, center, 39, 51 + charge * 70, color, charge * charge * 0.37);
  for (const [index, strike] of layout.strikes.entries()) {
    const x = strike.tile * tile + 6;
    const y = ground[strike.tile] - 1;
    const marker = clamp((charge - index / layout.strikes.length * 0.68) * 2.2);
    if (!marker) continue;
    const size = 4 + marker * 9;
    context.globalAlpha = marker * (0.34 + 0.31 * Math.sin(time * 34 + index) ** 2);
    context.strokeStyle = color;
    context.lineWidth = 0.63;
    context.beginPath();
    context.ellipse(x, y, size, size * 0.25, 0, 0, tau);
    context.stroke();
    context.globalAlpha = 1;
    stroke(context, [[x, y - 4], [x, y - marker * 18]], color, 0.55, marker * 0.64);
  }
  for (let mote = 0; mote < 36; mote++) {
    const seed = mote * 7;
    const angle = time * 3.6 + random(seed + 27) * tau;
    const distance = (24 + random(seed + 28) * 90) * (1 - charge * 0.6);
    const x = center + Math.cos(angle) * distance;
    const y = 34 + Math.sin(angle) * distance * 0.25;
    context.globalAlpha = charge * random(seed + 29);
    rect(context, mote % 4 ? color : white, Math.round(x), Math.round(y), 1 + mote % 3 * 0.4, 1);
  }
  context.globalAlpha = 1;
}

function lightningPath(x, y, seed, main) {
  const start = x + (random(seed + 5) - 0.5) * (main ? 114 : 53);
  const path = [[start, 8]];
  for (let part = 1; part < 10; part++) {
    const progress = part / 10;
    const swing = (random(seed + part * 7) - 0.5) * (main ? 45 : 24);
    path.push([start + (x - start) * progress + swing, 8 + (y - 8) * progress]);
  }
  path.push([x, y]);
  return path;
}

function forkPath(path, index, seed, main) {
  const anchor = path[1 + index % 8];
  const direction = index % 2 ? 1 : -1;
  const reach = (11 + random(seed + 271) * 36) * (main ? 1.38 : 0.85);
  const fall = 7 + random(seed + 274) * 22;
  return [anchor, [anchor[0] + direction * reach * 0.29, anchor[1] + fall * 0.48],
    [anchor[0] + direction * reach * 0.62, anchor[1] + fall * 0.63],
    [anchor[0] + direction * reach, anchor[1] + fall]];
}

function paintStrike(context, strike, age, forks, color) {
  const fade = clamp(1 - age / flashLength) ** 0.82;
  if (!fade) return;
  const x = strike.tile * tile + 6;
  const y = ground[strike.tile];
  const seed = 171 + strike.tile * 47 + Math.floor(age * 38) * 599;
  const main = strike.primary ? 1.65 : 1;
  const alpha = fade * (0.76 + random(seed + 1) * 0.24);
  const path = lightningPath(x, y, seed, strike.primary);
  glow(context, path[3][0], path[3][1] - 4, 34 * main, color, alpha * 0.19);
  glow(context, x, y, 29 * main, color, alpha * 0.88);
  glow(context, x, y, 13 * main, white, alpha * 0.82);
  context.shadowColor = color;
  context.shadowBlur = 10 * main;
  stroke(context, path, color, 5.4 * main, alpha * 0.34);
  stroke(context, path, color, 2.35 * main, alpha * 0.91);
  context.shadowBlur = 0;
  stroke(context, path, white, main * 0.86, alpha);

  for (let index = 0; index < forks; index++) {
    const branch = forkPath(path, index, seed + index * 37, strike.primary);
    stroke(context, branch, color, 1.4, alpha * 0.35);
    stroke(context, branch, white, 0.44, alpha * 0.69);
    if (strike.primary && index % 2 === 0) {
      const [x, y] = branch[2];
      stroke(context, [[x, y], [x + (index % 4 ? 1 : -1) * 12, y + 6]], color, 0.53, alpha * 0.67);
    }
  }
}

function paintGroundCurrent(context, effect, layout, time) {
  const { pulse } = effect;
  ground.forEach((y, index) => {
    const age = time - layout.arrival[index];
    if (age < 0) return;
    const x = index * tile;
    const fade = clamp(1 - age / (pulse.duration / 1000));
    const afterglow = effect.cinematic.afterglow / 1000;
    const residue = afterglow ? clamp(1 - age / afterglow) : 0;
    if (!fade && !residue) return;
    const leading = clamp(1 - age * pulse.speed / pulse.width);
    const path = [[x, y - 1], [x + 3, y - 1 - 2 * leading], [x + 7, y], [x + 10, y - 1 - leading], [x + 12, y - 1]];
    glow(context, x + 6, y + 1, 13, pulse.color, fade * (0.12 + leading * 0.37));
    stroke(context, path, pulse.color, 2, fade * 0.72 + residue * 0.15);
    stroke(context, path, white, 0.64, leading * 0.92);
    if (index % 2 === 0) {
      const depth = 3 + random(index + 72) * 8;
      stroke(context, [[x + 5, y], [x + 8, y + 3], [x + 4, y + depth], [x + 9, y + depth + 5]], pulse.color, 0.71, residue * (0.38 + 0.30 * Math.sin(time * 32 + index) ** 2));
    }
  });
}

function paintImpact(context, strike, age, sparks, color) {
  const life = clamp(1 - age / 0.52);
  if (!life) return;
  const x = strike.tile * tile + 6;
  const y = ground[strike.tile];
  context.globalAlpha = life * 0.78;
  context.strokeStyle = color;
  context.lineWidth = 0.75 + life * 0.5;
  context.beginPath();
  const radius = 5 + age * 100;
  context.ellipse(x, y, radius, radius * 0.17, 0, 0, tau);
  context.stroke();
  context.globalAlpha = 1;

  for (let index = 0; index < sparks; index++) {
    const seed = strike.tile * 921 + index * 9;
    const vx = (random(seed + 1) - 0.5) * (strike.primary ? 151 : 94);
    const vy = 23 + random(seed + 2) * 102;
    const t = age + 0.017;
    const px = x + t * vx;
    const py = y - vy * t + 118 * t * t;
    if (py > y) continue;
    stroke(context, [[px, py], [px - vx * 0.014, py + (vy - 236 * t) * 0.015]], index % 3 ? color : white, index % 7 ? 0.72 : 1.25, life ** 2 * random(seed + 3));
  }
}

export function drawStorm(canvas, effect, layout, time, { transparent = false, screenStrength = 1, showActor = true, demo } = {}) {
  if (!transparent && (!backdrop || backdrop.width !== canvas.width || backdrop.height !== canvas.height)) backdrop = makeSky(canvas);
  const context = canvas.getContext('2d');
  const color = effect.pulse.color;
  const active = time >= layout.first;
  const recent = layout.strikes.filter((strike) => time >= strike.time && time - strike.time < 0.52);
  const { shake, sparks } = effect.cinematic;
  const charge = clamp(time / layout.first);
  const kick = transparent ? 0 : recent.reduce((sum, strike) => sum + (strike.primary ? 1 : 0.13) * Math.exp(-(time - strike.time) * 18), 0) * shake * screenStrength;
  const dx = Math.sin(time * 91) * kick;
  const dy = Math.cos(time * 137) * kick * 0.36;

  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  // Extend the background at the edges before applying the camera shake.
  if (transparent) context.clearRect(0, 0, width, height);
  else context.drawImage(backdrop, -10, -6, width + 20, height + 12);
  context.save();
  context.translate(dx, dy);
  if (!transparent) {
    context.drawImage(backdrop, 0, 0, width, height);
    paintRain(context, time, recent.length > 0);
  }

  const x = layout.origin * tile + 6;
  const y = ground[layout.origin];
  if (!transparent && showActor && !demo?.overrides('caster')) {
    paintSummoner(context, x, y, charge * (active ? Math.exp(-(time - layout.first) * 3) : 1), recent.length > 0, color);
  }
  context.globalCompositeOperation = transparent ? 'source-over' : 'screen';
  if (!active) paintCharge(context, layout, charge, time, color);
  else {
    paintGroundCurrent(context, effect, layout, time);
    const onslaught = recent.reduce((energy, strike) => energy + clamp(1 - (time - strike.time) / 0.24) * (strike.primary ? 0.44 : 0.08), 0);
    if (onslaught > 0) glow(context, width / 2, 42, 153, color, onslaught * 0.42);
    const sparksPerStrike = Math.floor(sparks / layout.strikes.length);
    const extraSparks = sparks % layout.strikes.length;
    recent.forEach((strike) => {
      const age = time - strike.time;
      paintStrike(context, strike, age, effect.storm.forks, color);
      const sparkCount = sparksPerStrike + Number(strike.order < extraSparks);
      paintImpact(context, strike, Math.max(0, age - effect.cinematic.hitstop / 1000), sparkCount, color);
    });
  }
  // Keep the preview character readable in front of the primary lightning strike.
  if (!transparent && demo) {
    context.globalCompositeOperation = 'source-over';
    paintStormCharacters(context, demo, layout, time, charge, color);
  }
  context.restore();
}
