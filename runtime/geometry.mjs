export function containsPoint(rectangle, point) {
  return point.x >= rectangle.x && point.x <= rectangle.x + rectangle.width
    && point.y >= rectangle.y && point.y <= rectangle.y + rectangle.height;
}

export function sweepRectangle(from, to, rectangle, radius = 0) {
  let enter = 0;
  let exit = 1;
  let normal;
  for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
    const delta = to[axis] - from[axis];
    const min = rectangle[axis] - radius;
    const max = rectangle[axis] + rectangle[size] + radius;
    if (!delta) {
      if (from[axis] < min || from[axis] > max) return undefined;
      continue;
    }
    const a = (min - from[axis]) / delta;
    const b = (max - from[axis]) / delta;
    if (Math.min(a, b) >= enter) {
      enter = Math.min(a, b);
      normal = { x: 0, y: 0, [axis]: -Math.sign(delta) };
    }
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return undefined;
  }
  if (enter === 0 && exit === 0) return undefined;
  return { ratio: enter, normal };
}

export function firstSweep(from, to, rectangles, radius) {
  let first;
  for (const rectangle of rectangles) {
    const hit = sweepRectangle(from, to, rectangle, radius);
    if (hit && (!first || hit.ratio < first.ratio)) first = { ...hit, rectangle };
  }
  return first;
}
