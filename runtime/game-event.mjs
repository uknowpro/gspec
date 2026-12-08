import { normalizeAreaShape } from './area-shapes.mjs';
import { surfaceStates } from './sound-materials.mjs';
import { soundRooms } from './sound-space.mjs';

const id = /^[a-zA-Z0-9][\w.-]{0,63}$/;
export const contactKinds = ['impact', 'bounce', 'slide', 'break'];
export const flightContactKinds = ['impact', 'bounce', 'pierce'];
export const attackOutcomes = ['miss', 'hit', 'block', 'parry', 'immune'];
export const attackPhases = ['prepare', 'release', 'contact', 'recovery', 'cancel'];
export const beamContactKinds = ['pass', 'reflect', 'stop'];
export const domainCrossingKinds = ['enter', 'exit', 'listener-enter', 'listener-exit'];
export const spatialContactKinds = ['impact', 'bounce', 'settle'];
const musicBoundaries = ['beat', 'bar', 'end'];
export const gameParameters = ['strength', 'impactSpeed', 'motionSpeed', 'stressRatio', 'friction', 'comboIndex', 'urgency', 'progress', 'timeOfDay'];

export function boardPositions(board) {
  const origin = eventPoint(board.origin, 'board origin');
  if (!Number.isFinite(board.cellSize) || board.cellSize <= 0 || board.cellSize > 2048) throw new TypeError('Invalid board cell size.');
  function position(cell) {
    if (!Array.isArray(cell) || cell.length !== 2 || !cell.every((value) => Number.isInteger(value) && Math.abs(value) <= 1000)) {
      throw new TypeError('Invalid board coordinate.');
    }
    return { x: origin.x + cell[0] * board.cellSize, y: origin.y + cell[1] * board.cellSize };
  }
  const line = board.winningLine ?? [];
  if (!Array.isArray(line) || line.length > 128) throw new TypeError('Invalid winning line.');
  return { boardCell: board.cell ? position(board.cell) : undefined, boardLine: line.map(position) };
}

function eventPoint(value, label) {
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)
    || Math.abs(value.x) > 1e6 || Math.abs(value.y) > 1e6) throw new TypeError(`Invalid game event ${label}.`);
  return { x: value.x, y: value.y, ...(typeof value.id === 'string' && id.test(value.id) && { id: value.id }) };
}

function eventRectangle(value, label) {
  const { x, y } = eventPoint(value, label);
  const { width, height } = value;
  if (![width, height].every((size) => Number.isFinite(size) && size > 0 && size <= 1e6)) {
    throw new TypeError(`Invalid game event ${label} size.`);
  }
  return { x, y, width, height };
}

function eventNormal(value) {
  const { x, y } = eventPoint(value, 'surface normal');
  const length = Math.hypot(x, y);
  if (!length) throw new TypeError('A surface normal must have a direction.');
  return { x: x / length, y: y / length };
}

function worldNormal(value) {
  const { x, y } = eventPoint(value, '3D contact normal');
  const z = value.z;
  const length = Math.hypot(x, y, z);
  if (!Number.isFinite(length) || length <= 0) throw new TypeError('Invalid 3D contact normal.');
  return { x: x / length, y: y / length, z: z / length };
}

function attackEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid attack event.');
  const {
    start = 0, release, recovery, end = 120000, stop, stopReason = 'cancel',
    fullCharge = 500, minTargetInterval = 0, impactWindow = 180, maxConcurrent = 16, contacts = [],
  } = value;
  const time = (at) => Number.isFinite(at) && at >= 0 && at <= 120000;
  if (![start, release, recovery, end].every(time) || start >= release || release >= recovery || recovery >= end ||
    (stop != null && (!time(stop) || stop < start || stop > end)) || !['cancel', 'hit', 'defeat'].includes(stopReason) ||
    ![fullCharge, impactWindow].every((next) => time(next) && next > 0) || !time(minTargetInterval) ||
    !Number.isInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 64 || !Array.isArray(contacts) || contacts.length > 128) {
    throw new TypeError('Invalid attack timing or contact budget.');
  }
  const normalized = contacts.map((contact) => {
    const { at, outcome, target, point, normal, speed, area, before, after, displacementTime } = contact ?? {};
    if (!time(at) || at < release || at >= recovery || !attackOutcomes.includes(outcome) ||
      (target != null && (typeof target !== 'string' || !id.test(target))) ||
      (speed != null && (!Number.isFinite(speed) || speed < 0 || speed > 20000)) ||
      (area != null && (!Number.isFinite(area) || area <= 0 || area > 1e6)) ||
      (after != null && (!before || !time(displacementTime) || displacementTime <= 0))) {
      throw new TypeError('Invalid attack contact.');
    }
    return { at, outcome, point: eventPoint(point, 'attack contact point'),
      ...(target && { target }), ...(normal && { normal: eventNormal(normal) }),
      ...(speed != null && { speed }), ...(area != null && { area }),
      ...(before && { before: eventPoint(before, 'target before contact') }),
      ...(after && { after: eventPoint(after, 'target after contact'), displacementTime }) };
  }).sort((a, b) => a.at - b.at);
  return { start, release, recovery, end, ...(stop != null && { stop, stopReason }),
    fullCharge, minTargetInterval, impactWindow, maxConcurrent, contacts: normalized };
}

function timeTrack(keys, maximum, what, read) {
  if (!Array.isArray(keys) || !keys.length || keys.length > maximum) throw new TypeError(`Invalid ${what} track.`);
  let previous = -1;
  return keys.map((key) => {
    const at = key?.at;
    if (!Number.isFinite(at) || at < 0 || at > 120000 || at <= previous) throw new TypeError(`Invalid ${what} time.`);
    previous = at;
    return { ...read(key), at };
  });
}

function beamDuelEvent(duel) {
  const { left, right, start, stop, fade = 150, samples } = duel ?? {};
  if (![start, stop, fade].every(Number.isFinite) || start < 0 || stop <= start || stop > 120000 || fade < 0 || fade > 2000) {
    throw new TypeError('Invalid beam duel timing.');
  }
  const keys = timeTrack(samples, 128, 'beam duel', ({ leftPower, rightPower, point, at }) => {
    if (at < start || at > stop || ![leftPower, rightPower].every((power) => Number.isFinite(power) && power >= 0 && power <= 100)) {
      throw new TypeError('Invalid beam duel power sample.');
    }
    return { leftPower, rightPower, ...(point && { point: eventPoint(point, 'beam duel contact') }) };
  });
  return { left: eventPoint(left, 'left emitter'), right: eventPoint(right, 'right emitter'), start, stop, fade, samples: keys };
}

function domainEvents(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new TypeError('Invalid domains.');
  const entries = Object.entries(source);
  if (entries.length > 24) throw new TypeError('Too many domains.');
  return Object.fromEntries(entries.map(([name, definition]) => {
    const { space = 'world', anchor, priority = 0, blend = 'normal', linked = false, links = [], frames } = definition ?? {};
    if (!id.test(name) || !['world', 'actor', 'screen'].includes(space) || (space === 'actor' && (typeof anchor !== 'string' || !id.test(anchor))) ||
      !Number.isInteger(priority) || Math.abs(priority) > 100 || !['normal', 'replace', 'add'].includes(blend) ||
      typeof linked !== 'boolean' || !Array.isArray(links) || links.length > 12 || links.some((next) => !Object.hasOwn(source, next))) {
      throw new TypeError('Invalid domain placement or links: ' + name);
    }
    const shapesByID = new Map();
    const track = timeTrack(frames, 16, 'domain shape', ({ shapes }) => {
      if (!Array.isArray(shapes) || shapes.length > 16) throw new TypeError('Invalid domain shapes.');
      const ids = new Set();
      return { shapes: shapes.map((value, index) => {
        const shapeId = value?.id ?? String(index);
        if (typeof shapeId !== 'string' || !id.test(shapeId) || ids.has(shapeId)) throw new TypeError('Invalid domain shape ID.');
        ids.add(shapeId);
        const normalized = normalizeAreaShape(value, name, eventPoint, eventRectangle);
        const type = normalized.type ?? 'rect';
        const signature = `${type}:${normalized.points?.length ?? 0}`;
        if (shapesByID.has(shapeId) && shapesByID.get(shapeId) !== signature) {
          throw new TypeError('Keep a domain shape type and polygon vertex count across each shape ID.');
        }
        shapesByID.set(shapeId, signature);
        return { ...normalized, type, id: shapeId };
      }) };
    });
    return [name, { space, ...(anchor && { anchor }), priority, blend, linked, links, frames: track }];
  }));
}

export function sceneFromGameEvent(event, scene = {}) {
  if (event == null) return scene;
  if (typeof event !== 'object' || Array.isArray(event)) throw new TypeError('Expected a game event object.');
  const result = { ...scene };
  if (event.cameraView != null) {
    if (typeof event.cameraView !== 'string' || !id.test(event.cameraView)) throw new TypeError('Invalid camera view.');
    result.cameraView = event.cameraView;
  }
  if (event.cameraCancels != null) {
    if (!Array.isArray(event.cameraCancels) || event.cameraCancels.length > 32) throw new TypeError('Invalid camera cancellations.');
    result.cameraCancels = event.cameraCancels.map((entry) => {
      const { at, returnMs = 220, view } = entry ?? {};
      if (!Number.isFinite(at) || at < 0 || at > 120000 || !Number.isFinite(returnMs) || returnMs < 0 || returnMs > 5000 ||
        (view != null && (typeof view !== 'string' || !id.test(view)))) throw new TypeError('Invalid camera cancellation.');
      return { at, returnMs, ...(view && { view }) };
    }).sort((a, b) => a.at - b.at);
  }
  if (event.projection != null) {
    const { mode = 'parallel', horizon, focalLength = 260, depthSlope = 0.35, heightScale = 1, yaw = 0,
      heightUnit = 'px', pixelsPerUnit = 100 } = event.projection;
    if (!['parallel', 'perspective'].includes(mode) || !['px', 'unit'].includes(heightUnit) ||
      ![focalLength, heightScale, pixelsPerUnit].every((value) => Number.isFinite(value) && value >= 0.01 && value <= 4096) ||
      ![depthSlope, yaw].every((value) => Number.isFinite(value) && Math.abs(value) <= 360) ||
      (horizon != null && (!Number.isFinite(horizon) || Math.abs(horizon) > 4096))) throw new TypeError('Invalid 2.5D projection.');
    result.projection = { mode, horizon, focalLength, depthSlope, heightScale, yaw, heightUnit, pixelsPerUnit };
  }
  if (event.spaceTracks != null) {
    const entries = Object.entries(event.spaceTracks);
    if (entries.length > 64 || entries.some(([name]) => !id.test(name))) throw new TypeError('Invalid 2.5D tracks.');
    result.spaceTracks = Object.fromEntries(entries.map(([name, keys]) => [name, timeTrack(keys, 256, '2.5D ' + name, (key) => {
      const { depth = 0, height = 0, angle = 0 } = key;
      if (![depth, height, angle].every((value) => Number.isFinite(value) && Math.abs(value) <= 20000) || height < 0) {
        throw new TypeError('Invalid depth, height, or angle.');
      }
      return { ...eventPoint(key, '2.5D track point'), depth, height, angle };
    })]));
  }
  if (event.spatialContacts != null) {
    if (!Array.isArray(event.spatialContacts) || event.spatialContacts.length > 128) throw new TypeError('Invalid 2.5D contacts.');
    result.spatialContacts = event.spatialContacts.map((contact) => {
      const { track, at, kind, point, normal } = contact ?? {};
      if (typeof track !== 'string' || !id.test(track) || !Number.isFinite(at) || at < 0 || at > 120000 ||
        !spatialContactKinds.includes(kind)) throw new TypeError('Invalid 2.5D contact.');
      return { track, at, kind, point: eventPoint(point, '2.5D contact point'), ...(normal && { normal: worldNormal(normal) }) };
    }).sort((a, b) => a.at - b.at);
  }
  if (event.surfaceNormal3D != null) result.surfaceNormal3D = worldNormal(event.surfaceNormal3D);
  if (event.depthActors != null) {
    if (!Array.isArray(event.depthActors) || event.depthActors.length > 24) throw new TypeError('Invalid 2.5D actors.');
    result.depthActors = event.depthActors.map((actor) => {
      const { depth, outline = '#BCD8EA', silhouette = false, hull } = actor ?? {};
      if (!Number.isFinite(depth) || Math.abs(depth) > 20000 || !/^#[0-9a-f]{6}$/i.test(outline) || typeof silhouette !== 'boolean') {
        throw new TypeError('Invalid 2.5D actor depth or outline.');
      }
      if (hull != null && (!Array.isArray(hull) || hull.length < 3 || hull.length > 32 ||
        hull.some((point) => !Array.isArray(point) || point.length !== 2 || !point.every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 1)))) {
        throw new TypeError('A 2.5D actor hull needs 3 to 32 normalized points.');
      }
      return { ...eventRectangle(actor, '2.5D actor'), depth, outline, silhouette, ...(hull && { hull }) };
    });
  }
  if (event.entities != null) {
    if (!Array.isArray(event.entities) || event.entities.length > 256) throw new TypeError('Invalid game event entities.');
    const used = new Set();
    result.entities = event.entities.map((entity) => {
      const point = eventPoint(entity, 'entity');
      if (!point.id || used.has(point.id) || (entity.active != null && typeof entity.active !== 'boolean')) {
        throw new TypeError('Invalid entity ID or activity.');
      }
      used.add(point.id);
      return { ...point, active: entity.active ?? true };
    });
  }
  if (event.chain != null) {
    const { rule, range, order = [], branches = 1 } = event.chain;
    if ((rule != null && !['nearest', 'farthest', 'sequence'].includes(rule)) ||
      (range != null && (!Number.isFinite(range) || range < 1 || range > 4096)) ||
      !Array.isArray(order) || order.length > 128 || !order.every((name) => typeof name === 'string' && id.test(name)) ||
      new Set(order).size !== order.length || !Number.isInteger(branches) || branches < 1 || branches > 4) {
      throw new TypeError('Invalid game event chain routing.');
    }
    result.chain = { rule, range, order, branches };
  }
  if (event.elementContacts != null) {
    if (!Array.isArray(event.elementContacts) || event.elementContacts.length > 128) throw new TypeError('Invalid element contacts.');
    result.elementContacts = event.elementContacts.map((entry) => {
      const { at, reaction, point, normal, target } = entry ?? {};
      if (!Number.isFinite(at) || at < 0 || at > 120000 || typeof reaction !== 'string' || !id.test(reaction) ||
        (target != null && (typeof target !== 'string' || !id.test(target)))) throw new TypeError('Invalid element contact.');
      return { at, reaction, point: eventPoint(point, 'element contact'), ...(normal && { normal: eventNormal(normal) }),
        ...(target && { target }) };
    }).sort((a, b) => a.at - b.at);
  }
  if (event.particleSurfaces != null) {
    if (!Array.isArray(event.particleSurfaces) || event.particleSurfaces.length > 64) throw new TypeError('Invalid particle surfaces.');
    const used = new Set();
    result.particleSurfaces = event.particleSurfaces.map((surface) => {
      const point = eventPoint(surface, 'particle surface');
      const { name, length, depth = 3, angle = 0, bounce, friction, material, response, track } = surface;
      if (typeof name !== 'string' || !id.test(name) || used.has(name) ||
        ![length, depth].every((span) => Number.isFinite(span) && span > 0 && span <= 4096) ||
        !Number.isFinite(angle) || Math.abs(angle) > 3600 ||
        [bounce, friction].some((value) => value != null && (!Number.isFinite(value) || value < 0 || value > 1)) ||
        (material != null && (typeof material !== 'string' || !id.test(material))) ||
        (response != null && !['bounce', 'slide', 'stick', 'vanish'].includes(response))) throw new TypeError('Invalid particle surface.');
      used.add(name);
      const keys = track == null ? undefined : timeTrack(track, 96, 'particle surface', (key) => {
        if (key.angle != null && (!Number.isFinite(key.angle) || Math.abs(key.angle) > 3600)) throw new TypeError('Invalid particle surface angle.');
        return { ...eventPoint(key, 'particle surface pose'), angle: key.angle ?? angle };
      });
      return { ...point, name, length, depth, angle, bounce, friction, material, response, ...(keys && { track: keys }) };
    });
  }
  if (event.particleForces != null) {
    if (!Array.isArray(event.particleForces) || event.particleForces.length > 32) throw new TypeError('Invalid particle forces.');
    result.particleForces = event.particleForces.map((value) => {
      if (value?.kind === 'wind') {
        const box = eventRectangle(value, 'particle wind');
        const force = eventPoint(value.force, 'particle wind force');
        const { fade = 0 } = value;
        if (!Number.isFinite(fade) || fade < 0 || Math.hypot(force.x, force.y) > 12000) throw new TypeError('Invalid particle wind.');
        return { ...box, kind: 'wind', force, fade };
      }
      const point = eventPoint(value, 'particle field');
      const { kind, strength, radius } = value;
      if (kind !== 'radial' || !Number.isFinite(radius) || radius <= 0 || radius > 4096 ||
        !Number.isFinite(strength) || Math.abs(strength) > 12000) throw new TypeError('Invalid particle field.');
      return { ...point, kind, strength, radius };
    });
  }
  if (event.attack != null) result.attack = attackEvent(event.attack);
  if (event.beamDuel != null) result.beamDuel = beamDuelEvent(event.beamDuel);
  if (event.domains != null) result.domains = domainEvents(event.domains);
  if (event.domainRoutes != null) {
    if (!Array.isArray(event.domainRoutes) || event.domainRoutes.length > 12) throw new TypeError('Invalid domain routes.');
    result.domainRoutes = event.domainRoutes.map(({ entry, at, step }) => {
      if (typeof entry !== 'string' || !Object.hasOwn(result.domains ?? {}, entry) ||
        !Number.isFinite(at) || at < 0 || at > 120000 || !Number.isFinite(step) || step < 0 || step > 10000) {
        throw new TypeError('Invalid domain route timing.');
      }
      return { entry, at, step };
    });
  }
  if (event.domainPaths != null) {
    if (!Array.isArray(event.domainPaths) || event.domainPaths.length > 16) throw new TypeError('Invalid domain paths.');
    result.domainPaths = event.domainPaths.map(({ name, domain, points, subject = 'projectile' }) => {
      if (typeof name !== 'string' || !id.test(name) || !Object.hasOwn(result.domains ?? {}, domain) ||
        !['projectile', 'listener'].includes(subject)) throw new TypeError('Invalid domain path target.');
      return { name, domain, subject, points: timeTrack(points, 48, 'domain path', (key) => eventPoint(key, 'domain path point')) };
    });
  }
  if (event.anchorTracks != null) {
    const entries = Object.entries(event.anchorTracks);
    if (entries.length > 64 || entries.some(([name]) => !id.test(name))) throw new TypeError('Invalid anchor tracks.');
    result.anchorTracks = Object.fromEntries(entries.map(([name, keys]) =>
      [name, timeTrack(keys, 256, 'anchor ' + name, (key) => eventPoint(key, 'anchor ' + name))]));
  }
  if (event.beamHits != null) {
    if (!Array.isArray(event.beamHits) || event.beamHits.length > 128) throw new TypeError('Invalid beam hits.');
    result.beamHits = event.beamHits.map(({ name, at, kind, point, normal } = {}) => {
      if (!id.test(name ?? '') || !Number.isFinite(at) || at < 0 || at > 120000 || !beamContactKinds.includes(kind)) {
        throw new TypeError('Invalid beam hit.');
      }
      return { name, at, kind, point: eventPoint(point, 'beam hit point'), ...(normal && { normal: eventNormal(normal) }) };
    }).sort((a, b) => a.at - b.at);
    if (new Set(result.beamHits.map(({ name }) => name)).size !== result.beamHits.length) throw new TypeError('Duplicate beam hit name.');
  }
  if (event.motionSignals != null) {
    if (!Array.isArray(event.motionSignals) || event.motionSignals.length > 256) throw new TypeError('Invalid motion signal list.');
    result.motionSignals = event.motionSignals.map((signal) => {
      if (!signal || typeof signal.event !== 'string' || !id.test(signal.event) || !Number.isFinite(signal.at) || signal.at < 0
        || (signal.speed != null && (!Number.isFinite(signal.speed) || signal.speed < 0))) throw new TypeError('Invalid motion signal.');
      return { event: signal.event, at: signal.at, ...(signal.speed != null && { speed: signal.speed }) };
    });
  }
  if (event.rootMotion != null) {
    if (!['authored', 'inPlace'].includes(event.rootMotion)) throw new TypeError('Invalid root motion mode.');
    result.rootMotion = event.rootMotion;
  }
  for (const name of ['event', 'material', 'sourceId', 'castId', 'speaker', 'sceneId', 'outfit']) {
    if (event[name] == null) continue;
    if (typeof event[name] !== 'string' || !id.test(event[name])) throw new TypeError(`Invalid game event ${name}.`);
    result[name] = event[name];
  }
  if (event.surfaceState != null) {
    if (!surfaceStates.includes(event.surfaceState)) throw new TypeError('Invalid game event surface state.');
    result.surfaceState = event.surfaceState;
  }
  if (event.audioSpace != null) {
    if (!soundRooms.includes(event.audioSpace)) throw new TypeError('Invalid game event audio space.');
    result.audioSpace = event.audioSpace;
  }
  if (event.locale != null) {
    if (typeof event.locale !== 'string' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(event.locale) || event.locale.length > 35) {
      throw new TypeError('Invalid audio locale.');
    }
    result.locale = event.locale.toLowerCase();
  }
  if (event.ambience != null) {
    const ambience = event.ambience;
    if (typeof ambience !== 'object' || Array.isArray(ambience)) throw new TypeError('Invalid game event ambience.');
    const { elapsedMs = 0, activity = 50, rate = 1, paused = false, releaseAtMs } = ambience;
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > 1e12 || !Number.isFinite(activity) || activity < 0 || activity > 100 ||
      !Number.isFinite(rate) || rate < 0.125 || rate > 4 || typeof paused !== 'boolean' ||
      releaseAtMs != null && (!Number.isFinite(releaseAtMs) || releaseAtMs < 0 || releaseAtMs > 120000)) {
      throw new TypeError('Invalid game event ambience clock or activity.');
    }
    result.ambience = { elapsedMs, activity, rate, paused, ...(releaseAtMs != null && { releaseAtMs }) };
  }
  if (event.musicChanges != null) {
    if (!Array.isArray(event.musicChanges) || event.musicChanges.length > 96) throw new TypeError('Invalid music change list.');
    result.musicChanges = event.musicChanges.map((change) => {
      const { at, state, quantize = 'bar' } = change ?? {};
      if (!Number.isFinite(at) || at < 0 || at > 120000 || typeof state !== 'string' || !id.test(state) || !musicBoundaries.includes(quantize)) {
        throw new TypeError('Invalid music change time, state, or boundary.');
      }
      return { at, state, quantize };
    }).sort((a, b) => a.at - b.at);
  }
  if (event.equipment != null) {
    if (typeof event.equipment !== 'object' || Array.isArray(event.equipment)) throw new TypeError('Invalid actor equipment.');
    const entries = Object.entries(event.equipment);
    if (entries.length > 32 || entries.some(([slot, name]) => !id.test(slot) ||
        !(name === null || typeof name === 'string' && id.test(name)))) {
      throw new TypeError('Expected actor equipment slot and item names.');
    }
    result.equipment = Object.fromEntries(entries);
  }
  if (event.swatches != null) {
    if (typeof event.swatches !== 'object' || Array.isArray(event.swatches)) throw new TypeError('Invalid actor swatches.');
    const entries = Object.entries(event.swatches);
    if (entries.length > 24 || entries.some(([name, hex]) => !id.test(name) || !/^#[\da-f]{6}$/i.test(hex))) {
      throw new TypeError('Expected named actor RGB swatches.');
    }
    result.swatches = Object.fromEntries(entries);
  }
  for (const name of ['origin', 'impact', 'target', 'camera', 'listener']) if (event[name] != null) result[name] = eventPoint(event[name], name);
  if (event.flightContacts != null) {
    if (!Array.isArray(event.flightContacts) || event.flightContacts.length > 64) throw new TypeError('Invalid flight contacts.');
    result.flightContacts = event.flightContacts.map((entry) => {
      if (!entry || !Number.isFinite(entry.at) || entry.at < 0 || !flightContactKinds.includes(entry.kind) ||
          (entry.kind === 'bounce' && !entry.normal) || ['branch', 'material'].some((key) =>
            entry[key] != null && (typeof entry[key] !== 'string' || !id.test(entry[key])))) throw new TypeError('Invalid flight contact.');
      return { at: entry.at, point: eventPoint(entry.point, 'flight contact'), kind: entry.kind,
        ...(entry.normal && { normal: eventNormal(entry.normal) }), ...(entry.branch && { branch: entry.branch }),
        ...(entry.material && { material: entry.material }) };
    }).sort((a, b) => a.at - b.at);
    const keys = result.flightContacts.map(({ branch, at }) => `${branch ?? ''}:${at}`);
    if (new Set(keys).size !== keys.length) {
      throw new TypeError('Flight contact times must be distinct per track.');
    }
  }
  for (const [field, maximum] of [['flightTargets', 64], ['flightRegions', 32], ['flightObstacles', 128]]) {
    if (event[field] == null) continue;
    if (!Array.isArray(event[field]) || event[field].length > maximum) throw new TypeError(`Invalid game event ${field}.`);
    result[field] = event[field].map((entry) => {
      if (field === 'flightTargets') {
        if (!Number.isFinite(entry?.at) || entry.at < 0) throw new TypeError('Invalid flight target time.');
        return { at: entry.at, point: eventPoint(entry.point, 'flight target') };
      }
      const rectangle = eventRectangle(entry, field);
      if (field === 'flightRegions') return { ...rectangle, force: eventPoint(entry.force, 'flight force') };
      const { kind = 'impact', material } = entry;
      if (!flightContactKinds.includes(kind) || material != null && (typeof material !== 'string' || !id.test(material))) {
        throw new TypeError('Invalid flight obstacle response.');
      }
      return { ...rectangle, kind, ...(material && { material }) };
    });
    if (field === 'flightTargets') result[field].sort((a, b) => a.at - b.at);
  }
  if (event.bounceMaterials != null) {
    const profiles = Object.entries(event.bounceMaterials);
    if (profiles.length > 32 || profiles.some(([name, profile]) => !id.test(name) || !profile ||
      !Number.isFinite(profile.restitution) || profile.restitution < 0 || profile.restitution > 2 ||
      profile.deflection != null && (!Number.isFinite(profile.deflection) || Math.abs(profile.deflection) > 90))) {
      throw new TypeError('Invalid bounce material profile.');
    }
    result.bounceMaterials = Object.fromEntries(profiles.map(([name, { restitution, deflection }]) => [name, { restitution, deflection }]));
  }
  if (event.worldBounds != null) result.worldBounds = eventRectangle(event.worldBounds, 'world bounds');
  if (event.weatherSurfaces != null) {
    if (!Array.isArray(event.weatherSurfaces) || event.weatherSurfaces.length > 64) throw new TypeError('Invalid weather surfaces.');
    result.weatherSurfaces = event.weatherSurfaces.map((surface) => {
      const bounds = eventRectangle(surface, 'weather surface');
      if (!['ground', 'roof', 'ledge', 'water'].includes(surface.kind)) throw new TypeError('Unknown weather surface kind.');
      return { ...bounds, kind: surface.kind };
    });
  }
  for (const key of ['beamObstacles', 'audioObstacles']) {
    if (event[key] == null) continue;
    if (!Array.isArray(event[key]) || event[key].length > 128) throw new TypeError(`Invalid ${key}.`);
    result[key] = event[key].map((rectangle) => {
      const bounds = eventRectangle(rectangle, key);
      if (key === 'beamObstacles') {
        if (rectangle.material != null && (typeof rectangle.material !== 'string' || !id.test(rectangle.material))) {
          throw new TypeError('Invalid beam obstacle material.');
        }
        const track = rectangle.track == null ? undefined : timeTrack(rectangle.track, 128, 'beam obstacle',
          (key) => eventPoint(key, 'beam obstacle position'));
        return { ...bounds, ...(rectangle.material != null && { material: rectangle.material }), ...(track && { track }) };
      }
      if (key === 'audioObstacles') for (const field of ['openness', 'transmission']) {
        if (rectangle[field] == null) continue;
        const value = rectangle[field];
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new TypeError(`Invalid audio obstacle ${field}.`);
        bounds[field] = value;
      }
      if (key === 'audioObstacles' && rectangle.track != null) {
        bounds.track = timeTrack(rectangle.track, 128, 'audio obstacle', (frame) => {
          const result = { ...eventRectangle({ ...bounds, ...frame }, 'audio obstacle position'),
            openness: frame.openness ?? bounds.openness ?? 0, transmission: frame.transmission ?? bounds.transmission ?? 0 };
          if (![result.openness, result.transmission].every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) {
            throw new TypeError('Invalid tracked audio transmission.');
          }
          return result;
        });
      }
      return bounds;
    });
  }
  if (event.effectAreas != null) {
    const entries = Object.entries(event.effectAreas);
    if (entries.length > 32 || entries.some(([name, rectangles]) => !id.test(name) || !Array.isArray(rectangles) || rectangles.length > 32)) {
      throw new TypeError('Invalid included or excluded area.');
    }
    result.effectAreas = Object.fromEntries(entries.map(([name, shapes]) => [name,
      shapes.map((shape) => normalizeAreaShape(shape, name, eventPoint, eventRectangle))]));
  }
  for (const key of ['fieldSignals', 'directorSignals']) {
    if (event[key] == null) continue;
    if (!Array.isArray(event[key]) || event[key].length > 128 || event[key].some((signal) =>
      !signal || typeof signal.name !== 'string' || !id.test(signal.name) || !Number.isFinite(signal.at) || signal.at < 0)) {
      throw new TypeError('Invalid ' + key + '.');
    }
    result[key] = event[key].map(({ name, at }) => ({ name, at })).sort((a, b) => a.at - b.at);
  }
  if (event.tileResponses != null) {
    const entries = Object.entries(event.tileResponses);
    if (entries.length > 24 || entries.some(([name, response]) => {
      if (!id.test(name) || !response) return true;
      const { delay = 0, gain = 1, life = 1, color = '#FFFFFF', amount = 1, speed = 1 } = response;
      return !Number.isFinite(delay) || delay < 0 || delay > 10000 || !Number.isFinite(gain) || gain < 0 || gain > 4 ||
        !Number.isFinite(life) || life < 0.05 || life > 4 || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) ||
        [amount, speed].some((scale) => !Number.isFinite(scale) || scale < 0 || scale > 4);
    })) throw new TypeError('Invalid tile responses.');
    result.tileResponses = Object.fromEntries(entries.map(([name, { delay, gain, life, color, amount, speed }]) =>
      [name, { delay, gain, life, color, amount, speed }]));
  }
  if (event.occluders != null) {
    if (!Array.isArray(event.occluders) || event.occluders.length > 128) throw new TypeError('Invalid scene occluder list.');
    result.occluders = event.occluders.map((entry) => {
      const rectangle = eventRectangle(entry, 'occluder');
      const { layer = 1, parallax = 100 } = entry;
      if (!Number.isInteger(layer) || Math.abs(layer) > 100 || !Number.isFinite(parallax) || parallax < 0 || parallax > 200) {
        throw new TypeError('Invalid scene occluder layer or parallax.');
      }
      return { ...rectangle, layer, parallax };
    });
  }
  for (const name of ['direction', ...gameParameters]) {
    if (event[name] == null) continue;
    if (!Number.isFinite(event[name]) || name === 'motionSpeed' && event[name] < 0) throw new TypeError(`Invalid game event ${name}.`);
    result[name] = name === 'direction' ? ((event[name] % 360) + 360) % 360 : event[name];
  }
  if (event.contact != null) {
    if (!contactKinds.includes(event.contact)) throw new TypeError('Invalid game event contact.');
    result.contact = event.contact;
  }
  if (event.surfaceNormal != null) {
    result.surfaceNormal = eventNormal(event.surfaceNormal);
  }
  if (event.anchors != null) {
    const entries = Object.entries(event.anchors);
    if (entries.length > 128 || entries.some(([name]) => !id.test(name))) throw new TypeError('Invalid game event anchors.');
    result.anchors = Object.fromEntries(entries.map(([name, point]) => [name, { ...eventPoint(point, `anchor ${name}`), id: name }]));
  }
  if (event.terrainGraph != null) {
    if (!Array.isArray(event.terrainGraph) || event.terrainGraph.length > 16384) throw new TypeError('Invalid game event terrain tiles.');
    result.terrainGraph = event.terrainGraph;
  }
  if (event.terrainLevel != null) {
    if (!Number.isSafeInteger(event.terrainLevel)) throw new TypeError('Invalid game event terrain level.');
    result.terrainLevel = event.terrainLevel;
  }
  if (event.board != null) {
    const { boardCell, boardLine } = boardPositions(event.board);
    result.boardLine = boardLine;
    if (boardCell) result.anchors = { ...result.anchors, cell: boardCell };
  }
  return result;
}

export function eventSeed(seed, sourceId) {
  let hash = seed >>> 0;
  if (typeof sourceId === 'string') for (const letter of sourceId) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  return hash;
}
