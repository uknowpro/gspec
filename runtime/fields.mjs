import { containsPoint, firstSweep } from './geometry.mjs';
import { motionPoint } from './motion.mjs';
import { beamPath } from './beam-path.mjs';

const radians = Math.PI / 180;
const distance = (from, to) => Math.hypot(to.x - from.x, to.y - from.y);

export function insideEffectArea(cue, scene, point) {
  const inside = (key) => Object.hasOwn(scene.effectAreas ?? {}, key) &&
    scene.effectAreas[key].some((rectangle) => containsPoint(rectangle, point));
  return (!cue.areaInclude || cue.areaInclude.some(inside)) && !cue.areaExclude?.some(inside);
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
  let previous = origin;
  while (initial.length && result.length < count) {
    const eligible = initial.filter((entity) => distance(previous, entity) <= (cue.chainRange ?? cue.spread));
    if (!eligible.length) break;
    const order = cue.chainRule === 'farthest' ? -1 : cue.chainRule === 'sequence' ? 0 : 1;
    eligible.sort((a, b) => order * (distance(previous, a) - distance(previous, b))
      || (String(a.id) < String(b.id) ? -1 : Number(String(a.id) > String(b.id))));
    const next = eligible[0];
    result.push({ ...next, hop: result.length, parent: previous });
    previous = next;
    initial.splice(initial.indexOf(next), 1);
  }
  return result;
}

export function planFields(areas, markerTimes, duration) {
  const phases = new Map();
  for (const area of areas ?? []) {
    const at = area.sync ? markerTimes.get(area.sync.slice(1)) : area.at;
    if (at === undefined) continue;
    let start = at + (area.offset ?? 0);
    for (const [name, length] of [['warning', area.warning], ['active', area.activeFor], ['linger', area.linger]]) {
      const end = start + length;
      if (start < duration && end > 0 && length) phases.set(`${area.name}:${name}`,
        { area: area.name, phase: name, start: Math.max(0, start), end: Math.min(duration, end) });
      start = end;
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
    return anchors?.[name] ?? scene.anchors?.[name] ?? fallback;
  }
  const from = endpoint(event.beamFrom ?? 'origin', { x: event.fromX, y: event.fromY });
  let to = endpoint(event.beamTo ?? 'target', { x: event.x, y: event.y });
  const length = distance(from, to);
  const range = event.beamRange ?? length;
  if (event.beamMode === 'reflect' || event.beamBranches || event.beamMaterialRules) {
    const trace = beamPath(from, to, event, scene.beamObstacles);
    const main = trace.segments.filter(({ branch }) => !branch);
    const contact = trace.contacts.find(({ branch }) => !branch);
    return { from, to: main.at(-1)?.to ?? from, ...trace, ...(contact && { blocked: true, normal: contact.normal }) };
  }
  if (length > range) to = { x: from.x + (to.x - from.x) * range / length, y: from.y + (to.y - from.y) * range / length };
  const hit = event.beamMode === 'blocked' && firstSweep(from, to, scene.beamObstacles ?? []);
  if (!hit) return { from, to };
  return { from, to: { x: from.x + (to.x - from.x) * hit.ratio, y: from.y + (to.y - from.y) * hit.ratio },
    blocked: true, normal: hit.normal };
}

export function mergeWaveEvents(events) {
  const groups = new Map();
  return events.filter((event) => {
    if (!event.waveGroup) return true;
    const id = event.entity ?? `${Math.round(event.x)}:${Math.round(event.y)}`;
    const key = `${event.waveGroup}:${id}`;
    const previous = groups.get(key);
    if (previous && event.time - previous.time <= (event.mergeWindow ?? 60)) return false;
    groups.set(key, event);
    return true;
  });
}
