import { seededRandom } from './random.mjs';
import { mixColor } from './color.mjs';
import { curveAt } from './parameters.mjs';
import { traceWorldParticle } from './particle-world.mjs';

const radians = Math.PI / 180;
const sparkLifetime = 0.095;
const spinTables = new WeakMap();
const emissionSchedules = new WeakMap();

function distanceAt(initial, force, time, drag) {
  if (!drag) return initial * time + force * time ** 2 / 2;
  const travel = -Math.expm1(-time * drag) / drag;
  return initial * travel + force / drag * (time - travel);
}

function velocityAt(initial, force, time, drag) {
  if (!drag) return initial + force * time;
  const decay = Math.exp(-time * drag);
  return initial * decay + force * (1 - decay) / drag;
}

function contactTime(initial, gravity, floor, time, drag) {
  if (!drag) return (Math.sqrt(initial * initial + 2 * gravity * floor) - initial) / gravity;
  if (distanceAt(initial, gravity, time, drag) < floor) return Infinity;
  let low = 0, high = time;
  for (let iteration = 0; iteration < 20; iteration++) {
    const middle = (low + high) / 2;
    if (distanceAt(initial, gravity, middle, drag) < floor) low = middle;
    else high = middle;
  }
  return high;
}

function bounceParticle(vx, vy, gravity, floor, bounce, friction, time, onContact, mode, wind, drag) {
  let x = 0, y = 0, remaining = time;
  for (let index = 0; index < 16; index++) {
    const contact = contactTime(vy, gravity, floor - y, remaining, drag);
    if (remaining < contact) return { x: x + distanceAt(vx, wind, remaining, drag), y: y + distanceAt(vy, gravity, remaining, drag) };
    x += distanceAt(vx, wind, contact, drag);
    vx = velocityAt(vx, wind, contact, drag);
    const speed = velocityAt(vy, gravity, contact, drag);
    remaining -= contact;
    onContact?.(remaining, x, speed + Math.abs(vx) * friction, vx, index);
    if (mode === 'vanish') return null;
    if (mode === 'stick') return { x, y: floor };
    if (mode === 'slide') return { x: x + distanceAt(vx * (1 - friction), wind, remaining, drag + 6), y: floor };
    vx *= 1 - friction;
    vy = -speed * bounce;
    if (vy > -1) break;
    y = floor;
  }
  return { x, y: floor };
}

function emitSparks(sparks, age, x, floor, force, vx, size, maximum, seed, duration = sparkLifetime, kind, normal, color) {
  if (age >= duration || age < 0) return;
  const count = kind ? maximum : Math.min(maximum, Math.floor(maximum * force / 160));
  const random = seededRandom(seed);
  const progress = age / duration;
  for (let index = 0; index < count; index++) {
    const arc = (random() - .5) * 125;
    const angle = normal ? Math.atan2(normal.y, normal.x) + arc * radians : (-90 + arc) * radians;
    const velocity = 28 + random() * Math.min(force, 160) * .65;
    sparks.push({ x: x + age * (Math.cos(angle) * velocity + vx * .22),
      y: floor + Math.sin(angle) * velocity * age * (1 - progress),
      length: size * .16 * (1 - progress), angle, index, alpha: 1 - progress, ...(kind && { kind }), ...(color && { color }) });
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
  return Boolean(event.impactSparks || event.contactEmit || event.expireEmit || event.emitterTime || event.emitterCurve ||
    event.particleLife || event.observedParticles || event.surfaceMode === 'vanish' || event.contactScale !== undefined ||
    event.vortexDensity != null || event.particleWorld);
}

function spinProgress(curve, progress) {
  let table = spinTables.get(curve);
  const steps = 32;
  if (!table) {
    table = [0];
    for (let i = 1; i <= steps; i++) {
      const left = (i - 1) / steps, right = i / steps;
      table.push(table.at(-1) + (curveAt(curve, left) + 4 * curveAt(curve, (left + right) / 2) + curveAt(curve, right)) / (6 * steps));
    }
    spinTables.set(curve, table);
  }
  const index = Math.min(steps - 1, Math.floor(progress * steps));
  return table[index] + (table[index + 1] - table[index]) * (progress * steps - index);
}

const contactColors = { stone: '#D7BB9C', metal: '#FCE49D', water: '#A6D6FF', wood: '#DDB482' };

function particleCount(event) {
  const { amount = 17, vortexDensity, vortexRadius = 90, vortexHeight = vortexRadius } = event;
  return vortexDensity == null ? amount : Math.min(500, Math.round(amount * vortexRadius / 90 * vortexHeight / 90 * vortexDensity / 100));
}

export function particleStates(event, t, collect, traceAll = false, traceIndex, scheduleOwner = event) {
  const { size, seed, cone = 360, direction = 0, lifetime = 280, gravity, speedMin, speedMax, lifeSpread = 0, spin = 0,
    floor, bounce = 0, friction = 0, impactSparks = 0, endScale, endColor, endOpacity,
    swirl = 0, swirlRate = 2.4, contactEmit = 0, contactScale = 100, expireEmit = 0, speedBias = 0, windX = 0, windY = 0,
    particleScaleCurve, particleOpacityCurve, particleSpinCurve, particleColorCurve, dropletGravity = 0, dropletSplit = 0 } = event;
  const random = seededRandom(seed);
  const particles = [];
  const sparks = [];
  const vortexRadius = event.vortexRadius ?? 90;
  const vortexHeight = event.vortexHeight;
  const amount = particleCount(event);
  const emissionTime = event.emitterTime ?? (event.emitterCurve ? lifetime / 2 : 0);
  let schedule = emissionSchedules.get(scheduleOwner);
  if (!schedule || schedule.amount !== amount || schedule.time !== emissionTime || schedule.curve !== event.emitterCurve) {
    schedule = { amount, time: emissionTime, curve: event.emitterCurve, starts: births(amount, emissionTime, event.emitterCurve) };
    emissionSchedules.set(scheduleOwner, schedule);
  }
  const emit = schedule.starts;
  const milliseconds = t * lifetime;
  if (!amount || milliseconds < emit[0]) return [];
  const surface = (event.surfaceAngle ?? 0) * radians;
  const drag = -Math.log1p(-(event.drag ?? 0) / 100);
  const alongWind = windX * Math.cos(surface) + windY * Math.sin(surface);
  const normalWind = windY * Math.cos(surface) - windX * Math.sin(surface);
  const gravityBase = (gravity ?? 0) + normalWind;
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
    const gravityScale = 1 + dropletGravity / 100 * (sizeVariation - 0.5);
    const acceleration = gravityBase * gravityScale;
    const lifespan = lifeSpread ? 1 - random() * lifeSpread / 100 : 1;
    const age = milliseconds - emit[index];
    if (age < 0) break;
    const particleLife = event.particleLife ?? lifetime - emit[index];
    const local = age / particleLife;
    const base = speedMin ?? speedMax;
    const speed = base != null ? base + ((speedMax ?? base) - base) * variation ** (2 ** (-speedBias / 50)) : null;
    if (traceIndex != null && index !== traceIndex) continue;
    const initial = speed ?? size * (0.5 + variation * 1.95) * 2000 / particleLife;
    const elapsed = Math.min(lifespan, local) * particleLife;
    const trace = (time, contact, sample) => traceWorldParticle(event, emit[index], time, particleLife, {
      vx: Math.cos(angle) * initial, vy: Math.sin(angle) * initial, angle, gravity: (gravity ?? 0) * gravityScale,
      radius: event.particleRadius ?? Math.min(4, size * 0.1 * (0.6 + sizeVariation)),
    }, { contact, sample });
    function position(progress, onContact) {
      const seconds = progress * particleLife / 1000;
      const radius = speed == null ? size * (0.5 + variation * 1.95) * (1 - (1 - progress) ** 2) : speed * seconds;
      const point = floor != null && acceleration > 0
        ? bounceParticle(Math.cos(angle - surface) * initial, Math.sin(angle - surface) * initial,
          acceleration, floor, bounce / 100, friction / 100, seconds, onContact, event.surfaceMode, alongWind, drag)
        : drag || alongWind || normalWind
          ? { x: distanceAt(Math.cos(angle - surface) * initial, alongWind, seconds, drag),
            y: distanceAt(Math.sin(angle - surface) * initial, acceleration, seconds, drag) }
          : { x: Math.cos(angle - surface) * radius, y: Math.sin(angle - surface) * radius
            + (gravity == null ? progress ** 2 * size * 1.3 * gravityScale : acceleration * seconds ** 2 / 2) };
      if (!point) return point;
      if (event.vortexStrength) {
        const dx = point.x - ((event.vortexX ?? 0) + (event.vortexVX ?? 0) * seconds);
        const dy = point.y - ((event.vortexY ?? 0) + (event.vortexVY ?? 0) * seconds);
        const gap = Math.hypot(dx, dy);
        const scaledY = vortexHeight == null ? dy : dy * vortexRadius / vortexHeight;
        const heightGain = event.vortexProfile ? curveAt(event.vortexProfile, Math.min(1, Math.max(0, 0.5 - dy / (2 * (vortexHeight ?? vortexRadius))))) : 1;
        const force = event.vortexStrength * heightGain * Math.max(0, 1 - Math.hypot(dx, scaledY) / vortexRadius) * seconds;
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
    if (collect) {
      if (traceIndex != null) collect({ kind: 'birth', x: 0, y: 0, at: emit[index], particle: index });
      if (event.particleWorld) {
        let lastContact;
        const end = trace(lifespan * particleLife, (signal) => {
          lastContact = signal;
          if (traceAll || signal.hit === 1) collect({ ...signal, kind: 'collision', at: emit[index] + signal.at, particle: index });
        }, traceIndex == null ? undefined : (at, point, velocity, force) => {
          collect({ ...point, velocity, force, kind: 'force', at: emit[index] + at, particle: index });
        });
        if (end) collect({ ...end, kind: 'expired', at: emit[index] + lifespan * particleLife, particle: index });
        else if (traceIndex != null && lastContact) collect({ ...lastContact, kind: 'expired', cause: 'contact',
          at: emit[index] + lastContact.at, particle: index });
        continue;
      }
      let contact;
      const end = position(lifespan, (remaining, x, force, vx, hit) => {
        if (contact && !traceAll) return;
        contact = true;
        collect({ ...rotate({ x, y: floor }), kind: 'collision', at: emit[index] + lifespan * particleLife - remaining * 1000, force,
          ...(traceAll && { particle: index, hit: hit + 1 }) });
      });
      if (end) collect({ ...end, kind: 'expired', at: emit[index] + lifespan * particleLife, ...(traceAll && { particle: index }) });
      continue;
    }
    if (local >= lifespan) {
      if (expireEmit && (!dropletSplit || seededRandom(seed ^ Math.imul(index + 1, 0x7f4a7c15))() <
        1 - dropletSplit / 100 * (1 - sizeVariation))) {
        const end = event.particleWorld ? trace(elapsed) : position(lifespan);
        if (end) emitSparks(sparks, (age - lifespan * particleLife) / 1000, end.x, end.y, 115, 0, size, expireEmit,
          seed ^ Math.imul(index + 1, 0x9e3779b1), sparkDuration, 'expire');
      }
      continue;
    }
    let contacts = 0;
    const onContact = impactSparks || contactEmit || contactScale !== 100 ? (elapsed, x, force, vx, hit) => {
      contacts++;
      const start = sparks.length;
      const salt = seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(hit + 1, 0x85ebca6b);
      if (impactSparks) emitSparks(sparks, elapsed, x, floor, force, vx, size, impactSparks, salt, sparkDuration);
      if (contactEmit) emitSparks(sparks, elapsed, x, floor, force, vx, size, contactEmit, salt ^ 0x4cea8456, sparkDuration, 'contact');
      if (surface) for (let i = start; i < sparks.length; i++) sparks[i] = rotate(sparks[i]);
    } : undefined;
    const worldContact = contactEmit || impactSparks || contactScale !== 100 ? (signal) => {
      contacts++;
      const salt = seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(signal.hit, 0x85ebca6b);
      emitSparks(sparks, (elapsed - signal.at) / 1000, signal.x, signal.y, signal.force, signal.velocity.x,
        size, (contactEmit || impactSparks), salt, sparkDuration, contactEmit ? 'contact' : undefined, signal.normal, contactColors[signal.material]);
    } : undefined;
    const point = event.particleWorld ? trace(elapsed, worldContact) : position(local, onContact);
    if (!point) continue;
    const progress = local / lifespan;
    const length = size * (0.05 + sizeVariation * 0.18) * (1 - local);
    const scale = (endScale === undefined ? 1 : 1 + (endScale / 100 - 1) * progress) *
      (particleScaleCurve ? curveAt(particleScaleCurve, progress) : 1) * (contactScale / 100) ** contacts;
    const opacity = (endOpacity === undefined ? 1 : 1 + (endOpacity / 100 - 1) * progress) *
      (particleOpacityCurve ? curveAt(particleOpacityCurve, progress) : 1);
    const rotation = particleSpinCurve ? lifespan * particleLife * spinProgress(particleSpinCurve, progress) : age;
    particles.push({ ...point, length: length * scale, angle: angle + spin * radians * rotation / 1000, index,
      ...((endScale !== undefined || particleScaleCurve || contactScale !== 100) && { scale }),
      ...(endColor && { color: mixColor(event.color, endColor, particleColorCurve ? Math.min(1, curveAt(particleColorCurve, progress)) : progress) }),
      ...((endOpacity !== undefined || particleOpacityCurve) && { alpha: Math.min(1, opacity) }),
    });
  }
  return sparks.length ? particles.concat(sparks) : particles;
}

export function particleSignals(event, allContacts = false) {
  const signals = [];
  particleStates(event, 1, (signal) => signals.push(signal), allContacts);
  return signals;
}

export function particleReport(event, age) {
  const { lifetime = 280, emitterCurve, emitterTime } = event;
  const amount = particleCount(event);
  const emitted = births(amount, emitterTime ?? (emitterCurve ? lifetime / 2 : 0), emitterCurve).filter((at) => at <= age).length;
  const live = age < 0 || age >= lifetime ? [] : particleStates(event, age / lifetime);
  const contacts = particleSignals(event, true).filter(({ kind }) => kind === 'collision').sort((a, b) => a.at - b.at);
  return { emitted, amount, live: live.length, contacts };
}

export function particleTrace(event, index) {
  const trace = [];
  particleStates(event, 1, (item) => trace.push(item), true, index);
  return trace.sort((a, b) => a.at - b.at);
}
