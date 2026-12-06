import { pickTerrainTile, terrainAtlas } from '../runtime/tileset.mjs';

export function prepareTerrainPreview(tileset, images, ramp) {
  const { width, height, pixels, metadata } = terrainAtlas(tileset, (name, png) => png ? images.png(name) : images.raster(name));
  if (ramp) {
    const shades = ramp.map((color) => [1, 3, 5].map((index) => Number.parseInt(color.slice(index, index + 2), 16)));
    for (let offset = 0; offset < pixels.length; offset += 4) {
      if (!pixels[offset + 3]) continue;
      const light = pixels[offset] * .2126 + pixels[offset + 1] * .7152 + pixels[offset + 2] * .0722;
      pixels.set(shades[Math.round(light * (shades.length - 1) / 255)], offset);
    }
  }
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

export function paintTerrainPreview(canvas, preview, time, { terrainView, terrainCollision, room } = {}) {
  const { tileset, terrainCanvas, cells, grids } = preview;
  const { size, padding } = tileset;
  const stride = size + padding * 2;
  const grid = grids[terrainView] ?? Object.values(grids)[0];
  const { cell, left, top } = terrainBounds(canvas, grid);
  const wide = room ? canvas.width / grid[0].length : cell;
  const high = room ? canvas.height / grid.length : cell;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = false;
  for (let y = 0; y < grid.length; y++) for (let x = 0; x < grid[y].length; x++) {
    const targetX = (room ? 0 : left) + wide * x, targetY = (room ? 0 : top) + high * y;
    const picked = pickTerrainTile(tileset, grid, x, y);
    if (!picked) {
      context.fillStyle = terrainView === 'side' ? '#172839' : '#15232b';
      context.fillRect(targetX, targetY, wide, high);
      context.strokeStyle = '#29404c';
      context.strokeRect(targetX + .5, targetY + .5, wide - 1, high - 1);
      continue;
    }
    const { tile, mask, variant } = picked;
    const entry = cells.get(key(tile.name, mask, variant));
    const index = Math.floor(time * tile.fps / 1000) % entry.frames;
    context.drawImage(terrainCanvas, (entry.column + index) * stride + padding, entry.row * stride + padding, size, size,
      targetX, targetY, wide, high);
    if (terrainCollision && tile.collision !== 'pass') {
      const points = tile.polygon.length ? tile.polygon
        : [[0, 0], [size, 0], [size, tile.collision === 'platform' ? size / 4 : size], [0, tile.collision === 'platform' ? size / 4 : size]];
      context.strokeStyle = tile.collision === 'platform' ? '#FCDF86' : '#B8FFDF';
      context.beginPath();
      for (const [px, py] of points) context.lineTo(targetX + px * wide / size, targetY + py * high / size);
      context.closePath();
      context.stroke();
    }
  }
}
