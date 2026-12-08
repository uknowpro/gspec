import { firstSweep } from './geometry.mjs';
import { curveAt } from './parameters.mjs';

const radians = Math.PI / 180;

export function beamThickness(event, progress) {
  const pulse = 1 - (event.beamPulse ?? 0) / 100 *
    (0.5 - 0.5 * Math.cos(progress * event.lifetime / 1000 * (event.beamPulseRate ?? 4) * 2 * Math.PI));
  return Math.max(0.1, (event.thickness ?? Math.max(1, event.size * 0.16)) * pulse);
}

export function beamProfile(from, to, event, progress, width, start = 0, end = 1) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (!distance) return [];
  const samples = Math.max(5, Math.min(48, Math.ceil(distance / 6)));
  const phase = progress * (event.lifetime ?? 280) * 0.075 + (event.seed ?? 0) % 11;
  return Array.from({ length: samples + 1 }, (_, index) => {
    const t = index / samples;
    const span = start + (end - start) * t;
    const shape = event.beamWidthCurve ? curveAt(event.beamWidthCurve, span) : 1;
    const edge = (event.beamTurbulence ?? 0) * Math.sin(Math.PI * t) *
      (Math.sin(span * 31 - phase) * 0.7 + Math.sin(span * 73 - phase * 1.31) * 0.3);
    return { ...position(from, to, t), radius: Math.max(0.05, width * shape * 0.5 + edge) };
  });
}

function position(from, to, ratio) {
  return { x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio };
}

function rotate(x, y, angle) {
  return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
}

function traceRay(from, direction, range, event, obstacles, bounces, branch = false) {
  const segments = [], contacts = [];
  let start = from, remaining = range, vector = direction;
  for (let index = 0; index <= bounces && remaining > 0; index++) {
    const target = { x: start.x + remaining * vector.x, y: start.y + remaining * vector.y };
    const hit = event.beamMode !== 'pass' && firstSweep(start, target, obstacles);
    const to = hit ? position(start, target, hit.ratio) : target;
    segments.push({ from: start, to, branch, direction: vector });
    if (!hit) break;
    const material = hit.rectangle.material;
    const rule = Object.hasOwn(event.beamMaterialRules ?? {}, material) ? event.beamMaterialRules[material]
      : event.beamMode === 'reflect' ? 'reflect' : 'stop';
    const reflected = rule === 'reflect' && index < bounces && Boolean(hit.normal);
    contacts.push({ point: to, normal: hit.normal, material, reflected, branch });
    if (!reflected) break;
    const along = vector.x * hit.normal.x + vector.y * hit.normal.y;
    vector = { x: vector.x - 2 * along * hit.normal.x, y: vector.y - 2 * along * hit.normal.y };
    const epsilon = 0.01;
    start = { x: to.x + vector.x * epsilon, y: to.y + vector.y * epsilon };
    remaining = remaining * (1 - hit.ratio) - epsilon;
  }
  return { segments, contacts };
}

export function beamPath(from, to, event, obstacles) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!length) return { segments: [], contacts: [] };
  const range = event.beamRange ?? length;
  const branches = event.beamBranches ?? 0;
  const bounces = event.beamMode === 'reflect' ? event.beamBounces ?? 1 : 0;
  const allowed = (obstacles ?? []).filter(({ material }) => !Object.hasOwn(event.beamMaterialRules ?? {}, material) ||
    event.beamMaterialRules[material] !== 'pass');
  const vector = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const trace = traceRay(from, vector, bounces ? range : Math.min(length, range), event, allowed, bounces);
  const first = trace.segments[0];
  if (!first || !branches) return trace;
  const branchPoint = position(first.from, first.to, (event.beamBranchAt ?? 70) / 100);
  const branchRange = Math.min(range * 0.38, Math.hypot(first.to.x - first.from.x, first.to.y - first.from.y));
  for (let index = 0; index < branches; index++) {
    const angle = (index % 2 ? 1 : -1) * (1 + Math.floor(index / 2)) * (event.beamBranchAngle ?? 24) * radians;
    const direction = rotate(vector.x, vector.y, angle);
    const branch = traceRay(branchPoint, direction, branchRange, event, allowed, 0, true);
    trace.contacts.push(...branch.contacts);
    trace.segments.push(...branch.segments);
  }
  return trace;
}

export function breathBands(event, progress) {
  const life = (event.flameCoreLife ?? 100) / 100;
  return {
    coreOpacity: progress < life ? Math.min(1, (1 - progress / life) * 5) : 0,
    backOpacity: (event.flameBackOpacity ?? 100) / 100,
    coreWidth: (u) => (event.coreWidth ?? 38) / 100 * (event.flameCoreProfile ? curveAt(event.flameCoreProfile, u) : 1),
    rimWidth: (u) => event.flameRimProfile ? curveAt(event.flameRimProfile, u) : 1,
  };
}

function deflectBreath(contact, rectangle, length, obstacles) {
  const { point, normal } = contact;
  if (!normal || length < 2) return [];
  const horizontal = normal.y !== 0;
  const axis = horizontal ? 'x' : 'y';
  const size = horizontal ? 'width' : 'height';
  const others = obstacles.filter((value) => value !== rectangle);
  const start = { x: point.x + normal.x * 0.05, y: point.y + normal.y * 0.05 };
  return [-1, 1].map((side) => {
    const edge = rectangle[axis] + (side > 0 ? rectangle[size] : 0);
    const clearance = Math.abs(edge - point[axis]) + 1;
    const corner = { ...start, [axis]: start[axis] + side * Math.min(length, clearance) };
    const hit = firstSweep(start, corner, others);
    if (hit) return [start, position(start, corner, hit.ratio)];
    if (length <= clearance) return [start, corner];
    const reach = length - clearance;
    const end = { x: corner.x - normal.x * reach * 0.86, y: corner.y - normal.y * reach * 0.86 };
    end[axis] += reach * side * 0.43;
    const second = firstSweep(corner, end, others);
    return [start, corner, second ? position(corner, end, second.ratio) : end];
  });
}

export function breathAxis(event, progress, origin, obstacles) {
  const { size, flameLength = size * 3.8, flameWidth = size * 0.65, flameBend = 0, breathCone = 0 } = event;
  const phase = event.sweepMode === 'return' ? Math.sin(progress * Math.PI)
    : event.sweepMode === 'pulse' ? Math.sin(progress * Math.PI * (event.breathPulses ?? 3)) ** 2 : progress;
  const wave = event.sweepMode === 'pulse' ? 0.65 + 0.35 * phase : 1;
  const angle = ((event.direction ?? 0) + (event.breathSweep ?? 0) * phase) * radians;
  const length = flameLength * Math.min(1, 0.14 + progress * 9) * wave;
  const width = Math.min(260, flameWidth * wave + Math.tan(breathCone * radians / 2) * length * 0.24);
  const at = (u) => ({ x: u * length, y: flameBend * u * u });
  let end = 1, contact, branches;
  if (event.breathCollision || event.breathDeflection) {
    let previous = origin;
    const steps = 20;
    for (let i = 1; i <= steps; i++) {
      const point = at(i / steps);
      const offset = rotate(point.x, point.y, angle);
      const next = { x: origin.x + offset.x, y: origin.y + offset.y };
      const hit = firstSweep(previous, next, obstacles ?? []);
      if (hit) {
        end = (i - 1 + hit.ratio) / steps;
        contact = { point: position(previous, next, hit.ratio), material: hit.rectangle.material, normal: hit.normal };
        if (event.breathDeflection) branches = deflectBreath(
          contact, hit.rectangle, length * (1 - end) * event.breathDeflection / 100, obstacles ?? []);
        break;
      }
      previous = next;
    }
  }
  return { angle, length, width, tipWidth: event.breathTipWidth, at, end, contact, branches };
}
