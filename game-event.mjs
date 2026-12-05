const id = /^[a-zA-Z0-9][\w.-]{0,63}$/;

function eventPoint(value, label) {
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)
    || Math.abs(value.x) > 1e6 || Math.abs(value.y) > 1e6) throw new TypeError(`Invalid game event ${label}.`);
  return { x: value.x, y: value.y, ...(typeof value.id === 'string' && id.test(value.id) && { id: value.id }) };
}

export function sceneFromGameEvent(event, scene = {}) {
  if (event == null) return scene;
  if (typeof event !== 'object' || Array.isArray(event)) throw new TypeError('Expected a game event object.');
  const result = { ...scene };
  for (const [from, to] of [['event', 'event'], ['material', 'material'], ['sourceId', 'sourceId']]) {
    if (event[from] == null) continue;
    if (typeof event[from] !== 'string' || !id.test(event[from])) throw new TypeError(`Invalid game event ${from}.`);
    result[to] = event[from];
  }
  for (const name of ['origin', 'impact', 'target']) if (event[name] != null) result[name] = eventPoint(event[name], name);
  for (const name of ['direction', 'strength']) {
    if (event[name] == null) continue;
    if (!Number.isFinite(event[name])) throw new TypeError(`Invalid game event ${name}.`);
    result[name] = name === 'direction' ? ((event[name] % 360) + 360) % 360 : event[name];
  }
  if (event.anchors != null) {
    const entries = Object.entries(event.anchors);
    if (entries.length > 128 || entries.some(([name]) => !id.test(name))) throw new TypeError('Invalid game event anchors.');
    result.anchors = Object.fromEntries(entries.map(([name, point]) => [name, { ...eventPoint(point, `anchor ${name}`), id: name }]));
  }
  return result;
}

export function eventSeed(seed, sourceId) {
  let hash = seed >>> 0;
  if (typeof sourceId === 'string') for (const letter of sourceId) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  return hash;
}
