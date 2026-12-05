import { resolveCueValues, variantCues } from './spec.mjs';

const maxEvents = 10000;

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointsFor(cue, count, scene, random) {
  const { origin, target, impact, terrain, entities, width, height } = scene;
  switch (cue.target) {
    case 'nearest':
      return entities.filter((entity) => entity.active !== false && distance(origin, entity) <= cue.spread)
        .sort((left, right) => distance(origin, left) - distance(origin, right) || (left.id < right.id ? -1 : Number(left.id > right.id)))
        .slice(0, count);
    case 'terrain':
      return terrain.filter((point) => distance(origin, point) <= cue.spread)
        .sort((left, right) => distance(origin, left) - distance(origin, right)).slice(0, count);
    case 'area':
      return Array.from({ length: count }, () => {
        const angle = random() * Math.PI * 2;
        const radius = Math.sqrt(random()) * cue.spread;
        return { x: origin.x + Math.cos(angle) * radius, y: origin.y + Math.sin(angle) * radius };
      });
    case 'line':
      return Array.from({ length: count }, (_, index) => ({
        x: origin.x + (count === 1 ? 0 : (index / (count - 1) - 0.5) * cue.spread * 2), y: origin.y,
      }));
    case 'attached':
      return Array(count).fill(target ?? origin);
    case 'impact':
      return Array(count).fill(impact ?? target ?? origin);
    case 'screen':
      return Array(count).fill({ x: width / 2, y: height / 2 });
    default:
      return Array(count).fill(origin);
  }
}

export function planTimeline(effect, scene = {}, values = {}, { variant } = {}) {
  const context = { width: 360, height: 200, origin: { x: 180, y: 122 }, terrain: [], entities: [], ...scene };
  const random = seededRandom(effect.timeline.seed);
  const inputs = Object.fromEntries(Object.entries(effect.inputs).map(([name, input]) => {
    const liveValue = name === 'strength' && Number.isFinite(context.strength) ? context.strength : input.default;
    const value = Number.isFinite(values[name]) ? values[name] : liveValue;
    return [name, Math.max(input.min, Math.min(value, input.max))];
  }));
  const events = [];
  const { length, loop } = effect.timeline;
  const curvesByCue = new Map();
  for (const key of effect.keyframes ?? []) {
    if (!curvesByCue.has(key.cue)) curvesByCue.set(key.cue, {});
    const curves = curvesByCue.get(key.cue);
    (curves[key.property] ??= []).push(key);
  }

  for (const [cueIndex, definition] of variantCues(effect, variant).entries()) {
    const cue = resolveCueValues(definition, inputs);
    if (cue.visual === 'none' && cue.audio === 'none') continue;
    if (context.event && cue.when && cue.when !== 'any' && cue.when !== context.event) continue;
    if (context.material && cue.material && cue.material !== 'any' && cue.material !== context.material) continue;
    const facing = cue.facing === 'relative' && Number.isFinite(context.direction) ? context.direction : 0;
    const radians = facing * Math.PI / 180;
    const offsetX = (cue.offsetX ?? 0) * Math.cos(radians) - (cue.offsetY ?? 0) * Math.sin(radians);
    const offsetY = (cue.offsetX ?? 0) * Math.sin(radians) + (cue.offsetY ?? 0) * Math.cos(radians);
    const count = cue.count;
    const targets = pointsFor(cue, count, context, random);
    for (const [index, point] of targets.entries()) {
      const time = cue.at + index * cue.every;
      if (time >= length) break;
      if (events.length >= maxEvents) throw new RangeError('타임라인에 예약된 이벤트가 너무 많습니다.');
      events.push({
        ...cue,
        curves: curvesByCue.get(cue.name),
        id: `${cueIndex}:${index}`, name: cue.name || null, time,
        x: point.x + offsetX, y: point.y + offsetY, entity: point.id ?? null,
        anchorX: point.x, anchorY: point.y, follows: cue.target === 'attached', facingOffset: facing,
        fromX: (cue.target === 'nearest' ? targets[index - 1] ?? context.origin : point).x + offsetX,
        fromY: (cue.target === 'nearest' ? targets[index - 1] ?? context.origin : point).y + offsetY,
        visual: cue.visual, audio: cue.audio, size: cue.size, color: cue.color,
        gain: cue.gain / 100, pitch: cue.pitch, sample: cue.sample,
        opacity: cue.opacity / 100, lifetime: loop ? Math.min(length, cue.lifetime) : cue.lifetime,
        seed: Math.floor(random() * 4294967296),
      });
    }
  }

  events.sort((left, right) => left.time - right.time);
  return { duration: length, loop, width: context.width, height: context.height, events, impacts: effect.impacts ?? [] };
}

const easings = {
  linear: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) ** 2,
  smooth: (t) => t * t * (3 - 2 * t), step: () => 0,
};

export function valueAt(event, property, age, fallback = event[property]) {
  const keys = event.curves?.[property];
  if (!keys?.length) return fallback;
  const units = property === 'opacity' || property === 'gain' ? 0.01 : 1;
  let previous = { at: 0, value: (fallback ?? keys[0].value * units) / units };
  for (const key of keys) {
    if (age < key.at) {
      const ratio = Math.max(0, (age - previous.at) / (key.at - previous.at));
      return (previous.value + (key.value - previous.value) * easings[key.ease](ratio)) * units;
    }
    previous = key;
  }
  return previous.value * units;
}

export function impactAt(plan, milliseconds) {
  const time = playheadTime(plan, milliseconds);
  let frozen = time;
  let offsetX = 0;
  let offsetY = 0;
  for (const impact of plan.impacts ?? []) {
    const elapsed = time - impact.at;
    if (elapsed < 0) break;
    if (elapsed < impact.hold) frozen = Math.min(frozen, impact.at);
    const strength = impact.shake * Math.max(0, 1 - elapsed / 220);
    offsetX += Math.sin(elapsed * 0.16) * strength;
    offsetY += Math.cos(elapsed * 0.23) * strength * 0.45;
  }
  return { time: frozen, offsetX, offsetY };
}

export function playheadTime(plan, milliseconds) {
  if (milliseconds <= 0) return 0;
  return plan.loop ? milliseconds % plan.duration : Math.min(plan.duration, milliseconds);
}

export function visibleEvents(plan, milliseconds) {
  const time = playheadTime(plan, milliseconds);
  const result = [];
  const previousCycle = plan.loop;
  for (const event of plan.events) {
    if (event.visual === 'none') continue;
    const age = time - event.time;
    if (age >= 0 && age < event.lifetime) result.push({ event, age });
    if (previousCycle && age + plan.duration >= 0 && age + plan.duration < event.lifetime) {
      result.push({ event, age: age + plan.duration });
    }
  }
  return result;
}
