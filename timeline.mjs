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
  const { origin, target, terrain, entities, width, height } = scene;
  switch (cue.target) {
    case 'nearest':
      return entities.filter((entity) => distance(origin, entity) <= cue.spread)
        .sort((left, right) => distance(origin, left) - distance(origin, right) || (left.id < right.id ? -1 : 1))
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
    case 'screen':
      return Array(count).fill({ x: width / 2, y: height / 2 });
    default:
      return Array(count).fill(origin);
  }
}

export function planTimeline(effect, scene = {}, values = {}) {
  const context = { width: 360, height: 200, origin: { x: 180, y: 122 }, terrain: [], entities: [], ...scene };
  const random = seededRandom(effect.timeline.seed);
  const inputs = Object.fromEntries(Object.entries(effect.inputs).map(([name, input]) => {
    const value = Number.isFinite(values[name]) ? values[name] : input.default;
    return [name, Math.max(input.min, Math.min(value, input.max))];
  }));
  const events = [];
  const { length, loop } = effect.timeline;

  for (const [cueIndex, cue] of effect.cues.entries()) {
    const value = typeof cue.count === 'number' ? cue.count : inputs[cue.count.slice(1)];
    const count = Math.max(0, Math.min(500, Math.floor(value)));
    const targets = pointsFor(cue, count, context, random);
    for (const [index, point] of targets.entries()) {
      const time = cue.at + index * cue.every;
      if (time >= length) break;
      if (events.length >= maxEvents) throw new RangeError('타임라인에 예약된 이벤트가 너무 많습니다.');
      events.push({
        id: `${cueIndex}:${index}`, name: cue.name || null, time,
        x: point.x, y: point.y, entity: point.id ?? null,
        visual: cue.visual, audio: cue.audio, size: cue.size, color: cue.color,
        opacity: cue.opacity / 100, lifetime: loop ? Math.min(length, cue.lifetime) : cue.lifetime,
        seed: Math.floor(random() * 4294967296),
      });
    }
  }

  events.sort((left, right) => left.time - right.time);
  return { duration: length, loop, width: context.width, height: context.height, events };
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

export function drawTimelineTargets(canvas, plan, milliseconds) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
  for (const { event, age } of visibleEvents(plan, milliseconds)) {
    const progress = age / event.lifetime;
    context.globalAlpha = (1 - progress) * event.opacity;
    context.strokeStyle = event.color;
    context.lineWidth = 1.25;
    context.beginPath();
    context.ellipse(event.x, event.y, event.size * (0.4 + progress), event.size * (0.2 + progress * 0.4), 0, 0, Math.PI * 2);
    context.stroke();
  }
  context.globalAlpha = 1;
}
