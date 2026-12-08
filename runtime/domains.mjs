import { areaContains } from './area-shapes.mjs';
import { hostAnchorAt } from './anchor-track.mjs';

const interpolate = (a, b, fraction) => a + (b - a) * fraction;

function center(shape) {
  if (shape.type === 'polygon') {
    const count = shape.points.length;
    return shape.points.reduce((sum, { x, y }) => ({ x: sum.x + x / count, y: sum.y + y / count }), { x: 0, y: 0 });
  }
  return { x: shape.x + (shape.width ?? 0) / 2, y: shape.y + (shape.height ?? 0) / 2 };
}

function collapse(shape) {
  const point = center(shape);
  if (shape.type === 'polygon') return { ...shape, points: shape.points.map(() => point) };
  if (shape.type === 'circle' || shape.type === 'sector') return { ...shape, radius: 0, innerRadius: 0 };
  return { ...shape, ...point, width: 0, height: 0 };
}

function morph(from, to, fraction) {
  if (from.type === 'polygon') return { ...from, points: from.points.map((point, index) => ({
    x: interpolate(point.x, to.points[index].x, fraction), y: interpolate(point.y, to.points[index].y, fraction),
  })) };
  const result = { ...from, x: interpolate(from.x, to.x, fraction), y: interpolate(from.y, to.y, fraction) };
  for (const field of ['width', 'height', 'radius', 'innerRadius', 'angle', 'direction']) {
    if (from[field] != null) result[field] = interpolate(from[field], to[field], fraction);
  }
  return result;
}

function atFrame(frames, time) {
  if (time <= frames[0].at) return frames[0].shapes;
  const next = frames.findIndex(({ at }) => at > time);
  if (next < 0) return frames.at(-1).shapes;
  const before = frames[next - 1], after = frames[next];
  const fraction = (time - before.at) / (after.at - before.at);
  const low = new Map(before.shapes.map((shape) => [shape.id, shape]));
  const high = new Map(after.shapes.map((shape) => [shape.id, shape]));
  return [...new Set([...low.keys(), ...high.keys()])].map((id) => morph(
    low.get(id) ?? collapse(high.get(id)), high.get(id) ?? collapse(low.get(id)), fraction,
  ));
}

function scaleShape(shape, offset, width, height) {
  if (shape.type === 'polygon') return { ...shape, points: shape.points.map(({ x, y }) => ({ x: offset.x + x * width, y: offset.y + y * height })) };
  const shapeAt = { ...shape, x: offset.x + shape.x * width, y: offset.y + shape.y * height };
  if (shape.radius != null) {
    const scale = Math.min(width, height);
    return { ...shapeAt, radius: shape.radius * scale, innerRadius: (shape.innerRadius ?? 0) * scale };
  }
  return { ...shapeAt, width: shape.width * width, height: shape.height * height };
}

export function domainStarts(domains, routes) {
  const starts = Object.create(null);
  for (const [name, domain] of Object.entries(domains)) if (!domain.linked) starts[name] = 0;
  for (const { entry, at, step } of routes ?? []) {
    const visited = new Set();
    const queue = [{ name: entry, time: at }];
    for (let index = 0; index < queue.length; index++) {
      const { name, time } = queue[index];
      if (!Object.hasOwn(domains, name) || visited.has(name)) continue;
      visited.add(name);
      starts[name] = Math.min(starts[name] ?? Infinity, time);
      for (const target of domains[name].links ?? []) queue.push({ name: target, time: time + step });
    }
  }
  return starts;
}

export function domainShapesAt(domain, time, scene, viewport) {
  if (!domain || (domain.start == null && domain.linked) || time < (domain.start ?? 0)) return [];
  const screen = domain.space === 'screen';
  const origin = screen ? viewport ?? { x: 0, y: 0, width: scene.width, height: scene.height }
    : domain.space === 'actor' ? hostAnchorAt(scene, domain.anchor, time) : { x: 0, y: 0 };
  if (!origin) return [];
  return atFrame(domain.frames, time - (domain.start ?? 0))
    .filter((shape) => shape.width !== 0 && shape.height !== 0 && shape.radius !== 0)
    .map((shape) => scaleShape(shape, origin, screen ? origin.width : 1, screen ? origin.height : 1));
}

export function domainBounds(shapes) {
  if (!shapes.length) return undefined;
  const points = shapes.flatMap((shape) => shape.type === 'polygon' ? shape.points
    : shape.radius != null ? [{ x: shape.x - shape.radius, y: shape.y - shape.radius }, { x: shape.x + shape.radius, y: shape.y + shape.radius }]
      : [{ x: shape.x, y: shape.y }, { x: shape.x + shape.width, y: shape.y + shape.height }]);
  const x = Math.min(...points.map((point) => point.x)), y = Math.min(...points.map((point) => point.y));
  const width = Math.max(...points.map((point) => point.x)) - x;
  const height = Math.max(...points.map((point) => point.y)) - y;
  return { x, y, width, height };
}

export function domainCenter(bounds) {
  return bounds && { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

function outlines(shape) {
  if (shape.type === 'polygon') return [shape.points];
  if (shape.radius == null) {
    const { x, y, width, height } = shape;
    return [[{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]];
  }
  const sector = shape.type === 'sector';
  const span = sector ? shape.angle * Math.PI / 180 : Math.PI * 2;
  const start = sector ? shape.direction * Math.PI / 180 - span / 2 : 0;
  const count = Math.max(4, Math.ceil(span / (Math.PI * 2) * 48));
  const arc = (radius) => Array.from({ length: count + Number(sector) }, (_, index) => {
    const angle = start + index / count * span;
    return { x: shape.x + radius * Math.cos(angle), y: shape.y + radius * Math.sin(angle) };
  });
  const outer = arc(shape.radius), inner = shape.innerRadius ? arc(shape.innerRadius).reverse() : [];
  if (sector) return [outer.concat(inner.length ? inner : [{ x: shape.x, y: shape.y }])];
  return inner.length ? [outer, inner] : [outer];
}

export function boundarySegments(shape, progress, { reverse, fracture = 0, direction = 0 } = {}) {
  const middle = center(shape);
  return outlines(shape).flatMap((vertices) => {
    const index = Math.round(((direction % 360 + 360) % 360) / 360 * vertices.length) % vertices.length;
    const start = [...vertices.slice(index), ...vertices.slice(0, index)];
    const points = reverse ? [start[0], ...start.slice(1).reverse()] : start;
    const edges = points.map((from, index) => {
      const to = points[(index + 1) % points.length];
      return { from, to, length: Math.hypot(to.x - from.x, to.y - from.y) };
    });
    let remaining = edges.reduce((total, edge) => total + edge.length, 0) * (fracture ? 1 : progress);
    const segments = [];
    for (const [index, { from, to, length }] of edges.entries()) {
      if (!(remaining > 0)) break;
      if (fracture && (index * 7 % Math.max(1, edges.length)) / edges.length < progress * fracture * 0.9) continue;
      const fraction = Math.min(1, remaining / Math.max(0.0001, length));
      const x = (from.x + to.x) / 2 - middle.x, y = (from.y + to.y) / 2 - middle.y;
      const magnitude = Math.max(1, Math.hypot(x, y));
      const offset = fracture * progress * 52;
      const dx = x / magnitude * offset, dy = y / magnitude * offset;
      segments.push([{ x: from.x + dx, y: from.y + dy }, {
        x: interpolate(from.x, to.x, fraction) + dx, y: interpolate(from.y, to.y, fraction) + dy,
      }]);
      remaining -= length;
    }
    return segments;
  });
}

export function planDomains(scene, duration) {
  if (!scene.domains) return undefined;
  const starts = domainStarts(scene.domains, scene.domainRoutes);
  const domains = Object.assign(Object.create(null), Object.fromEntries(Object.entries(scene.domains).map(([name, domain]) =>
    [name, { ...domain, start: starts[name] }])));
  const paths = [];
  for (const travel of scene.domainPaths ?? []) {
    const domain = Object.hasOwn(domains, travel.domain) && domains[travel.domain];
    if (!domain) continue;
    const contains = (point) => domainShapesAt(domain, point.at, scene).some((shape) => areaContains(shape, point));
    const locate = (a, b, fraction) => ({
      x: interpolate(a.x, b.x, fraction), y: interpolate(a.y, b.y, fraction), at: interpolate(a.at, b.at, fraction),
    });
    let inside = contains(travel.points[0]);
    for (let index = 1; index < travel.points.length; index++) {
      const a = travel.points[index - 1], b = travel.points[index];
      for (let slice = 1; slice <= 32; slice++) {
        const point = locate(a, b, slice / 32);
        const next = contains(point);
        if (next === inside) continue;
        let low = (slice - 1) / 32, high = slice / 32;
        for (let iteration = 0; iteration < 12; iteration++) {
          const mid = (high + low) / 2;
          if (contains(locate(a, b, mid)) === inside) low = mid;
          else high = mid;
        }
        inside = next;
        const crossing = locate(a, b, (low + high) / 2);
        if (crossing.at < duration) paths.push({ ...crossing, kind: next ? 'enter' : 'exit', domain: travel.domain,
          subject: travel.subject ?? 'projectile', name: travel.name });
      }
    }
  }
  return { domains, crossings: paths.sort((a, b) => a.at - b.at) };
}
