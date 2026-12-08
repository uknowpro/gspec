import { firstSweep } from './geometry.mjs';
import { motionPoint } from './motion.mjs';
import { beamPath } from './beam-path.mjs';
import { areaContains } from './area-shapes.mjs';
import { maskContains } from './mask.mjs';
import { mixHexColor } from './color.mjs';
import { hostAnchorAt, trackPoint } from './anchor-track.mjs';

const radians = Math.PI / 180;
const distance = (from, to) => Math.hypot(to.x - from.x, to.y - from.y);

export function insideEffectArea(cue, scene, point) {
  const inside = (key) => Object.hasOwn(scene.effectAreas ?? {}, key) &&
    scene.effectAreas[key].some((shape) => areaContains(shape, point));
  if (cue.fieldVisualArea && !inside(cue.fieldVisualArea) || cue.areaInclude && !cue.areaInclude.some(inside) || cue.areaExclude?.some(inside)) return false;
  if (!cue.areaStencil) return true;
  const mask = scene.areaMasks?.[cue.areaStencil];
  if (!mask) return false;
  const center = scene.anchors?.[cue.anchor] ?? (cue.anchor === 'impact' ? scene.impact ?? scene.origin : scene.origin);
  const shape = maskContains(mask, point, center, cue.areaWidth ?? cue.spread * 2, cue.areaHeight ?? cue.spread * 2,
    cue.direction ?? 0, cue.maskChannel, cue.maskThreshold);
  return cue.stencilMode === 'exclude' ? !shape : shape;
}

export function sampleField(cue, count, scene, center, direction, random) {
  const points = [];
  const outer = cue.spread;
  const inner = cue.innerRadius ?? 0;
  const rotation = direction * radians;
  for (let attempt = 0; points.length < count && attempt < count * 8; attempt++) {
    let point;
    if (cue.target === 'front') {
      const depth = random() * outer;
      const across = (random() - 0.5) * (cue.areaWidth ?? outer * 2);
      point = { x: center.x + depth * Math.cos(rotation) - across * Math.sin(rotation),
        y: center.y + depth * Math.sin(rotation) + across * Math.cos(rotation), delay: depth / (cue.frontSpeed ?? 200) * 1000 };
    } else {
      const angle = rotation + random() * Math.PI * 2;
      const radius = Math.sqrt(inner ** 2 + random() * (outer ** 2 - inner ** 2));
      point = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
    }
    if (insideEffectArea(cue, scene, point)) points.push(point);
  }
  return points.sort((a, b) => (a.delay ?? 0) - (b.delay ?? 0));
}

export function chainPoints(cue, scene, origin, count) {
  const initial = scene.entities.filter((entity) => entity.active !== false && distance(origin, entity) <= cue.spread
    && insideEffectArea(cue, scene, entity));
  const result = [];
  const { rule = cue.chainRule, range = cue.chainRange ?? cue.spread, order = [], branches = 1 } = scene.chain ?? {};
  const weights = new Map(order.map((name, rank) => [name, rank]));
  const multiplier = rule === 'farthest' ? -1 : rule === 'sequence' ? 0 : 1;
  const frontier = [{ point: origin, hop: 0 }];
  for (let i = 0; i < frontier.length && initial.length && result.length < count; i++) {
    const { point: previous, hop } = frontier[i];
    const eligible = initial.filter((entity) => distance(previous, entity) <= range);
    eligible.sort((a, b) => (weights.get(a.id) ?? order.length) - (weights.get(b.id) ?? order.length) ||
      multiplier * (distance(previous, a) - distance(previous, b))
      || (String(a.id) < String(b.id) ? -1 : Number(String(a.id) > String(b.id))));
    for (const next of eligible.slice(0, Math.min(branches, count - result.length))) {
      result.push({ ...next, hop, parent: previous });
      frontier.push({ point: next, hop: hop + 1 });
      initial.splice(initial.indexOf(next), 1);
    }
  }
  return result;
}

export function planFields(areas, markerTimes, duration, scene) {
  const phases = new Map();
  const signals = scene.fieldSignals ?? [];
  for (const area of areas ?? []) {
    const starts = area.startSignal ? signals.filter(({ name }) => name === area.startSignal).map(({ at }) => at)
      : [area.sync ? markerTimes.get(area.sync.slice(1)) : area.at];
    if (starts[0] === undefined) continue;
    const interruptions = area.stopSignal ? signals.filter(({ name }) => name === area.stopSignal).map(({ at }) => at) : [];
    for (const [index, at] of starts.entries()) {
      let start = at + (area.offset ?? 0);
      const stop = Math.min(duration, starts[index + 1] ?? Infinity, interruptions.find((time) => time >= at) ?? Infinity);
      for (const [name, length] of [['warning', area.warning], ['active', area.activeFor], ['linger', area.linger]]) {
        const end = start + length;
        if (start < stop && end > 0 && length) {
          const key = `${area.name}:${name}`;
          if (!phases.has(key)) phases.set(key, []);
          phases.get(key).push({ area: area.name, phase: name, start: Math.max(0, start), end: Math.min(stop, end),
            ...(area.damageArea && { damageArea: area.damageArea }), ...(area.visualArea && { visualArea: area.visualArea }) });
        }
        start = end;
      }
    }
  }
  return phases;
}

export function beamAt(plan, event, time, anchors) {
  const scene = plan.beamScene ?? {};
  function endpoint(name, fallback) {
    const joint = plan.joints?.get(name);
    if (joint) return motionPoint(plan.motionByName.get(joint.motion), time, joint, anchors);
    if (name === 'origin' || name === 'impact' || name === 'target') return scene[name] ?? (name === 'target' ? scene.impact : undefined) ?? fallback;
    return hostAnchorAt(scene, name, time, anchors) ?? fallback;
  }
  const from = endpoint(event.beamFrom ?? 'origin', { x: event.fromX, y: event.fromY });
  let to = endpoint(event.beamTo ?? 'target', { x: event.x, y: event.y });
  const length = distance(from, to);
  const range = event.beamRange ?? length;
  const obstacles = beamObstaclesAt(scene.beamObstacles, Math.max(0, time - (event.beamResponse ?? 0)));
  if (event.beamMode === 'reflect' || event.beamBranches || event.beamMaterialRules) {
    const trace = beamPath(from, to, event, obstacles);
    const main = trace.segments.filter(({ branch }) => !branch);
    const contact = trace.contacts.find(({ branch }) => !branch);
    return { from, to: main.at(-1)?.to ?? from, ...trace, ...(contact && { blocked: true, normal: contact.normal }) };
  }
  if (length > range) to = { x: from.x + (to.x - from.x) * range / length, y: from.y + (to.y - from.y) * range / length };
  const hit = event.beamMode === 'blocked' && firstSweep(from, to, obstacles ?? []);
  if (!hit) return { from, to };
  return { from, to: { x: from.x + (to.x - from.x) * hit.ratio, y: from.y + (to.y - from.y) * hit.ratio },
    blocked: true, normal: hit.normal };
}

export function beamObstaclesAt(obstacles, time) {
  return obstacles?.some(({ track }) => track?.length) ? obstacles.map((obstacle) =>
    obstacle.track?.length ? { ...obstacle, ...trackPoint(obstacle.track, time) } : obstacle) : obstacles;
}

export function mergeWaveEvents(events) {
  const groups = new Map();
  const result = [];
  for (const event of events) {
    if (!event.waveGroup) { result.push(event); continue; }
    const id = event.entity ?? `${Math.round(event.x)}:${Math.round(event.y)}`;
    const key = `${event.waveGroup}:${id}`;
    const entry = groups.get(key);
    if (!entry || event.time - entry.at > (event.mergeWindow ?? 60)) {
      groups.set(key, { at: event.time, index: result.length });
      result.push(event);
      continue;
    }
    const previous = result[entry.index];
    const mode = event.waveMerge ?? previous.waveMerge ?? 'first';
    const priority = (event.priority ?? 0) > (previous.priority ?? 0);
    if (mode === 'priority' && priority) result[entry.index] = event;
    if (mode === 'blend' && event.visual === previous.visual) {
      const base = priority ? event : previous;
      result[entry.index] = { ...base, time: entry.at, opacity: 1 - (1 - previous.opacity) * (1 - event.opacity),
        color: mixHexColor(previous.color, event.color, event.opacity / Math.max(0.001, previous.opacity + event.opacity)),
        size: Math.max(event.size, previous.size), gain: Math.max(event.gain, previous.gain) };
    }
  }
  return result.sort((a, b) => a.time - b.time);
}
