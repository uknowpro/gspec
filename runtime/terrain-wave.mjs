const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function indexTerrainTiles(tiles) {
  if (!Array.isArray(tiles) || !tiles.length) return undefined;
  if (tiles.length > 16384) throw new RangeError('A terrain wave supports up to 16,384 tiles.');
  const byId = new Map();
  const grid = new Map();
  for (const tile of tiles) {
    if (tile?.id == null || byId.has(tile.id) || !Number.isFinite(tile.x) || !Number.isFinite(tile.y)) throw new TypeError('Terrain tiles need unique IDs and positions.');
    const level = tile.level ?? 0;
    if (!Number.isSafeInteger(level)) throw new TypeError('Terrain tile levels must be integers.');
    if (tile.conductivity != null && (!Number.isFinite(tile.conductivity) || tile.conductivity < 0 || tile.conductivity > 1)) {
      throw new TypeError('Terrain conductivity must be between 0 and 1.');
    }
    if (tile.links != null && (!Array.isArray(tile.links) || tile.links.length > 32)) throw new TypeError('Terrain tile links must be an array of up to 32 IDs.');
    byId.set(tile.id, tile);
    if ([tile.col, tile.row].every(Number.isInteger)) grid.set(`${level}:${tile.col}:${tile.row}`, tile.id);
  }
  return { byId, grid };
}

const conductivity = (tile) => tile.conductivity ?? (tile.material === 'metal' || tile.material === 'water' ? 1 : 0);

export function propagationPoints(tiles, origin, { count, spread, throughWalls = false, throughLevels = false,
  tileMaterial = 'any', terrainLevel = 0, conductive = false }, index) {
  if (!count) return [];
  const graph = index ?? indexTerrainTiles(tiles);
  if (!graph) return [];
  const { byId, grid } = graph;
  const distance = (tile) => Math.hypot(tile.x - origin.x, tile.y - origin.y);
  let start;
  let shortest = spread;
  for (const tile of byId.values()) {
    if ((tile.level ?? 0) !== terrainLevel || tile.blocked && !throughWalls || conductive && conductivity(tile) === 0) continue;
    const gap = distance(tile);
    if (gap <= shortest && (!start || gap < shortest || String(tile.id) < String(start.id))) {
      shortest = gap;
      start = tile;
    }
  }
  if (!start) return [];
  const queue = [{ tile: start, hop: 0, parent: origin, power: conductive ? conductivity(start) : 1 }];
  const seen = new Set([start.id]);
  const result = [];
  for (let i = 0; i < queue.length && result.length < count; i++) {
    const { tile, hop, parent, power } = queue[i];
    if (tileMaterial === 'any' || tileMaterial === tile.material) result.push({ ...tile, hop, parent, ...(conductive && { power }) });
    const level = tile.level ?? 0;
    const neighbors = Array.isArray(tile.neighbors) ? tile.neighbors
      : directions.map(([dx, dy]) => grid.get(`${level}:${tile.col + dx}:${tile.row + dy}`));
    for (const id of tile.links?.length ? neighbors.concat(tile.links) : neighbors) {
      if (seen.has(id)) continue;
      const next = byId.get(id);
      if (!next || (!throughWalls && next.blocked) || (!throughLevels && (next.level ?? 0) !== level) || distance(next) > spread) continue;
      const strength = conductive ? power * conductivity(next) * 0.9 : power;
      if (strength < 0.06) continue;
      seen.add(id);
      queue.push({ tile: next, hop: hop + 1, parent: tile, power: strength });
    }
  }
  return result;
}
