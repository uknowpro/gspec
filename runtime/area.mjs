function cross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a, b, point) {
  return Math.min(a.x, b.x) <= point.x && point.x <= Math.max(a.x, b.x)
    && Math.min(a.y, b.y) <= point.y && point.y <= Math.max(a.y, b.y);
}

function intersects(a, b, c, d) {
  const abc = cross(a, b, c);
  const abd = cross(a, b, d);
  const cda = cross(c, d, a);
  const cdb = cross(c, d, b);
  if (!abc && onSegment(a, b, c) || !abd && onSegment(a, b, d)
    || !cda && onSegment(c, d, a) || !cdb && onSegment(c, d, b)) return true;
  return Math.sign(abc) * Math.sign(abd) < 0 && Math.sign(cda) * Math.sign(cdb) < 0;
}

export function triangulateOutline(value) {
  const points = String(value).split(',').map((item) => {
    const match = /^(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?)$/.exec(item);
    return match && { x: Number(match[1]), y: Number(match[2]) };
  });
  if (points.length < 3 || points.length > 48 || points.some((point) => !point || Math.abs(point.x) > 4096 || Math.abs(point.y) > 4096)) {
    throw new TypeError('Expected 3–48 pixel coordinate pairs.');
  }
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    if (!cross(a, b, points[(i + 2) % count])) throw new RangeError('Remove repeated or collinear outline vertices.');
    for (let j = i + 2; j < count; j++) {
      if (i === 0 && j === count - 1) continue;
      if (intersects(a, b, points[j], points[(j + 1) % count])) throw new RangeError('Outline edges intersect.');
    }
  }
  const orientation = Math.sign(points.reduce((area, point, i) => {
    const next = points[(i + 1) % count];
    return area + point.x * next.y - point.y * next.x;
  }, 0));
  if (!orientation) throw new RangeError('Outline area must be positive.');
  const polygon = orientation > 0 ? points : points.reverse();
  const triangles = [];
  while (polygon.length > 3) {
    const ear = polygon.findIndex((b, index) => {
      const a = polygon[(index + polygon.length - 1) % polygon.length];
      const c = polygon[(index + 1) % polygon.length];
      return cross(a, b, c) > 0 && !polygon.some((point) => point !== a && point !== b && point !== c
        && cross(a, b, point) >= 0 && cross(b, c, point) >= 0 && cross(c, a, point) >= 0);
    });
    if (ear < 0) throw new RangeError('Outline cannot be triangulated.');
    triangles.push([polygon[(ear + polygon.length - 1) % polygon.length], polygon[ear], polygon[(ear + 1) % polygon.length]]);
    polygon.splice(ear, 1);
  }
  triangles.push(polygon);
  let area = 0;
  return triangles.map(([a, b, c]) => ({ a, b, c, area: area += cross(a, b, c) }));
}

export function sampleOutline(triangles, count, center, angle, random) {
  const total = triangles.at(-1).area;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return Array.from({ length: count }, () => {
    const area = random() * total;
    const { a, b, c } = triangles.find((triangle) => area < triangle.area) ?? triangles.at(-1);
    const radial = Math.sqrt(random());
    const along = random();
    const x = (1 - radial) * a.x + radial * ((1 - along) * b.x + along * c.x);
    const y = (1 - radial) * a.y + radial * ((1 - along) * b.y + along * c.y);
    return { x: center.x + x * cosine - y * sine, y: center.y + x * sine + y * cosine };
  });
}
