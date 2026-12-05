const id = /^[a-zA-Z0-9][\w.-]{0,63}$/;
export const contactKinds = ['impact', 'bounce', 'slide', 'break'];
export const gameParameters = ['strength', 'impactSpeed', 'stressRatio', 'friction', 'comboIndex', 'urgency', 'progress'];

function eventPoint(value, label) {
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)
    || Math.abs(value.x) > 1e6 || Math.abs(value.y) > 1e6) throw new TypeError(`Invalid game event ${label}.`);
  return { x: value.x, y: value.y, ...(typeof value.id === 'string' && id.test(value.id) && { id: value.id }) };
}

export function sceneFromGameEvent(event, scene = {}) {
  if (event == null) return scene;
  if (typeof event !== 'object' || Array.isArray(event)) throw new TypeError('Expected a game event object.');
  const result = { ...scene };
  for (const name of ['event', 'material', 'sourceId']) {
    if (event[name] == null) continue;
    if (typeof event[name] !== 'string' || !id.test(event[name])) throw new TypeError(`Invalid game event ${name}.`);
    result[name] = event[name];
  }
  for (const name of ['origin', 'impact', 'target', 'camera']) if (event[name] != null) result[name] = eventPoint(event[name], name);
  for (const name of ['direction', ...gameParameters]) {
    if (event[name] == null) continue;
    if (!Number.isFinite(event[name])) throw new TypeError(`Invalid game event ${name}.`);
    result[name] = name === 'direction' ? ((event[name] % 360) + 360) % 360 : event[name];
  }
  if (event.contact != null) {
    if (!contactKinds.includes(event.contact)) throw new TypeError('Invalid game event contact.');
    result.contact = event.contact;
  }
  if (event.surfaceNormal != null) {
    const { x, y } = eventPoint(event.surfaceNormal, 'surface normal');
    const length = Math.hypot(x, y);
    if (!length) throw new TypeError('A surface normal must have a direction.');
    result.surfaceNormal = { x: x / length, y: y / length };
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
  return result;
}

export function eventSeed(seed, sourceId) {
  let hash = seed >>> 0;
  if (typeof sourceId === 'string') for (const letter of sourceId) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  return hash;
}
