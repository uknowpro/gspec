import { seededRandom } from './random.mjs';
import { mixColor } from './color.mjs';

const radians = Math.PI / 180;
const sparkLifetime = 0.095;

function bounceParticle(vx, vy, gravity, floor, bounce, friction, time, onContact) {
  const impactSpeed = Math.sqrt(vy * vy + 2 * gravity * floor);
  const first = (impactSpeed - vy) / gravity;
  if (time < first) return { x: vx * time, y: vy * time + gravity * time * time / 2 };
  let x = vx * first;
  let remaining = time - first;
  let speed = impactSpeed;
  for (let index = 0; index < 16; index++) {
    onContact?.(remaining, x, speed + Math.abs(vx) * friction, vx, index);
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

function emitImpactSparks(sparks, age, x, floor, force, vx, size, maximum, seed) {
  if (age >= sparkLifetime) return;
  const count = Math.min(maximum, Math.floor(maximum * force / 160));
  const random = seededRandom(seed);
  const progress = age / sparkLifetime;
  for (let index = 0; index < count; index++) {
    const angle = (-90 + (random() - .5) * 125) * radians;
    const velocity = 28 + random() * Math.min(force, 160) * .65;
    sparks.push({ x: x + age * (Math.cos(angle) * velocity + vx * .22),
      y: floor + Math.sin(angle) * velocity * age * (1 - progress),
      length: size * .16 * (1 - progress), angle, index, alpha: 1 - progress });
  }
}

export function particleStates(event, t) {
  const { size, seed, amount = 17, cone = 360, direction = 0, lifetime = 280, gravity, speedMin, speedMax, lifeSpread = 0, spin = 0,
    floor, bounce = 0, friction = 0, impactSparks = 0, endScale, endColor, endOpacity,
    swirl = 0, swirlRate = 2.4 } = event;
  const random = seededRandom(seed);
  const particles = [];
  const sparks = [];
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
    const onContact = impactSparks ? (age, x, force, vx, hit) => emitImpactSparks(sparks, age, x, floor, force, vx, size,
      impactSparks, seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(hit + 1, 0x85ebca6b)) : undefined;
    const point = floor != null && gravity > 0
      ? bounceParticle(Math.cos(angle) * initial, Math.sin(angle) * initial, gravity, floor, bounce / 100, friction / 100, seconds, onContact)
      : { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius + (gravity == null ? t * t * size * 1.3 : gravity * seconds * seconds / 2) };
    if (swirl) {
      const phase = variation * Math.PI * 2;
      const motion = seconds * swirlRate * Math.PI * 2;
      point.x += swirl * (Math.sin(phase + motion) - Math.sin(phase)) * t;
      point.y += swirl * 0.56 * (Math.cos(phase + motion) - Math.cos(phase)) * t;
      if (floor != null) point.y = Math.min(point.y, floor);
    }
    const progress = t / lifespan;
    const scale = endScale === undefined ? 1 : 1 + (endScale / 100 - 1) * progress;
    particles.push({ ...point, length: length * scale, angle: angle + spin * radians * seconds, index,
      ...(endScale !== undefined && { scale }),
      ...(endColor && { color: mixColor(event.color, endColor, progress) }),
      ...(endOpacity !== undefined && { alpha: 1 + (endOpacity / 100 - 1) * progress }),
    });
  }
  return sparks.length ? particles.concat(sparks) : particles;
}
