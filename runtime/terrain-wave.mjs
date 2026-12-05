const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function propagationPoints(tiles, origin, { count, spread, throughWalls = false, tileMaterial = 'any' }) {
  if (!Array.isArray(tiles) || !tiles.length || !count) return [];
  if (tiles.length > 16384) throw new RangeError('A terrain wave supports up to 16,384 tiles.');
  const byId = new Map();
  const grid = new Map();
  for (const tile of tiles) {
    if (tile?.id == null || byId.has(tile.id) || !Number.isFinite(tile.x) || !Number.isFinite(tile.y)) throw new TypeError('Terrain tiles need unique IDs and positions.');
    byId.set(tile.id, tile);
    if ([tile.col, tile.row].every(Number.isInteger)) grid.set(`${tile.col}:${tile.row}`, tile.id);
  }
  const distance = (tile) => Math.hypot(tile.x - origin.x, tile.y - origin.y);
  let start;
  let shortest = spread;
  for (const tile of byId.values()) {
    if (tile.blocked && !throughWalls) continue;
    const gap = distance(tile);
    if (gap <= shortest && (!start || gap < shortest || String(tile.id) < String(start.id))) {
      shortest = gap;
      start = tile;
    }
  }
  if (!start) return [];
  const queue = [{ tile: start, hop: 0, parent: origin }];
  const seen = new Set([start.id]);
  const result = [];
  for (let i = 0; i < queue.length && result.length < count; i++) {
    const { tile, hop, parent } = queue[i];
    if (tileMaterial === 'any' || tileMaterial === tile.material) result.push({ ...tile, hop, parent });
    const neighbors = Array.isArray(tile.neighbors) ? tile.neighbors
      : directions.map(([dx, dy]) => grid.get(`${tile.col + dx}:${tile.row + dy}`));
    for (const id of neighbors) {
      if (seen.has(id)) continue;
      const next = byId.get(id);
      if (!next || (!throughWalls && next.blocked) || distance(next) > spread) continue;
      seen.add(id);
      queue.push({ tile: next, hop: hop + 1, parent: tile });
    }
  }
  return result;
}
