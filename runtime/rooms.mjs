export function roomCell(tileset, layout, cell) {
  if (!Array.isArray(cell) || cell.length !== 2 || !cell.every(Number.isInteger)) return undefined;
  const [col, row] = cell;
  const tile = tileset.tiles[tileset.layouts[layout]?.[row]?.[col]];
  if (!tile) return undefined;
  const { size } = tileset;
  return { x: (col + .5) * size, y: (row + .5) * size, material: tile.material, sound: tile.sound };
}

export function terrainRoom(tileset, layout) {
  const grid = tileset.layouts[layout];
  const { size } = tileset;
  const terrainGraph = [];
  const obstacles = [];
  for (const [row, cells] of grid.entries()) {
    let start;
    for (let col = 0; col <= cells.length; col++) {
      const tile = tileset.tiles[cells[col]];
      const solid = tile?.collision === 'solid' || tile?.collision === 'wall';
      if (solid && start === undefined) start = col;
      if (!solid && start !== undefined) {
        obstacles.push({ x: start * size, y: row * size, width: (col - start) * size, height: size });
        start = undefined;
      }
      if (tile) terrainGraph.push({ ...roomCell(tileset, layout, [col, row]), id: col + '-' + row, col, row, blocked: solid });
    }
  }
  const width = grid[0].length * size, height = grid.length * size;
  const cell = terrainGraph.find((item) => !item.blocked);
  const origin = cell ? { x: cell.x, y: cell.y } : { x: width / 2, y: height / 2 };
  return { width, height, origin, impact: origin, terrainGraph, flightObstacles: obstacles, occluders: obstacles };
}
