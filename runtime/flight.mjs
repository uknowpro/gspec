const degrees = 180 / Math.PI;
const round = (value) => Math.round(value * 1e6) / 1e6;
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const mixPoint = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const fromAngle = (angle) => ({ x: Math.cos(angle / degrees), y: Math.sin(angle / degrees) });
const moved = (point, direction, amount) => ({ x: point.x + direction.x * amount, y: point.y + direction.y * amount });
const heading = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) * degrees;
const turnBetween = (from, to) => ((to - from) % 360 + 540) % 360 - 180;
const speedFactor = (curve, progress) => curve ? Math.max(0.05, curveAt(curve, progress)) : 1;

function samplePath(from, to, path, { arcHeight = 0, curveOffset = 0, control1x = 0, control1y = curveOffset,
  control2x = 0, control2y = -curveOffset, spiralTurns = 2, spiralRadius = 28 } = {}) {
  const span = distance(from, to);
  const axis = span ? { x: (to.x - from.x) / span, y: (to.y - from.y) / span } : { x: 1, y: 0 };
  const sideways = { x: -axis.y, y: axis.x };
  const control1 = moved(moved(mixPoint(from, to, 1 / 3), axis, control1x), sideways, control1y);
  const control2 = moved(moved(mixPoint(from, to, 2 / 3), axis, control2x), sideways, control2y);
  const points = [{ ...from, distance: 0 }];
  const steps = path === 'straight' || !span ? 1 : path === 'spiral' ? Math.max(80, Math.ceil(spiralTurns * 24)) : 80;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    let position = mixPoint(from, to, t);
    if (path === 'arc' && span) position.y -= 4 * t * (1 - t) * arcHeight;
    if (path === 'spiral' && span) {
      const wave = (1 - Math.cos(2 * Math.PI * spiralTurns * t)) * 0.5;
      const radius = Math.sin(t * Math.PI) * spiralRadius;
      position = moved(position, sideways, Math.sin(2 * Math.PI * spiralTurns * t) * radius);
      position = moved(position, axis, wave * radius * 0.4);
    }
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
  const tangent = heading(from, to);
  const angle = from.steeringAngle === undefined ? tangent
    : from.steeringAngle + turnBetween(from.steeringAngle, to.steeringAngle) * t;
  return { ...mixPoint(from, to, t), angle, tangent };
}

function guidedPath(guide, config, scene, start, launch, speed, remaining, homing) {
  if (!remaining || !homing && !guide.length) return guide;
  const steps = 160;
  const length = homing ? remaining : guide.length;
  const step = length / steps;
  const targets = scene.flightTargets ?? [];
  const regions = scene.flightRegions ?? [];
  let time = start;
  let angle = homing ? scene.direction ?? pointAt(guide, 0).angle : 0;
  const points = [{ ...guide.points[0], elapsed: 0, ...(homing && { steeringAngle: angle }) }];
  let targetIndex = -1;
  for (let i = 0; i < steps; i++) {
    const previous = points.at(-1);
    const seconds = step / (speed * speedFactor(config.flightSpeedCurve, (i + 0.5) / steps));
    while (targetIndex + 1 < targets.length && targets[targetIndex + 1].at <= time) targetIndex++;
    const target = targets[targetIndex]?.point ?? scene.target ?? scene.impact;
    if (homing && time - launch >= (config.homingDelay ?? 0) && target) {
      const maxTurn = seconds * (config.turnRate ?? 360);
      angle += Math.max(-maxTurn, Math.min(maxTurn, turnBetween(angle, heading(previous, target))));
    } else if (!homing) angle = pointAt(guide, Math.min(length, (i + 0.5) * step)).angle;
    let position = moved(previous, fromAngle(angle), step);
    const toTarget = target && distance(previous, target);
    const reached = homing && target && toTarget <= step && Math.abs(turnBetween(angle, heading(previous, target))) < 24;
    if (reached) position = { ...target };
    for (const region of regions) if (containsPoint(region, previous)) position = moved(position, region.force, seconds);
    const ratio = reached ? toTarget / step : 1;
    time += seconds * ratio * 1000;
    points.push({ ...position, distance: previous.distance + distance(previous, position), elapsed: time - start,
      ...(homing && { steeringAngle: previous.steeringAngle + turnBetween(previous.steeringAngle, angle) * ratio }) });
    if (reached) break;
  }
  return { points, length: points.at(-1).distance };
}

function timedProfile(points) {
  const last = points.at(-1);
  function interpolate(field, output, value) {
    if (value <= 0) return 0;
    if (value >= last[field]) return last[output];
    let low = 0, high = points.length - 1;
    while (high - low > 1) {
      const midpoint = Math.floor((low + high) / 2);
      if (points[midpoint][field] < value) low = midpoint;
      else high = midpoint;
    }
    const left = points[low], right = points[high];
    const ratio = (value - left[field]) / (right[field] - left[field]);
    return left[output] + ratio * (right[output] - left[output]);
  }
  return { duration: last.elapsed, distanceAt: (time) => interpolate('elapsed', 'distance', time),
    timeAt: (length) => interpolate('distance', 'elapsed', length) };
}

function speedProfile(length, speed, curve) {
  if (!length || !curve) return { duration: length / speed * 1000, distanceAt: (time) => time * speed / 1000,
    timeAt: (distance) => distance / speed * 1000 };
  const steps = 128;
  const times = [0];
  for (let i = 0; i < steps; i++) times.push(times.at(-1) + length / steps / speedFactor(curve, (i + 0.5) / steps) / speed * 1000);
  return {
    duration: times.at(-1),
    timeAt(along) {
      const index = Math.min(steps - 1, Math.max(0, Math.floor(along / length * steps)));
      return times[index] + (times[index + 1] - times[index]) * (along / length * steps - index);
    },
    distanceAt(time) {
      const index = times.findIndex((sample) => sample > time);
      if (index < 1) return index < 0 ? length : 0;
      return (index - 1 + (time - times[index - 1]) / (times[index] - times[index - 1])) / steps * length;
    },
  };
}

function poseTrack(segments, orient) {
  const poses = [];
  for (const { path, start, end, limit, profile } of segments) {
    const count = Math.max(1, Math.min(96, Math.ceil(limit / 3), Math.ceil((end - start) * 100)));
    for (let i = 0; i <= count; i++) {
      const time = round(start + (end - start) * i / count);
      const along = profile ? profile.distanceAt(profile.timeAt(limit) * i / count) : limit * i / count;
      const { x, y, angle } = pointAt(path, along);
      const previous = poses.at(-1);
      const turn = orient ? previous ? previous.angle + turnBetween(previous.angle, angle) : angle : 0;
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

function firstPathContact(path, limit, obstacles, radius) {
  if (!obstacles?.length || !limit) return undefined;
  for (let i = 1; i < path.points.length; i++) {
    const from = path.points[i - 1];
    const to = path.points[i];
    const hit = firstSweep(from, to, obstacles, radius);
    if (hit) {
      const along = from.distance + (to.distance - from.distance) * hit.ratio;
      if (along <= limit) {
        const { kind = 'impact', material } = hit.rectangle;
        return { along, point: mixPoint(from, to, hit.ratio), kind: hit.normal ? kind : 'impact',
          normal: hit.normal, rectangle: hit.rectangle, ...(material && { material }) };
      }
    }
    if (to.distance >= limit) break;
  }
}

function trackFlight(config, scene, launch, deadline, branch) {
  const provided = (scene.flightContacts ?? []).filter(({ at, branch: track }) =>
    at >= launch && at <= deadline && (branch ? track === branch : !track || track === config.motion));
  const segments = [];
  const trace = [];
  let current = scene.origin;
  let time = launch;
  let angle = scene.direction ?? 0;
  let travelled = 0;
  let speed = config.flightSpeed;
  let hasBounced = false;
  const pathTo = (point) => samplePath(current, point, trace.length ? 'straight' : config.flightPath, config);
  function advance(path, contact, limit, end, profile) {
    segments.push({ path, start: time, end, limit, profile });
    travelled += limit;
    time = end;
    current = contact?.point ?? pointAt(path, limit);
    if (limit) angle = pointAt(path, limit).tangent;
    if (!contact) return;
    const incomingAngle = angle;
    if (contact.kind === 'bounce') {
      const material = contact.material && Object.hasOwn(scene.bounceMaterials ?? {}, contact.material) && scene.bounceMaterials[contact.material];
      hasBounced = true;
      speed *= material?.restitution ?? 1;
      angle = reflectedAngle(angle, contact.normal) + (material?.deflection ?? 0);
    }
    trace.push({ ...contact, at: end, source: contact.source ?? 'scene', incomingAngle,
      ...(contact.kind !== 'impact' && { outgoingAngle: angle }), ...(branch && { branch }) });
  }
  for (const contact of provided) {
    const path = pathTo(contact.point);
    const profile = config.flightSpeedCurve && speedProfile(path.length, speed || config.flightSpeed, config.flightSpeedCurve);
    advance(path, { ...contact, source: 'host' }, path.length, contact.at, profile);
    if (contact.kind === 'impact') break;
  }
  for (let bounce = 0; bounce <= 8 && trace.at(-1)?.kind !== 'impact'; bounce++) {
    const remaining = Math.max(0, config.flightRange - travelled);
    const target = hasBounced ? moved(current, fromAngle(angle), remaining) : defaultDestination(scene, config.flightRange);
    const guide = pathTo(target);
    const homing = !hasBounced && config.flightPath === 'homing';
    const path = speed > 0 && (homing || scene.flightRegions?.length)
      ? guidedPath(guide, config, { ...scene, direction: hasBounced ? angle : scene.direction }, time, launch, speed, remaining, homing) : guide;
    const profile = path.points.at(-1).elapsed === undefined ? speedProfile(path.length, speed || config.flightSpeed, config.flightSpeedCurve) : timedProfile(path.points);
    const limit = speed > 0 ? Math.min(path.length, profile.distanceAt(deadline - time)) : 0;
    let obstacles = !provided.length ? scene.flightObstacles : undefined;
    let hit = firstPathContact(path, limit, obstacles, config.flightRadius);
    while (hit?.kind === 'pierce') {
      const { along, rectangle, ...contact } = hit;
      const contactAngle = pointAt(path, along).tangent;
      trace.push({ ...contact, at: round(time + profile.timeAt(along)), source: 'scene',
        incomingAngle: contactAngle, outgoingAngle: contactAngle, ...(branch && { branch }) });
      obstacles = obstacles.filter((entry) => entry !== rectangle);
      hit = firstPathContact(path, limit, obstacles, config.flightRadius);
    }
    if (hit) {
      const { along, rectangle, ...contact } = hit;
      if (bounce === 8) contact.kind = 'impact';
      advance(path, contact, along, round(time + profile.timeAt(along)), profile);
      if (contact.kind === 'bounce' && time < deadline && speed && remaining > along) {
        current = moved(current, contact.normal, 1e-5);
        continue;
      }
    } else {
      const end = round(Math.min(deadline, time + Math.max(0.001, profile.timeAt(limit))));
      advance(path, undefined, limit, end, profile);
    }
    break;
  }
  return { current, time, trace, segments };
}

export function planFlight(config, scene, markers, duration) {
  if (!config) return undefined;
  const launch = markers.get(config.launch.slice(1));
  const landingName = config.land.slice(1);
  const lastTime = duration - 0.001;
  if (!(launch < lastTime)) throw new RangeError('Flight launch must be before the end of the timeline.');

  const { current, time, trace, segments } = trackFlight(config, scene, launch, lastTime);
  const landing = { x: current.x, y: current.y };
  const tracks = new Map([[config.motion, poseTrack(segments, config.orient)]]);
  let splitTime;
  if (config.splitBy === 'time') splitTime = launch + config.splitTime;
  else if (config.splitBy === 'contact') splitTime = trace[0]?.at;
  else {
    let remaining = config.splitDistance;
    for (const segment of segments) {
      if (remaining <= segment.limit && segment.limit > 0) {
        const portion = segment.profile ? segment.profile.timeAt(remaining) / segment.profile.timeAt(segment.limit) : remaining / segment.limit;
        splitTime = segment.start + portion * (segment.end - segment.start);
        break;
      }
      remaining -= segment.limit;
    }
  }
  const branches = [];
  const contacts = [...trace];
  if (config.branches?.length && splitTime >= launch && splitTime < time) {
    const segment = segments.find(({ end }) => end > splitTime);
    const portion = (splitTime - segment.start) / (segment.end - segment.start);
    const along = segment.profile ? segment.profile.distanceAt(portion * segment.profile.timeAt(segment.limit)) : portion * segment.limit;
    const pivot = pointAt(segment.path, along);
    for (const [index, name] of config.branches.entries()) {
      const offset = Math.ceil((index + 1) / 2) * config.branchAngle * (index % 2 ? 1 : -1);
      const direction = pivot.tangent + offset;
      const independent = config.branchSpeed || config.branchRange || config.branchSpeedCurve ||
        scene.flightObstacles?.length || scene.flightContacts?.some(({ branch }) => branch === name);
      const deadline = independent ? lastTime : time;
      const speed = config.branchSpeed ?? config.flightSpeed;
      const range = config.branchRange ?? (independent ? config.flightRange : (time - splitTime) / 1000 * speed);
      const target = moved(pivot, fromAngle(direction), range);
      const branchFlight = trackFlight({ ...config, flightPath: 'straight', flightRange: range, flightSpeed: speed,
        flightSpeedCurve: config.branchSpeedCurve ?? config.flightSpeedCurve },
        { ...scene, origin: pivot, target, direction }, splitTime, deadline, name);
      tracks.set(name, poseTrack(branchFlight.segments, config.orient));
      branches.push({ x: branchFlight.current.x, y: branchFlight.current.y, id: name,
        ...(independent && { at: branchFlight.time, normal: branchFlight.trace.at(-1)?.normal, material: branchFlight.trace.at(-1)?.material }) });
      contacts.push(...branchFlight.trace);
    }
  }
  contacts.sort((a, b) => a.at - b.at);
  const finalContact = trace.at(-1)?.kind === 'impact' ? trace.at(-1) : undefined;
  return { launch, end: time, landing, landingName, tracks, branches, contacts,
    normal: finalContact?.normal, material: finalContact?.material };
}
import { containsPoint, firstSweep } from './geometry.mjs';
import { curveAt } from './parameters.mjs';
