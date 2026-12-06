import { containsPoint } from './geometry.mjs';

function polygonContains(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const from = points[j], to = points[i];
    if ((from.y > y) !== (to.y > y) && x < (to.x - from.x) * (y - from.y) / (to.y - from.y) + from.x) inside = !inside;
  }
  return inside;
}

export function areaContains(shape, point) {
  if (shape.type === 'polygon') return polygonContains(shape.points, point.x, point.y);
  if (shape.type === 'circle' || shape.type === 'sector') {
    const dx = point.x - shape.x, dy = point.y - shape.y;
    const radius = Math.hypot(dx, dy);
    if (radius < (shape.innerRadius ?? 0) || radius > shape.radius) return false;
    if (shape.type === 'circle' || !radius) return true;
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const delta = ((angle - shape.direction) % 360 + 540) % 360 - 180;
    return Math.abs(delta) <= shape.angle / 2;
  }
  return containsPoint(shape, point);
}

export function normalizeAreaShape(shape, name, point, rectangle) {
  const { type = 'rect' } = shape ?? {};
  if (type === 'rect') return rectangle(shape, name);
  if (type === 'polygon') {
    if (!Array.isArray(shape.points) || shape.points.length < 3 || shape.points.length > 48) throw new TypeError('Invalid area polygon: ' + name + '.');
    const points = shape.points.map((vertex) => point(vertex, name));
    const area = points.reduce((sum, { x, y }, index) => {
      const next = points[(index + 1) % points.length];
      return sum + x * next.y - y * next.x;
    }, 0);
    if (Math.abs(area) < 0.001) throw new TypeError('Empty area polygon: ' + name + '.');
    return { type, points: area > 0 ? points : points.reverse() };
  }
  const center = point(shape, name);
  const { radius, innerRadius = 0, angle = 360, direction = 0 } = shape;
  if (!['circle', 'sector'].includes(type) || !Number.isFinite(radius) || radius <= 0 || radius > 8192 ||
      !Number.isFinite(innerRadius) || innerRadius < 0 || innerRadius >= radius ||
      !Number.isFinite(angle) || angle <= 0 || angle > 360 || !Number.isFinite(direction) || Math.abs(direction) > 360) {
    throw new TypeError('Invalid radial area: ' + name + '.');
  }
  return { type, ...center, radius, innerRadius, ...(type === 'sector' && { angle, direction }) };
}
