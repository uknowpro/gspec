import { seededRandom } from './random.mjs';
import { mixColor } from './color.mjs';
import { curveAt } from './parameters.mjs';

const radians = Math.PI / 180;
const sparkLifetime = 0.095;

function bounceParticle(vx, vy, gravity, floor, bounce, friction, time, onContact, mode) {
  const impactSpeed = Math.sqrt(vy * vy + 2 * gravity * floor);
  const first = (impactSpeed - vy) / gravity;
  if (time < first) return { x: vx * time, y: vy * time + gravity * time * time / 2 };
  let x = vx * first;
  let remaining = time - first;
  let speed = impactSpeed;
  for (let index = 0; index < 16; index++) {
    onContact?.(remaining, x, speed + Math.abs(vx) * friction, vx, index);
    if (mode === 'stick') return { x, y: floor };
    if (mode === 'slide') return { x: x + vx * (1 - friction) * (1 - Math.exp(-6 * remaining)) / 6, y: floor };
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

function emitSparks(sparks, age, x, floor, force, vx, size, maximum, seed, duration = sparkLifetime, kind) {
  if (age >= duration || age < 0) return;
  const count = kind ? maximum : Math.min(maximum, Math.floor(maximum * force / 160));
  const random = seededRandom(seed);
  const progress = age / duration;
  for (let index = 0; index < count; index++) {
    const angle = (-90 + (random() - .5) * 125) * radians;
    const velocity = 28 + random() * Math.min(force, 160) * .65;
    sparks.push({ x: x + age * (Math.cos(angle) * velocity + vx * .22),
      y: floor + Math.sin(angle) * velocity * age * (1 - progress),
      length: size * .16 * (1 - progress), angle, index, alpha: 1 - progress, ...(kind && { kind }) });
  }
}

function births(count, duration, curve) {
  if (!duration) return Array(count).fill(0);
  if (!curve) return Array.from({ length: count }, (_, i) => duration * i / count);
  const weights = [0];
  for (let i = 0; i < 64; i++) weights.push(weights.at(-1) + curveAt(curve, (i + 0.5) / 64));
  const total = weights.at(-1);
  if (!total) return Array(count).fill(Infinity);
  return Array.from({ length: count }, (_, i) => {
    const target = total * i / count;
    const next = weights.findIndex((weight) => weight > target);
    return duration * (next - 1 + (target - weights[next - 1]) / (weights[next] - weights[next - 1])) / 64;
  });
}

export function preciseParticles(event) {
  return Boolean(event.impactSparks || event.contactEmit || event.expireEmit || event.emitterTime || event.emitterCurve || event.particleLife);
}

export function particleStates(event, t) {
  const { size, seed, amount = 17, cone = 360, direction = 0, lifetime = 280, gravity, speedMin, speedMax, lifeSpread = 0, spin = 0,
    floor, bounce = 0, friction = 0, impactSparks = 0, endScale, endColor, endOpacity,
    swirl = 0, swirlRate = 2.4, contactEmit = 0, expireEmit = 0 } = event;
  const random = seededRandom(seed);
  const particles = [];
  const sparks = [];
  const emit = births(amount, event.emitterTime ?? (event.emitterCurve ? lifetime / 2 : 0), event.emitterCurve);
  const surface = (event.surfaceAngle ?? 0) * radians;
  const sparkDuration = (event.sparkLife ?? 95) / 1000;
  function rotate(point) {
    if (!surface) return point;
    return { ...point, x: point.x * Math.cos(surface) - point.y * Math.sin(surface),
      y: point.x * Math.sin(surface) + point.y * Math.cos(surface) };
  }
  for (let index = 0; index < amount; index++) {
    const angle = (direction + (random() - (cone === 360 ? 0 : 0.5)) * cone) * radians;
    const variation = random();
    const sizeVariation = random();
    const lifespan = lifeSpread ? 1 - random() * lifeSpread / 100 : 1;
    const age = t * lifetime - emit[index];
    if (age < 0) continue;
    const particleLife = event.particleLife ?? lifetime - emit[index];
    const local = age / particleLife;
    const base = speedMin ?? speedMax;
    const speed = base != null ? base + ((speedMax ?? base) - base) * variation : null;
    function position(progress, onContact) {
      const seconds = progress * particleLife / 1000;
      const radius = speed == null ? size * (0.5 + variation * 1.95) * (1 - (1 - progress) ** 2) : speed * seconds;
      const initial = speed ?? size * (0.5 + variation * 1.95) * 2000 / particleLife;
      const point = floor != null && gravity > 0
        ? bounceParticle(Math.cos(angle - surface) * initial, Math.sin(angle - surface) * initial,
          gravity, floor, bounce / 100, friction / 100, seconds, onContact, event.surfaceMode)
        : { x: Math.cos(angle - surface) * radius, y: Math.sin(angle - surface) * radius
          + (gravity == null ? progress ** 2 * size * 1.3 : gravity * seconds ** 2 / 2) };
      if (event.vortexStrength) {
        const dx = point.x - ((event.vortexX ?? 0) + (event.vortexVX ?? 0) * seconds);
        const dy = point.y - ((event.vortexY ?? 0) + (event.vortexVY ?? 0) * seconds);
        const gap = Math.hypot(dx, dy);
        const force = event.vortexStrength * Math.max(0, 1 - gap / (event.vortexRadius ?? 90)) * seconds;
        point.x -= dy / Math.max(1, gap) * force;
        point.y += dx / Math.max(1, gap) * force;
      }
      if (swirl) {
        const phase = variation * Math.PI * 2;
        const motion = seconds * swirlRate * Math.PI * 2;
        point.x += swirl * (Math.sin(phase + motion) - Math.sin(phase)) * progress;
        point.y += swirl * 0.56 * (Math.cos(phase + motion) - Math.cos(phase)) * progress;
      }
      if (floor != null && (swirl || event.vortexStrength)) point.y = Math.min(point.y, floor);
      return rotate(point);
    }
    if (local >= lifespan) {
      if (expireEmit) {
        const { x, y } = position(lifespan);
        emitSparks(sparks, (age - lifespan * particleLife) / 1000, x, y, 115, 0, size, expireEmit,
          seed ^ Math.imul(index + 1, 0x9e3779b1), sparkDuration, 'expire');
      }
      continue;
    }
    const onContact = impactSparks || contactEmit ? (elapsed, x, force, vx, hit) => {
      const start = sparks.length;
      const salt = seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(hit + 1, 0x85ebca6b);
      if (impactSparks) emitSparks(sparks, elapsed, x, floor, force, vx, size, impactSparks, salt, sparkDuration);
      if (contactEmit) emitSparks(sparks, elapsed, x, floor, force, vx, size, contactEmit, salt ^ 0x4cea8456, sparkDuration, 'contact');
      if (surface) for (let i = start; i < sparks.length; i++) sparks[i] = rotate(sparks[i]);
    } : undefined;
    const point = position(local, onContact);
    const progress = local / lifespan;
    const length = size * (0.05 + sizeVariation * 0.18) * (1 - local);
    const scale = endScale === undefined ? 1 : 1 + (endScale / 100 - 1) * progress;
    particles.push({ ...point, length: length * scale, angle: angle + spin * radians * age / 1000, index,
      ...(endScale !== undefined && { scale }),
      ...(endColor && { color: mixColor(event.color, endColor, progress) }),
      ...(endOpacity !== undefined && { alpha: 1 + (endOpacity / 100 - 1) * progress }),
    });
  }
  return sparks.length ? particles.concat(sparks) : particles;
}
