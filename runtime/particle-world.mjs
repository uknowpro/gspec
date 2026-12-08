import { sweepRectangle } from './geometry.mjs';

const radians = Math.PI / 180;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const rotate = (x, y, angle) => ({ x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) });
const mix = (from, to, fraction) => from + (to - from) * fraction;

export function particleSurfacePose(surface, time) {
  const keys = surface.track;
  if (!keys?.length) return { x: surface.x, y: surface.y, angle: (surface.angle ?? 0) * radians };
  let index = keys.findIndex(({ at }) => at >= time);
  if (index < 0) index = keys.length - 1;
  const to = keys[index], from = keys[Math.max(0, index - 1)];
  const fraction = from === to ? 0 : clamp((time - from.at) / (to.at - from.at));
  return { x: mix(from.x, to.x, fraction), y: mix(from.y, to.y, fraction),
    angle: mix(from.angle ?? surface.angle ?? 0, to.angle ?? surface.angle ?? 0, fraction) * radians };
}

const local = (point, pose) => rotate(point.x - pose.x, point.y - pose.y, -pose.angle);
function world(point, pose) {
  const offset = rotate(point.x, point.y, pose.angle);
  return { x: pose.x + offset.x, y: pose.y + offset.y };
}

export function particleForceAt(forces, point) {
  let x = 0, y = 0;
  for (const force of forces ?? []) {
    const dx = point.x - force.x, dy = point.y - force.y;
    if (force.kind === 'wind') {
      const edge = Math.min(dx, dy, force.width - dx, force.height - dy);
      if (edge <= 0) continue;
      const p = force.fade > 0 ? clamp(edge / force.fade) : 1;
      const fade = p * p * (3 - 2 * p);
      x += force.force.x * fade;
      y += force.force.y * fade;
    } else {
      const gap = Math.hypot(dx, dy);
      if (gap >= force.radius) continue;
      const weight = force.strength * (1 - gap / force.radius) ** 2 / Math.max(4, gap);
      x += dx * weight;
      y += dy * weight;
    }
  }
  return { x, y };
}

function surfaceHit(surfaces, from, to, start, end, radius) {
  let best;
  for (const surface of surfaces) {
    const before = particleSurfacePose(surface, start);
    const after = surface.track?.length ? particleSurfacePose(surface, end) : before;
    const hit = sweepRectangle(local(from, before), local(to, after),
      { x: -surface.length / 2, y: -surface.depth / 2, width: surface.length, height: surface.depth }, radius);
    if (hit?.normal && (!best || hit.ratio < best.ratio)) best = { ...hit, surface, before, after };
  }
  return best;
}

export function traceWorldParticle(event, birth, elapsed, lifetime, initial, { contact, sample } = {}) {
  const surfaces = event.particleEnvironment?.surfaces ?? [];
  const forces = event.particleEnvironment?.forces;
  const step = Math.max(8, lifetime / 384);
  const coordinates = (point) => ({ x: point.x - event.x, y: point.y - event.y });
  const boundary = event.particleEnvironment?.loop;
  const phase = (relative) => {
    const time = event.time + birth + relative;
    if (!boundary) return time;
    const wrapped = time % boundary;
    return boundary - wrapped < 0.000001 ? 0 : wrapped;
  };
  const drag = -Math.log1p(-(event.drag ?? 0) / 100);
  let point = { x: event.x, y: event.y };
  let vx = initial.vx, vy = initial.vy, t = 0, contacts = 0, resting;
  while (t < elapsed) {
    const startClock = phase(t);
    const end = Math.min(t + step, elapsed, boundary ? t + boundary - startClock : Infinity);
    if (resting) {
      const next = world(resting.point, particleSurfacePose(resting.surface, phase(end)));
      const factor = 1000 / (end - t);
      const velocity = { x: (next.x - point.x) * factor, y: (next.y - point.y) * factor };
      point = next;
      t = end;
      sample?.(t, coordinates(point), velocity, { x: 0, y: 0 });
      continue;
    }
    const effect = particleForceAt(forces, point);
    const ax = (event.windX ?? 0) + effect.x - vx * drag;
    const ay = initial.gravity + (event.windY ?? 0) + effect.y - vy * drag;
    const nextClock = phase(end);
    const endClock = boundary && nextClock < startClock ? boundary : nextClock;
    const dt = (end - t) / 1000;
    const to = { x: point.x + (vx + ax * dt / 2) * dt, y: point.y + (vy + ay * dt / 2) * dt };
    const angle = initial.angle + (event.spin ?? 0) * radians * end / 1000;
    const radius = initial.radius * (event.shape === 'square' ? Math.abs(Math.cos(angle)) + Math.abs(Math.sin(angle)) : 1);
    const hit = surfaceHit(surfaces, point, to, startClock, endClock, radius);
    if (!hit) {
      point = to;
      vx += ax * dt; vy += ay * dt;
      t = end;
    } else {
      const at = mix(t, end, hit.ratio);
      const clock = phase(at);
      const pose = particleSurfacePose(hit.surface, clock);
      const relative = local({ x: mix(point.x, to.x, hit.ratio), y: mix(point.y, to.y, hit.ratio) }, pose);
      const surfaceVelocity = { x: 0, y: 0 };
      if (hit.surface.track?.length && startClock < endClock) {
        const previous = world(relative, hit.before), next = world(relative, hit.after);
        surfaceVelocity.x = (next.x - previous.x) / dt;
        surfaceVelocity.y = (next.y - previous.y) / dt;
      }
      const normal = rotate(hit.normal.x, hit.normal.y, pose.angle);
      const rx = vx + ax * dt * hit.ratio - surfaceVelocity.x;
      const ry = vy + ay * dt * hit.ratio - surfaceVelocity.y;
      const incoming = Math.min(0, rx * normal.x + ry * normal.y);
      const friction = hit.surface.friction ?? (event.friction ?? 0) / 100;
      const mode = event.surfaceResponses?.[hit.surface.material] ?? hit.surface.response ?? event.surfaceMode ?? 'bounce';
      const restitution = mode === 'slide' ? 0 : hit.surface.bounce ?? (event.bounce ?? 0) / 100;
      const contactPoint = world(relative, pose);
      if (incoming < -0.2 || !contacts) contact?.({ ...coordinates(contactPoint), at, normal, force: -incoming,
        surface: hit.surface.name, material: hit.surface.material, velocity: surfaceVelocity, hit: ++contacts });
      if (mode === 'vanish') return null;
      relative.x += hit.normal.x * 0.05; relative.y += hit.normal.y * 0.05;
      point = world(relative, pose);
      if (mode === 'stick') resting = { point: relative, surface: hit.surface };
      vx = surfaceVelocity.x + (rx - incoming * normal.x) * (1 - friction) - incoming * restitution * normal.x;
      vy = surfaceVelocity.y + (ry - incoming * normal.y) * (1 - friction) - incoming * restitution * normal.y;
      t = Math.min(elapsed, Math.max(at, t + 0.5));
    }
    sample?.(t, coordinates(point), { x: vx, y: vy }, { x: ax, y: ay });
  }
  return coordinates(point);
}
