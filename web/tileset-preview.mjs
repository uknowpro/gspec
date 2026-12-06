import { pickTerrainTile, terrainAtlas } from '../runtime/tileset.mjs';

export function prepareTerrainPreview(tileset, images) {
  const { width, height, pixels, metadata } = terrainAtlas(tileset, (name, png) => png ? images.png(name) : images.raster(name));
  const terrainCanvas = new OffscreenCanvas(width, height);
  terrainCanvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
  const cells = new Map(metadata.entries.map((entry) => [key(entry.tile, entry.mask, entry.variant), entry]));
  const grids = Object.fromEntries(Object.entries(tileset.layouts).map(([name, rows]) => [name, rows.map((row) => [...row])]));
  return { tileset, terrainCanvas, cells, grids, duration: Object.values(tileset.tiles).some(({ frames }) => frames > 1) ? 3000 : 0, markers: [] };
}

function key(tile, mask, variant) {
  return tile + '/' + mask + '/' + variant;
}

export function terrainBounds(canvas, grid) {
  const cell = Math.max(1, Math.floor(Math.min((canvas.width - 32) / grid[0].length, (canvas.height - 32) / grid.length)));
  return { cell, left: Math.floor((canvas.width - cell * grid[0].length) / 2),
    top: Math.floor((canvas.height - cell * grid.length) / 2) };
}

export function paintTerrainPreview(canvas, preview, time, { terrainView, terrainCollision } = {}) {
  const { tileset, terrainCanvas, cells, grids } = preview;
  const { size, padding } = tileset;
  const stride = size + padding * 2;
  const grid = grids[terrainView] ?? Object.values(grids)[0];
  const { cell, left, top } = terrainBounds(canvas, grid);
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = false;
  for (let y = 0; y < grid.length; y++) for (let x = 0; x < grid[y].length; x++) {
    const targetX = left + cell * x, targetY = top + cell * y;
    const picked = pickTerrainTile(tileset, grid, x, y);
    if (!picked) {
      context.fillStyle = terrainView === 'side' ? '#172839' : '#15232b';
      context.fillRect(targetX, targetY, cell, cell);
      context.strokeStyle = '#29404c';
      context.strokeRect(targetX + .5, targetY + .5, cell - 1, cell - 1);
      continue;
    }
    const { tile, mask, variant } = picked;
    const entry = cells.get(key(tile.name, mask, variant));
    const index = Math.floor(time * tile.fps / 1000) % entry.frames;
    context.drawImage(terrainCanvas, (entry.column + index) * stride + padding, entry.row * stride + padding, size, size,
      targetX, targetY, cell, cell);
    if (terrainCollision && tile.collision !== 'pass') {
      const points = tile.polygon.length ? tile.polygon
        : [[0, 0], [size, 0], [size, tile.collision === 'platform' ? size / 4 : size], [0, tile.collision === 'platform' ? size / 4 : size]];
      context.strokeStyle = tile.collision === 'platform' ? '#FCDF86' : '#B8FFDF';
      context.beginPath();
      for (const [px, py] of points) context.lineTo(targetX + px * cell / size, targetY + py * cell / size);
      context.closePath();
      context.stroke();
    }
  }
}
