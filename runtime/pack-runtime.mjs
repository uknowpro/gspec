import { planRuntime, runtimeMarkers, serializeRuntime } from './runtime.mjs';
import { resolvePackAsset } from './pack.mjs';
import { choosePackSound } from './pack-audio.mjs';
import { eventSeed } from './game-event.mjs';
import { impactAt, visibilityAt } from './timeline.mjs';
import { roomCell, terrainRoom } from './rooms.mjs';

const timedInputs = ['motionSignals', 'flightContacts', 'flightTargets', 'fieldSignals', 'directorSignals'];

function instanceEvent(event, signal, at, stop) {
  const context = { ...event, ...signal?.data, ...(signal && { event: signal.name }) };
  for (const field of timedInputs) if (context[field]) {
    context[field] = context[field].filter((entry) => entry.at >= at && entry.at < stop)
      .map((entry) => ({ ...entry, at: entry.at - at }));
  }
  return context;
}

export function planPackSequence(pack, name, { scene, event, signals = [], bindings = {}, inputs, preset, makePayload, select, soundHistory = new Map(), seed = 1 } = {}) {
  const sequence = pack.sequences.get(name);
  if (!sequence) throw new RangeError('Unknown GSpec sequence: ' + name);
  if (!Array.isArray(signals) || signals.length > 256 || signals.some((signal) =>
    !signal || !/^[a-z][\w-]*$/i.test(signal.name ?? '') || !Number.isFinite(signal.at) || signal.at < 0)) {
    throw new TypeError('Invalid pack signal list.');
  }
  const ordered = signals.filter(({ at }) => at < sequence.length).sort((a, b) => a.at - b.at);
  const room = sequence.room;
  const tileset = room && pack.tilesets?.get(room.tileset);
  const world = tileset && terrainRoom(tileset, room.layout);
  const environment = world ? { ...scene, ...world } : scene;
  const resolved = new Map();
  const payloads = new Map();
  const instances = [];
  const trace = [];
  for (const step of sequence.plays) {
    let starts;
    if (step.on) starts = ordered.filter(({ name }) => name === step.on).map((signal) => ({ at: signal.at, signal }));
    else if (step.after) {
      const { step: parent, marker } = step.after;
      starts = resolved.get(parent).flatMap((entry) => entry.markers.filter(({ name }) => name === marker)
        .map(({ timeMs }) => ({ at: timeMs, signal: entry.signal, cell: entry.cell })));
    } else starts = [{ at: step.at, armedAt: 0 }];
    const realised = [];
    resolved.set(step.name, realised);
    for (const request of starts) {
      const at = request.at + step.offset;
      if (at < 0 || at >= sequence.length) continue;
      const coordinates = step.cell ?? request.signal?.data?.cell ?? request.cell;
      const cell = tileset && coordinates && roomCell(tileset, room.layout, coordinates);
      if (tileset && coordinates && !cell) continue;
      const material = request.signal?.data?.material ?? event?.material ?? cell?.material ?? environment?.material;
      if (step.material && step.material !== material) continue;
      const stop = (step.stop && ordered.find((signal) => signal.name === step.stop && signal.at >= (request.armedAt ?? request.at))?.at) ?? sequence.length;
      if (stop <= at) {
        trace.push({ step: step.name, at, status: 'cancelled' });
        continue;
      }
      const pool = pack.pools.get(step.asset);
      const take = pool && choosePackSound(pool, { material, speed: request.signal?.data?.impactSpeed ?? event?.impactSpeed ?? scene?.impactSpeed,
        seed: eventSeed(seed ^ Math.round(at), step.name), history: soundHistory });
      if (pool && !take) {
        trace.push({ step: step.name, at, status: 'no-matching-sound' });
        continue;
      }
      const asset = pack.assets.get(take?.asset ?? step.asset);
      const selection = select?.(asset, step, request) ?? resolvePackAsset(pack, asset.name, { inputs, preset, overrides: bindings });
      if (instances.length >= 256) throw new RangeError('A pack sequence supports up to 256 active instances.');
      if (!payloads.has(selection.asset.name)) {
        const payload = makePayload ? makePayload(selection.asset) : serializeRuntime(selection.asset.effect);
        payloads.set(selection.asset.name, payload);
      }
      const payload = payloads.get(selection.asset.name);
      const local = instanceEvent(event, request.signal, at, stop);
      if (cell) {
        const origin = { x: cell.x, y: cell.y };
        local.origin ??= origin;
        local.impact ??= origin;
        local.material ??= material;
      }
      const start = planRuntime(payload, {
        scene: environment, event: local, inputs: selection.inputs, variant: selection.variant,
      });
      const end = Math.min(stop, at + start.duration);
      const markers = runtimeMarkers(start, payload.spriteClips).filter(({ timeMs }) => at + timeMs < end)
        .map((marker) => ({ ...marker, timeMs: at + marker.timeMs, step: step.name }));
      const instance = { id: step.name + ':' + realised.length, step: step.name, asset: selection.asset.name, at, end, plan: start, payload, markers,
        gain: step.gain, tune: step.tune, ...(take && { take: take.name }) };
      instances.push(instance);
      realised.push({ ...instance, signal: request.signal, cell: coordinates });
      trace.push({ step: step.name, at, end, status: end === stop && end < at + start.duration ? 'stopped' : 'scheduled' });
    }
    if (!realised.length && !trace.some(({ step: key }) => key === step.name)) trace.push({ step: step.name, status: 'waiting' });
  }
  instances.sort((a, b) => a.at - b.at);
  const markers = instances.flatMap(({ markers }) => markers).sort((a, b) => a.timeMs - b.timeMs);
  const parameterBindings = instances.flatMap((instance) => (instance.plan.parameterBindings ?? [])
    .map((binding) => ({ ...binding, asset: instance.asset, step: instance.step, startMs: instance.at })));
  return { name, duration: sequence.length, instances, markers, trace, parameterBindings, buses: pack.buses, voiceLimit: sequence.voiceLimit,
    ...(room && { room, world }),
    visualLimit: sequence.visualLimit, particleLimit: sequence.particleLimit };
}

export function sequenceVisibility(sequence, time) {
  const groups = [];
  const ranked = [];
  let total = 0;
  let omittedParticles = 0;
  for (const instance of sequence.instances) {
    if (time < instance.at || time >= instance.end) continue;
    const { plan } = instance;
    const local = time - instance.at;
    const impact = impactAt(plan, local);
    const stats = visibilityAt(plan, impact.time, plan.camera, local, undefined, { countParticles: true });
    total += stats.total;
    omittedParticles += stats.omittedParticles ?? 0;
    const group = { instance, visibility: { visible: [], total: stats.total, particles: 0, omittedParticles: 0 } };
    groups.push(group);
    const order = ranked.length;
    ranked.push(...stats.visible.map((item, index) => ({ group, item, order: order + index })));
  }
  ranked.sort((a, b) => (b.item.event.priority ?? 0) - (a.item.event.priority ?? 0) || b.order - a.order);
  let remaining = sequence.particleLimit ?? Infinity;
  let particles = 0;
  const chosen = [];
  for (const [index, entry] of ranked.entries()) {
    const { item, group } = entry;
    const { event, particlePoints } = item;
    const count = event.visual === 'particles' ? particlePoints?.length ?? event.amount ?? 17 : 0;
    const allowed = index >= (sequence.visualLimit ?? Infinity) ? 0 : Math.min(count, remaining);
    group.visibility.particles += allowed;
    group.visibility.omittedParticles += count - allowed;
    particles += allowed;
    omittedParticles += count - allowed;
    remaining -= allowed;
    if (index >= (sequence.visualLimit ?? Infinity) || count && !allowed) continue;
    if (allowed < count) entry.item = particlePoints ? { ...item, particlePoints: particlePoints.slice(0, allowed) }
      : { ...item, event: { ...event, amount: allowed } };
    chosen.push(entry);
  }
  for (const { group, item } of chosen.sort((a, b) => a.order - b.order)) group.visibility.visible.push(item);
  return { groups, particles, omittedParticles, total, active: chosen.length };
}
