const normal = (x, y) => {
  const length = Math.hypot(x, y);
  return length ? [-y / length, x / length] : [0, 0];
};

const between = ([ax, ay], [bx, by], t) => [ax + (bx - ax) * t, ay + (by - ay) * t];

export function ribbonMesh(points, tail, head, { join = 'smooth', repeat = 0 } = {}) {
  if (points.length < 2) return [];
  let length = 0;
  const distances = [0];
  const normals = points.slice(1).map(({ x, y }, i) => {
    const dx = x - points[i].x;
    const dy = y - points[i].y;
    length += Math.hypot(dx, dy);
    distances.push(length);
    return normal(dx, dy);
  });
  const period = repeat && Math.max(repeat, length / 128);
  if (!length) return [];
  const sections = points.map(({ x, y }, i) => {
    const last = points.length - 1;
    const t = i / last;
    const u = period ? (distances[i] - length) / period : t;
    const radius = (tail + (head - tail) * t) / 2;
    const previous = normals[Math.max(0, i - 1)];
    const next = normals[Math.min(last - 1, i)];
    const edge = ([nx, ny], scale = 1) => [[x + nx * radius * scale, y + ny * radius * scale],
      [x - nx * radius * scale, y - ny * radius * scale]];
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
        uv: [[start, 0], [end, 0], [end, 1], [start, 1]], t: from.t + (to.t - from.t) * (a + b) / 2 });
    }
    if (to.corner) faces.push({ points: to.corner, uv: [[to.u, .5], [to.u, 0], [to.u, 1]], t: to.t, corner: true });
  }
  return faces;
}
