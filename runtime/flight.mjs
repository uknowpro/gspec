const degrees = 180 / Math.PI;
const round = (value) => Math.round(value * 1e6) / 1e6;
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const mixPoint = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const fromAngle = (angle) => ({ x: Math.cos(angle / degrees), y: Math.sin(angle / degrees) });
const moved = (point, direction, amount) => ({ x: point.x + direction.x * amount, y: point.y + direction.y * amount });
const heading = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * degrees;

function samplePath(from, to, path, { arcHeight = 0, curveOffset = 0, control1x = 0, control1y = curveOffset,
  control2x = 0, control2y = -curveOffset } = {}) {
  const span = distance(from, to);
  const axis = span ? { x: (to.x - from.x) / span, y: (to.y - from.y) / span } : { x: 1, y: 0 };
  const sideways = { x: -axis.y, y: axis.x };
  const control1 = moved(moved(mixPoint(from, to, 1 / 3), axis, control1x), sideways, control1y);
  const control2 = moved(moved(mixPoint(from, to, 2 / 3), axis, control2x), sideways, control2y);
  const points = [{ ...from, distance: 0 }];
  const steps = path === 'straight' || !span ? 1 : 80;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    let position = mixPoint(from, to, t);
    if (path === 'arc' && span) position.y -= 4 * t * (1 - t) * arcHeight;
    if (path === 'curve' && span) {
      const middle = mixPoint(control1, control2, t);
      position = mixPoint(mixPoint(mixPoint(from, control1, t), middle, t),
        mixPoint(middle, mixPoint(control2, to, t), t), t);
    }
    const previous = points.at(-1);
    points.push({ ...position, distance: previous.distance + distance(previous, position) });
  }
  return { points, length: points.at(-1).distance };
}

function pointAt(path, along) {
  const { points } = path;
  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (points[mid].distance <= along) low = mid;
    else high = mid;
  }
  const from = points[low];
  const to = points[high];
  const scale = to.distance - from.distance;
  const t = scale ? Math.max(0, Math.min(1, (along - from.distance) / scale)) : 0;
  return { ...mixPoint(from, to, t), angle: heading(from, to) };
}

function poseTrack(segments, orient) {
  const poses = [];
  for (const { path, start, end, limit } of segments) {
    const count = Math.max(1, Math.min(96, Math.ceil(limit / 3), Math.ceil((end - start) * 100)));
    for (let i = 0; i <= count; i++) {
      const time = round(start + (end - start) * i / count);
      const { x, y, angle } = pointAt(path, limit * i / count);
      const previous = poses.at(-1);
      const turn = orient ? previous ? previous.angle + ((angle - previous.angle) % 360 + 540) % 360 - 180 : angle : 0;
      if (previous?.time === time) poses.pop();
      poses.push({ time, x, y, angle: turn, scale: 100, frame: null, ease: 'linear' });
    }
  }
  return { origin: { x: 0, y: 0 }, poses, flightSpan: { start: segments[0].start, end: segments.at(-1).end } };
}

function defaultDestination(scene, range) {
  const target = scene.target ?? scene.impact;
  const { origin } = scene;
  if (!target) return moved(origin, fromAngle(scene.direction ?? 0), range);
  const length = distance(origin, target);
  return length <= range ? target : mixPoint(origin, target, range / length);
}

function reflectedAngle(angle, normal) {
  const direction = fromAngle(angle);
  const projection = (direction.x * normal.x + direction.y * normal.y) * 2;
  return heading({ x: 0, y: 0 }, moved(direction, normal, -projection));
}

export function planFlight(config, scene, markers, duration) {
  if (!config) return undefined;
  const launch = markers.get(config.launch.slice(1));
  const landingName = config.land.slice(1);
  const lastTime = duration - 0.001;
  if (!(launch < lastTime)) throw new RangeError('Flight launch must be before the end of the timeline.');

  const contacts = (scene.flightContacts ?? []).filter(({ at }) => at >= launch && at <= lastTime);
  const segments = [];
  const trace = [];
  let current = scene.origin;
  let time = launch;
  let angle = scene.direction ?? 0;
  let travelled = 0;
  let hasBounced = false;
  const pathTo = (point) => samplePath(current, point, trace.length ? 'straight' : config.flightPath, config);
  for (const contact of contacts) {
    const path = pathTo(contact.point);
    segments.push({ path, start: time, end: contact.at, limit: path.length });
    travelled += path.length;
    time = contact.at;
    current = contact.point;
    if (path.length) angle = pointAt(path, path.length).angle;
    trace.push(contact);
    if (contact.kind === 'impact') break;
    if (contact.kind === 'bounce') {
      hasBounced = true;
      angle = reflectedAngle(angle, contact.normal);
    }
  }

  if (trace.at(-1)?.kind !== 'impact') {
    const remaining = Math.max(0, config.flightRange - travelled);
    const target = hasBounced ? moved(current, fromAngle(angle), remaining) : defaultDestination(scene, config.flightRange);
    const path = pathTo(target);
    const needed = path.length / config.flightSpeed * 1000;
    const budget = lastTime - time;
    const end = Math.max(time, round(Math.min(lastTime, time + Math.max(0.001, needed))));
    const limit = needed > budget ? (budget / 1000) * config.flightSpeed : path.length;
    segments.push({ path, start: time, end, limit });
    current = pointAt(path, limit);
    time = end;
  }
  const landing = { x: current.x, y: current.y };
  const tracks = new Map([[config.motion, poseTrack(segments, config.orient)]]);
  let splitTime;
  if (config.splitBy === 'time') splitTime = launch + config.splitTime;
  else if (config.splitBy === 'contact') splitTime = trace[0]?.at;
  else {
    let remaining = config.splitDistance;
    for (const segment of segments) {
      if (remaining <= segment.limit && segment.limit > 0) {
        splitTime = segment.start + remaining / segment.limit * (segment.end - segment.start);
        break;
      }
      remaining -= segment.limit;
    }
  }
  const branches = [];
  if (config.branches?.length && splitTime >= launch && splitTime < time) {
    const segment = segments.find(({ end }) => end > splitTime);
    const pivot = pointAt(segment.path, (splitTime - segment.start) / (segment.end - segment.start) * segment.limit);
    for (const [index, name] of config.branches.entries()) {
      const offset = Math.ceil((index + 1) / 2) * config.branchAngle * (index % 2 ? 1 : -1);
      const target = moved(pivot, fromAngle(pivot.angle + offset), (time - splitTime) / 1000 * config.flightSpeed);
      const path = samplePath(pivot, target, 'straight');
      tracks.set(name, poseTrack([{ path, start: splitTime, end: time, limit: path.length }], config.orient));
      branches.push({ ...target, id: name });
    }
  }
  return { launch, end: time, landing, landingName, tracks, branches, contacts: trace,
    normal: trace.at(-1)?.kind === 'impact' ? trace.at(-1).normal : undefined };
}
