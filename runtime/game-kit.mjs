import { SpecError } from './spec.mjs';
import { modulo } from './environment.mjs';

export const gameKitFields = ['width', 'height', 'duration'];
export const gameKitBlocks = {
  collider: ['sprite', 'alpha', 'limit', 'points'],
  hitbox: ['motion', 'cel', 'kind', 'box'],
  zone: ['trigger', 'display', 'event'],
  prefab: ['play', 'stop', 'destroy', 'lifetime', 'repeat', 'material', 'occlusion', 'collider'],
  part: ['asset', 'prefab', 'at', 'delay', 'layer'],
  socket: ['at', 'part', 'anchor'],
  scenario: ['at', 'event', 'zone', 'position'],
  mesh: ['kind', 'texture', 'width', 'height', 'radius', 'segments', 'path', 'uv', 'offset'],
};
const namePattern = /^[a-z][\w-]{0,63}$/i;

function tuple(value, length, max, line, label) {
  const parts = value?.split(',').map((value) => value.trim()) ?? [];
  if (parts.length !== length || parts.some((part) => !/^-?\d+(?:\.\d+)?$/.test(part) || Math.abs(Number(part)) > max)) {
    throw new SpecError(line, label + ' needs ' + length + ' comma-separated coordinates.');
  }
  return parts.map(Number);
}

function points(value, length, min, max, line, label) {
  const result = value.split(';').map((part) => tuple(part, length, 4096, line, label));
  if (result.length < min || result.length > max) throw new SpecError(line, label + ' needs ' + min + ' to ' + max + ' points.');
  return result;
}

function rectangle(value, line, label) {
  const [x, y, width, height] = tuple(value, 4, 4096, line, label);
  if (width <= 0 || height <= 0) throw new SpecError(line, label + ' needs positive width and height.');
  return { x, y, width, height };
}

function identifier(value, line, label) {
  if (value !== undefined && !namePattern.test(value)) throw new SpecError(line, 'Use a named ' + label + '.');
  return value;
}

function keys(block, type, settings) {
  return settings(block.body, gameKitBlocks[type]);
}

function readPrefab(block, assets, split, settings, namedBlocks, number) {
  const [values, children] = split(block.body);
  const config = settings(values, gameKitBlocks.prefab);
  const { line, name } = block;
  const lifetime = number(config.lifetime ?? '1200ms', 'ms', 1, 120000, line);
  const repeat = number(config.repeat ?? '0', '', 0, 99, line);
  const occlusion = config.occlusion ?? 'world';
  if (!Number.isInteger(repeat) || !['world', 'ignore', 'hidden'].includes(occlusion))
    throw new SpecError(line, 'Use integer repeats and world, ignore, or hidden occlusion.');
  for (const key of ['play', 'stop', 'destroy', 'material', 'collider']) identifier(config[key], line, key);
  if (!config.play || new Set([config.play, config.stop, config.destroy].filter(Boolean)).size !== [config.play, config.stop, config.destroy].filter(Boolean).length)
    throw new SpecError(line, 'Assign a play event and distinct optional stop and destroy events.');
  const parts = [], sockets = [], names = new Set();
  for (const child of namedBlocks(children)) {
    if (!['part', 'socket'].includes(child.type) || !namePattern.test(child.name) || names.has(child.name) || names.size >= 24)
      throw new SpecError(child.line, 'Prefab needs up to 24 uniquely named parts and sockets.');
    names.add(child.name);
    const value = keys(child, child.type, settings);
    const at = tuple(value.at ?? '0,0', 2, 4096, child.line, 'Offset');
    if (child.type === 'part') {
      const { asset, prefab } = value;
      if (Boolean(asset) === Boolean(prefab) || asset && !['sprite', 'texture', 'sound', 'effect', 'motion'].includes(assets.get(asset)?.kind) ||
        asset && !assets.get(asset)?.image && !assets.get(asset)?.effect?.timeline) throw new SpecError(child.line, 'Choose one timed asset, image, or nested prefab.');
      parts.push({ name: child.name, asset, prefab: identifier(prefab, child.line, 'prefab'), at,
        delay: number(value.delay ?? '0ms', 'ms', 0, lifetime, child.line), layer: number(value.layer ?? '0', '', -128, 128, child.line) });
    } else {
      sockets.push({ name: child.name, at, part: identifier(value.part, child.line, 'part'), anchor: identifier(value.anchor, child.line, 'anchor') });
    }
  }
  for (const socket of sockets) {
    const part = parts.find(({ name }) => name === socket.part);
    if (socket.part && !part || socket.anchor && !assets.get(part?.asset)?.image?.anchors?.[socket.anchor])
      throw new SpecError(line, 'A socket anchor needs an existing image anchor on its part.');
  }
  if (!parts.length) throw new SpecError(line, 'A prefab needs at least one part.');
  return { name, line, parts, sockets, lifetime, repeat, occlusion, ...Object.fromEntries(
    ['play', 'stop', 'destroy', 'material', 'collider'].filter((key) => config[key]).map((key) => [key, config[key]])) };
}

export function readGameKit(block, assets, split, settings, namedBlocks, number) {
  const [fields, children] = split(block.body);
  const config = settings(fields, gameKitFields);
  const width = number(config.width ?? '360px', 'px', 64, 1024, block.line);
  const height = number(config.height ?? '200px', 'px', 64, 768, block.line);
  const duration = number(config.duration ?? '3000ms', 'ms', 10, 120000, block.line);
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw new SpecError(block.line, 'Use whole-pixel game kit dimensions.');
  const entries = { collider: [], hitbox: [], zone: [], prefab: [], scenario: [], mesh: [] };
  const names = new Set();
  for (const child of namedBlocks(children)) {
    const { name, type, line } = child;
    if (!Object.hasOwn(entries, type) || !namePattern.test(name) || names.has(name) || names.size >= 64)
      throw new SpecError(line, 'Use up to 64 unique collider, hitbox, zone, prefab, scenario, and mesh blocks.');
    names.add(name);
    if (type === 'prefab') {
      entries.prefab.push(readPrefab(child, assets, split, settings, namedBlocks, number));
      continue;
    }
    const value = keys(child, type, settings);
    const item = { name, line };
    const num = (key, fallback, unit, low, high) => number(value[key] ?? fallback, unit, low, high, line);
    if (type === 'collider') {
      if (assets.get(value.sprite)?.kind !== 'sprite') throw new SpecError(line, 'A collider needs a sprite.');
      const alpha = num('alpha', '32', '', 1, 255);
      const limit = num('limit', '12', '', 3, 32);
      if (![alpha, limit].every(Number.isInteger)) throw new SpecError(line, 'Use whole-number alpha and vertex limits.');
      const manual = value.points && points(value.points, 2, 3, limit, line, 'A collision polygon');
      if (manual && !convexPolygon(manual)) throw new SpecError(line, 'Use convex points ordered around the sprite.');
      Object.assign(item, { sprite: value.sprite, alpha, limit, points: manual });
    } else if (type === 'hitbox') {
      const motion = assets.get(value.motion);
      const max = motion?.effect?.cels?.length;
      if (motion?.kind !== 'motion' || !max || !['attack', 'hurt'].includes(value.kind))
        throw new SpecError(line, 'Define a hurt or attack box for an authored motion clip.');
      const cel = num('cel', '1', '', 1, max);
      if (!Number.isInteger(cel)) throw new SpecError(line, 'Use a whole-number cel index.');
      Object.assign(item, { motion: value.motion, cel, kind: value.kind, box: rectangle(value.box, line, 'Hitbox') });
    } else if (type === 'zone') {
      if (!value.event) throw new SpecError(line, 'Assign an event to this zone.');
      Object.assign(item, { event: identifier(value.event, line, 'zone event'), trigger: rectangle(value.trigger, line, 'Trigger area'),
        display: rectangle(value.display ?? value.trigger, line, 'Display area') });
    } else if (type === 'scenario') {
      if (Boolean(value.event) === Boolean(value.zone)) throw new SpecError(line, 'A scenario step needs an event or a zone.');
      Object.assign(item, { at: num('at', '0ms', 'ms', 0, duration), event: identifier(value.event, line, 'event'),
        zone: identifier(value.zone, line, 'zone'), position: tuple(value.position ?? '0,0', 2, 4096, line, 'Event position') });
    } else {
      const kind = value.kind ?? 'billboard';
      const texture = value.texture;
      const segments = num('segments', '16', '', 3, 64);
      if (!['billboard', 'plane', 'cylinder', 'ribbon'].includes(kind) || !Number.isInteger(segments) ||
        !['texture', 'sprite'].includes(assets.get(texture)?.kind)) throw new SpecError(line, 'Choose a mesh type, integer segments, and a texture or sprite.');
      if (Boolean(value.path) !== (kind === 'ribbon')) throw new SpecError(line, 'Provide a point path for a ribbon.');
      const path = value.path && points(value.path, 3, 2, 64, line, 'Ribbon path');
      if (path?.some((point, i) => i && point.every((coord, j) => coord === path[i - 1][j])))
        throw new SpecError(line, 'Use distinct consecutive points on a ribbon.');
      const uv = value.uv ? tuple(value.uv, 4, 256, line, 'UV offset and scale') : [0, 0, 1, 1];
      Object.assign(item, { kind, texture, path, segments, uv, width: num('width', '1', '', .01, 128),
        height: num('height', '1', '', .01, 128), radius: num('radius', '0.5', '', .01, 128),
        offset: value.offset ? tuple(value.offset, 3, 4096, line, 'Attachment offset') : [0, 0, 0] });
    }
    entries[type].push(item);
  }
  if (!names.size) throw new SpecError(block.line, 'A game kit needs at least one asset.');
  const prefabs = new Map(entries.prefab.map((prefab) => [prefab.name, prefab]));
  const contains = (entry, active = []) => {
    if (active.includes(entry.name) || active.length >= 8) throw new SpecError(entry.line, 'Prefab nesting has a cycle or exceeds eight levels.');
    let count = entry.parts.length;
    for (const part of entry.parts) if (part.prefab) {
      const nested = prefabs.get(part.prefab);
      if (!nested) throw new SpecError(entry.line, 'Unknown nested prefab: ' + part.prefab + '.');
      count += contains(nested, [...active, entry.name]);
      if (count > 128) throw new SpecError(entry.line, 'Use up to 128 parts across a nested prefab.');
    }
    return count;
  };
  for (const prefab of prefabs.values()) {
    contains(prefab);
    if (prefab.collider && !entries.collider.some(({ name }) => name === prefab.collider))
      throw new SpecError(prefab.line, 'Unknown prefab collider.');
  }
  for (const step of entries.scenario) if (step.zone && !entries.zone.some(({ name }) => name === step.zone))
    throw new SpecError(step.line, 'Unknown scenario zone.');
  return { name: block.name, width, height, duration, colliders: entries.collider, hitboxes: entries.hitbox, zones: entries.zone,
    prefabs: entries.prefab, scenario: entries.scenario.sort((a, b) => a.at - b.at), meshes: entries.mesh };
}

export function kitResources(kit) {
  return new Set([...kit.colliders.map(({ sprite }) => sprite), ...kit.hitboxes.map(({ motion }) => motion),
    ...kit.meshes.map(({ texture }) => texture), ...kit.prefabs.flatMap(({ parts }) => parts.map(({ asset }) => asset).filter(Boolean))]);
}

export function motionCelStart(effect, cel) {
  return effect.cels.slice(0, cel - 1).reduce((time, { duration, repeat }) => time + duration * repeat, 0);
}

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export function convexPolygon(vertices) {
  if (vertices.length < 3 || new Set(vertices.map((point) => point.join(','))).size !== vertices.length) return false;
  const directions = vertices.flatMap((a, i) => {
    const next = (i + 1) % vertices.length;
    return vertices.filter((_, j) => j !== i && j !== next).map((p) => cross(a, vertices[next], p));
  });
  return directions.every((value) => value > 0) || directions.every((value) => value < 0);
}

export function contourCollider(raster, threshold, limit) {
  const { width, height, pixels } = raster;
  const edges = [];
  for (let y = 0; y < height; y++) {
    let left = -1, right = 0;
    for (let x = 0; x < width; x++) if (pixels[(y * width + x) * 4 + 3] >= threshold) {
      if (left < 0) left = x;
      right = x + 1;
    }
    if (left >= 0) edges.push([left, y], [left, y + 1], [right, y], [right, y + 1]);
  }
  const sorted = [...new Map(edges.map((edge) => [edge.join(','), edge])).values()].sort(([x, y], [a, b]) => x - a || y - b);
  if (sorted.length < 3) return [];
  function half(vertices) {
    const path = [];
    for (const vertex of vertices) {
      while (path.length > 1 && cross(path.at(-2), path.at(-1), vertex) <= 0) path.pop();
      path.push(vertex);
    }
    return path.slice(0, -1);
  }
  const hull = [...half(sorted), ...half([...sorted].reverse())];
  while (hull.length > limit) {
    const areas = hull.map((point, index) => Math.abs(cross(hull.at(index - 1), point, hull[(index + 1) % hull.length])));
    hull.splice(areas.indexOf(Math.min(...areas)), 1);
  }
  return hull;
}

function inside(box, [x, y]) {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

export function createKitPlayer(kit) {
  const prefabs = new Map(kit.prefabs.map((prefab) => [prefab.name, prefab]));
  const live = new Map();
  const history = [];
  let latest = 0;
  function validPoint(point) {
    if (!Array.isArray(point) || point.length !== 2 || point.some((value) => !Number.isFinite(value)))
      throw new RangeError('Game kit events need a finite two-dimensional position.');
  }
  function advance(time) {
    if (!Number.isFinite(time) || time < latest) throw new RangeError('Game kit time must advance monotonically.');
    latest = time;
    for (const [name, instance] of live) {
      const deadline = instance.start + instance.prefab.lifetime * (instance.prefab.repeat + 1);
      if (instance.stoppedAt === undefined && time >= deadline) {
        history.push({ prefab: name, action: 'expire', at: deadline });
        live.delete(name);
      }
    }
  }
  function emit(event, time, position = [0, 0]) {
    validPoint(position);
    advance(time);
    for (const prefab of prefabs.values()) {
      const action = ['play', 'stop', 'destroy'].find((verb) => prefab[verb] === event);
      if (!action) continue;
      if (action === 'play') live.set(prefab.name, { prefab, start: time, position: [...position] });
      if (action === 'stop' && live.has(prefab.name)) live.get(prefab.name).stoppedAt ??= time;
      if (action === 'destroy') live.delete(prefab.name);
      history.push({ prefab: prefab.name, event, at: time, action, ...(action === 'play' && { position: [...position] }) });
    }
  }
  function enter(zoneName, time, position) {
    validPoint(position);
    const zone = kit.zones.find(({ name }) => name === zoneName);
    if (!zone || !inside(zone.trigger, position)) return false;
    emit(zone.event, time, position);
    return true;
  }
  function expand(prefab, elapsed, origin, baseLayer, path, result, inherited) {
    if (elapsed < 0 || elapsed >= prefab.lifetime * (prefab.repeat + 1)) return;
    const age = modulo(elapsed, prefab.lifetime);
    const context = { material: prefab.material ?? inherited.material, occlusion: prefab.occlusion ?? inherited.occlusion };
    for (const part of prefab.parts) {
      if (age < part.delay) continue;
      const at = origin.map((value, index) => value + part.at[index]);
      const partTime = age - part.delay;
      const layer = baseLayer + part.layer;
      const id = path + '/' + part.name;
      if (part.prefab) expand(prefabs.get(part.prefab), partTime, at, layer, id, result, context);
      else result.push({ id, name: part.asset, age: partTime, at, layer, ...context });
    }
  }
  return {
    emit, enter,
    seek(time) {
      advance(time);
      const active = [];
      const stopped = [];
      for (const instance of live.values()) {
        if (instance.stoppedAt !== undefined) stopped.push(instance.prefab.name);
        else expand(instance.prefab, time - instance.start, instance.position, 0, instance.prefab.name, active, {});
      }
      return { parts: active.sort((a, b) => a.layer - b.layer), history: [...history], stopped };
    },
  };
}

export function kitScenario(kit, time) {
  const player = createKitPlayer(kit);
  for (const step of kit.scenario) {
    if (step.at > time) break;
    if (step.zone) player.enter(step.zone, step.at, step.position);
    else player.emit(step.event, step.at, step.position);
  }
  return player.seek(time);
}

export function kitAudioWindows(kit, assets) {
  const history = kitScenario(kit, kit.duration).history;
  const targets = new Map(kit.prefabs.map((item) => [item.name, item]));
  const windows = [];
  function schedule(prefab, start, end, position, material, occlusion) {
    const until = Math.min(end, start + prefab.lifetime * (prefab.repeat + 1));
    for (let at = start; at < until; at += prefab.lifetime) for (const part of prefab.parts) {
      const next = at + part.delay;
      const cutoff = Math.min(until, at + prefab.lifetime);
      if (next >= cutoff) continue;
      const point = position.map((coordinate, i) => coordinate + part.at[i]);
      const surface = prefab.material ?? material, visibility = prefab.occlusion ?? occlusion;
      if (part.prefab) schedule(targets.get(part.prefab), next, cutoff, point, surface, visibility);
      else if (assets.get(part.asset)?.effect?.cues.some(({ audio }) => audio && audio !== 'none')) {
        windows.push({ asset: part.asset, at: next, end: cutoff, position: point, material: surface, occlusion: visibility });
        if (windows.length > 4096) throw new RangeError('Game kit audio exceeds 4096 playback windows.');
      }
    }
  }
  for (const [i, event] of history.entries()) if (event.action === 'play') {
    const next = history.slice(i + 1).find(({ prefab }) => prefab === event.prefab);
    schedule(targets.get(event.prefab), event.at, next?.at ?? kit.duration, event.position);
  }
  return windows;
}
