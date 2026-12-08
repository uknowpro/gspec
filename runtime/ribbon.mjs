import { curveAt } from './parameters.mjs';

const normal = (x, y) => {
  const length = Math.hypot(x, y);
  return length ? [-y / length, x / length] : [0, 0];
};

const between = ([ax, ay], [bx, by], t) => [ax + (bx - ax) * t, ay + (by - ay) * t];

export function ribbonMesh(points, tail, head, { join = 'smooth', repeat = 0, headCap = 'cut', tailCap = 'cut', widthCurve, roll = 0, offset } = {}) {
  if (points.length < 2) return [];
  let length = 0;
  const distances = [0];
  const normals = points.slice(1).map(({ x, y }, i) => {
    const dx = x - points[i].x;
    const dy = y - points[i].y;
    const edge = points[i].edge;
    const nextEdge = points[i + 1].edge;
    length += Math.max(Math.hypot(dx, dy), edge && nextEdge ? Math.hypot(nextEdge.x - edge.x, nextEdge.y - edge.y) : 0);
    distances.push(length);
    return normal(dx, dy);
  });
  const period = repeat && (offset == null ? Math.max(repeat, length / 128) : repeat);
  if (!length) return [];
  const sections = points.map(({ x, y }, i) => {
    const last = points.length - 1;
    const t = i / last;
    const u = period ? ((points[i].textureDistance ?? distances[i]) + (offset ?? -length)) / period : t;
    const width = widthCurve ? curveAt(widthCurve, t) : 1;
    const turn = roll * Math.sin(t * Math.PI) * 0.005;
    if (points[i].edge) {
      const start = [x, y], end = [points[i].edge.x, points[i].edge.y];
      const cross = [between(start, end, 0.5 - width / 2 + turn), between(start, end, 0.5 + width / 2 + turn)];
      return { incoming: cross, outgoing: cross, t, u };
    }
    const radius = (tail + (head - tail) * t) * width / 2;
    const previous = normals[Math.max(0, i - 1)];
    const next = normals[Math.min(last - 1, i)];
    const edge = ([nx, ny], scale = 1) => [[x + nx * radius * scale * (1 + turn), y + ny * radius * scale * (1 + turn)],
      [x - nx * radius * scale * (1 - turn), y - ny * radius * scale * (1 - turn)]];
    if (join === 'smooth' || i === 0 || i === last) {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(last, i + 1)];
      const center = edge(normal(b.x - a.x, b.y - a.y));
      return { incoming: center, outgoing: center, t, u };
    }
    const bx = previous[0] + next[0];
    const by = previous[1] + next[1];
    const span = Math.hypot(bx, by);
    const bisector = span ? [bx / span, by / span] : [0, 0];
    const cosine = bisector[0] * next[0] + bisector[1] * next[1];
    if (join === 'miter' && cosine >= .4) {
      const center = edge(bisector, 1 / cosine);
      return { incoming: center, outgoing: center, t, u };
    }
    const cross = previous[0] * next[1] - previous[1] * next[0];
    const inside = cross >= 0 ? 0 : 1;
    const outside = 1 - inside;
    const incoming = edge(previous);
    const outgoing = edge(next);
    incoming[inside] = outgoing[inside] = edge(bisector, cosine >= .4 ? 1 / cosine : 1)[inside];
    return { incoming, outgoing, corner: [incoming[inside], incoming[outside], outgoing[outside]], t, u };
  });

  const faces = [];
  for (let index = 1; index < sections.length; index++) {
    const from = sections[index - 1];
    const to = sections[index];
    if (to.u <= from.u) continue;
    const cuts = [from.u];
    if (period) {
      const stride = 1 / 3;
      for (let u = (Math.floor(from.u / stride) + 1) * stride; u < to.u - 1e-8; u += stride) {
        if (u > from.u + 1e-8) cuts.push(u);
      }
    }
    cuts.push(to.u);
    for (let cut = 1; cut < cuts.length; cut++) {
      const [start, end] = [cuts[cut - 1], cuts[cut]];
      const a = (start - from.u) / (to.u - from.u);
      const b = (end - from.u) / (to.u - from.u);
      const [left, right] = from.outgoing;
      const [nextLeft, nextRight] = to.incoming;
      faces.push({ points: [between(left, nextLeft, a), between(left, nextLeft, b), between(right, nextRight, b), between(right, nextRight, a)],
        uv: [[start, 0], [end, 0], [end, 1], [start, 1]], t: from.t + (to.t - from.t) * (a + b) / 2,
        ...(points[index].spatialDepth != null && {
          depth: points[index - 1].spatialDepth + (points[index].spatialDepth - points[index - 1].spatialDepth) * (a + b) / 2,
        }) });
    }
    if (to.corner) faces.push({ points: to.corner, uv: [[to.u, .5], [to.u, 0], [to.u, 1]], t: to.t, corner: true });
  }
  const cap = (kind, section, adjacent) => {
    if (kind === 'cut') return;
    const [left, right] = section.incoming;
    const center = between(left, right, 0.5);
    const inner = between(...adjacent.incoming, 0.5);
    const dx = center[0] - inner[0];
    const dy = center[1] - inner[1];
    const radius = Math.hypot(left[0] - center[0], left[1] - center[1]);
    const length = Math.hypot(dx, dy);
    if (!length || !radius) return;
    const tip = [dx / length * radius, dy / length * radius];
    const emit = (points) => faces.push({ points, t: section.t,
      uv: points.map(() => [section.u, 0.5]) });
    if (kind === 'point') {
      emit([left, [center[0] + tip[0], center[1] + tip[1]], right]);
      return;
    }
    let previous = left;
    for (let segment = 1; segment <= 8; segment++) {
      const angle = Math.PI * segment / 8;
      const next = [
        center[0] + (left[0] - center[0]) * Math.cos(angle) + tip[0] * Math.sin(angle),
        center[1] + (left[1] - center[1]) * Math.cos(angle) + tip[1] * Math.sin(angle),
      ];
      emit([center, previous, next]);
      previous = next;
    }
  };
  cap(tailCap, sections[0], sections[1]);
  cap(headCap, sections.at(-1), sections.at(-2));
  return faces;
}
