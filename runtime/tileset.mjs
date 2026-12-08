import { SpecError } from './spec.mjs';

export const tilesetFields = ['size', 'padding', 'seed'];
export const tileFields = ['pattern', 'base', 'accent', 'edge', 'connect', 'decor', 'chance', 'frames', 'fps', 'material',
  'sound', 'collision', 'polygon', 'sheet', 'source', 'margin', 'spacing', 'index', 'columns', 'rotate', 'flipX'];
export const tilesetLayoutFields = ['rows'];

const directions = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
const corners = [3, 6, 12, 9];
const colors = { crack: [32, 24, 32], stone: [159, 150, 144], grass: [121, 170, 103], snow: [221, 242, 249] };
const namePattern = /^[a-z][\w-]{0,63}$/i;
const patterns = ['grid', 'stone', 'noise', 'water', 'lava', 'current'];

export function canonicalTileMask(mask) {
  return corners.reduce((value, check, i) => (mask & check) === check ? value : value & ~(16 << i), mask & 255);
}

export const terrainMasks = [...new Set(Array.from({ length: 256 }, (_, i) => canonicalTileMask(i)))];

function tilePoint(x, y, edge, rotate, flipX) {
  if (flipX) x = edge - x;
  switch (rotate) {
    case 90: return [edge - y, x];
    case 180: return [edge - x, edge - y];
    case 270: return [y, edge - x];
    default: return [x, y];
  }
}

function tileMask(mask, rotate, flipX) {
  return directions.reduce((mapped, [x, y], index) => {
    if (!(mask & 1 << index)) return mapped;
    const [toX, toY] = tilePoint(x + 1, y + 1, 2, rotate, flipX);
    return mapped | 1 << directions.findIndex(([dx, dy]) => dx === toX - 1 && dy === toY - 1);
  }, 0);
}

function integer(value, fallback, low, high, line, name) {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < low || Number(value) > high) {
    throw new SpecError(line, name + ' needs an integer from ' + low + ' to ' + high + '.');
  }
  return Number(value);
}

function color(value, fallback, line) {
  if (value === undefined) return fallback;
  if (!/^#[a-f\d]{6}$/i.test(value)) throw new SpecError(line, 'Use a six-digit hex color.');
  return value.match(/[a-f\d]{2}/gi).map((part) => parseInt(part, 16));
}

function pair(value, low, high, line) {
  const values = value?.split(',') ?? [];
  if (values.length !== 2) throw new SpecError(line, 'Use a comma-separated pair.');
  return values.map((part) => integer(part, undefined, low, high, line, 'Coordinate'));
}

function polygon(value, size, collision, line) {
  if (value && !['solid', 'wall', 'platform'].includes(collision)) throw new SpecError(line, 'Assign a colliding tile before adding a polygon.');
  if (!value) return [];
  const points = value.split(';').map((part) => pair(part.trim(), 0, size, line));
  const turns = points.flatMap(([x, y], i) => {
    const next = (i + 1) % points.length;
    const [nextX, nextY] = points[next];
    return points.flatMap(([lastX, lastY], j) => j === i || j === next ? []
      : (nextX - x) * (lastY - y) - (nextY - y) * (lastX - x));
  });
  if (points.length < 3 || points.length > 8 || !turns.every((turn) => turn > 0) && !turns.every((turn) => turn < 0)) {
    throw new SpecError(line, 'Use a convex polygon of 3–8 vertices in clockwise or counterclockwise order.');
  }
  return points;
}

function readTile(block, value, size, assets) {
  const { name, line } = block;
  const { connect, sheet, sound, material = name, collision = 'pass', pattern = 'stone' } = value;
  if ([connect, sound, material].some((label) => label !== undefined && !namePattern.test(label)) ||
    !['solid', 'wall', 'platform', 'pass'].includes(collision) || !patterns.includes(pattern)) {
    throw new SpecError(line, 'Choose valid terrain, material and sound names, a pattern, and a collision type.');
  }
  const decor = value.decor?.split(',') ?? [];
  if (decor.length > 4 || new Set(decor).size !== decor.length || decor.some((label) => !Object.hasOwn(colors, label))) {
    throw new SpecError(line, 'Decor choices are crack, stone, grass, and snow.');
  }
  const frames = integer(value.frames, 1, 1, 16, line, 'Frames');
  const fps = integer(value.fps, 8, 1, 60, line, 'FPS');
  const variants = 1 + decor.length;
  const modes = connect ? terrainMasks.length : 1;
  const rotate = Number(value.rotate ?? 0);
  const flipX = value.flipX === 'true';
  if (!['0', '90', '180', '270'].includes(value.rotate ?? '0') || !['false', 'true'].includes(value.flipX ?? 'false')) {
    throw new SpecError(line, 'Use a 0, 90, 180 or 270 degree tile rotation and true or false for flipX.');
  }
  let imported;
  if (sheet) {
    if (value.pattern || decor.length) throw new SpecError(line, 'An imported sheet uses authored frames and connection masks directly.');
    const png = /^(?:[a-z\d][\w.-]*\/)*[a-z\d][\w.-]*\.png$/i.test(sheet);
    if (!png && !['texture', 'sprite'].includes(assets.get(sheet)?.kind)) throw new SpecError(line, 'Choose a pack image or a project PNG sheet.');
    imported = { sheet, png, rotate, flipX, dimensions: value.source ? pair(value.source, 1, 512, line) : [size, size],
      margin: integer(value.margin, 0, 0, 256, line, 'Margin'), spacing: integer(value.spacing, 0, 0, 128, line, 'Spacing'),
      index: integer(value.index, 0, 0, 65535, line, 'Index'), columns: integer(value.columns, undefined, 1, 512, line, 'Columns') };
  } else if (['source', 'margin', 'spacing', 'index', 'columns', 'rotate', 'flipX'].some((key) => value[key] !== undefined)) {
    throw new SpecError(line, 'Set a sheet before setting source dimensions, margin, spacing, index, columns or orientation.');
  }
  const points = polygon(value.polygon, size, collision, line).map(([x, y]) => tilePoint(x, y, size, rotate, flipX));
  return { name, line, connect, material, sound, collision, polygon: points, pattern,
    base: color(value.base, [65, 82, 91], line), accent: color(value.accent, [114, 151, 161], line),
    edge: color(value.edge, [173, 203, 197], line), decor, chance: integer(value.chance, 30, 0, 100, line, 'Decor chance'),
    frames, fps, variants, modes, imported };
}

export function readTileset(block, assets, split, settings, namedBlocks) {
  const [fields, children] = split(block.body);
  const value = settings(fields, tilesetFields);
  const size = integer(value.size, 24, 4, 96, block.line, 'Tile size');
  const padding = integer(value.padding, 1, 0, 8, block.line, 'Padding');
  const seed = integer(value.seed, 1, 0, 4294967295, block.line, 'Seed');
  const tiles = Object.create(null), layouts = Object.create(null);
  const layoutLines = Object.create(null);
  const entries = namedBlocks(children);
  for (const entry of entries.filter(({ type }) => type === 'tile')) {
    if (Object.hasOwn(tiles, entry.name) || !namePattern.test(entry.name)) throw new SpecError(entry.line, 'Use a unique tile name.');
    tiles[entry.name] = readTile(entry, settings(entry.body, tileFields), size, assets);
  }
  if (!Object.keys(tiles).length || Object.keys(tiles).length > 32) throw new SpecError(block.line, 'A tileset needs 1–32 tiles.');
  for (const entry of entries.filter(({ type }) => type !== 'tile')) {
    if (entry.type !== 'layout' || !['topdown', 'side'].includes(entry.name) || Object.hasOwn(layouts, entry.name))
      throw new SpecError(entry.line, 'Use at most one topdown and one side layout.');
    const { rows } = settings(entry.body, tilesetLayoutFields);
    const grid = rows?.split('/').map((row) => row.trim().split(/\s+/).map((tile) => tile === '.' ? null : tile));
    if (!grid?.length || grid.length > 18 || !grid[0].length || grid[0].length > 24 ||
      grid.some((row) => row.length !== grid[0].length || row.some((tile) => tile !== null && !Object.hasOwn(tiles, tile)))) {
      throw new SpecError(entry.line, 'Separate layout rows with / and use tile names or . for up to 24 × 18 cells.');
    }
    layouts[entry.name] = grid;
    layoutLines[entry.name] = entry.line;
  }
  if (!Object.keys(layouts).length) layouts.topdown = Array.from({ length: 7 }, () => Array(11).fill(null));
  const tileList = Object.values(tiles);
  const cells = tileList.reduce((sum, tile) => sum + tile.frames * tile.variants * tile.modes, 0);
  const stride = size + 2 * padding;
  if (cells * stride * stride > 14_000_000) throw new SpecError(block.line, 'Tiles exceed the atlas pixel budget. Reduce frames, decor variants, or tile dimensions.');
  return { name: block.name, size, padding, seed, tiles, layouts, layoutLines };
}

export function tileResources(spec) {
  const items = Object.values(spec.tiles);
  return { images: new Set(items.filter(({ imported }) => imported && !imported.png).map(({ imported }) => imported.sheet)),
    pngs: new Set(items.filter(({ imported }) => imported?.png).map(({ imported }) => imported.sheet)) };
}

function hash(seed, x, y) {
  let value = (seed ^ Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

export function pickTerrainTile(spec, grid, x, y) {
  const tile = spec.tiles[grid[y]?.[x]];
  if (!tile) return undefined;
  const mask = tile.connect ? canonicalTileMask(directions.reduce((mask, [dx, dy], i) =>
    spec.tiles[grid[y + dy]?.[x + dx]]?.connect === tile.connect ? mask | 1 << i : mask, 0)) : 0;
  const random = hash(spec.seed, x, y);
  const variant = tile.variants > 1 && random % 100 < tile.chance ? (random >>> 8) % (tile.variants - 1) + 1 : 0;
  return { tile, mask, variant };
}

export function fillTerrainRegion(grid, x, y, replacement) {
  const original = grid[y]?.[x];
  if (original === undefined || original === replacement) return 0;
  const queue = [[x, y]];
  grid[y][x] = replacement;
  for (let index = 0; index < queue.length; index++) {
    const [left, top] = queue[index];
    for (const [dx, dy] of directions.slice(0, 4)) {
      const column = left + dx, row = top + dy;
      if (grid[row]?.[column] !== original) continue;
      grid[row][column] = replacement;
      queue.push([column, row]);
    }
  }
  return queue.length;
}

function importedFrame(tile, maskIndex, index, size, read) {
  const { sheet, png, dimensions: [width, height], margin, spacing, columns: configured, index: first, rotate, flipX } = tile.imported;
  const source = read(sheet, png);
  const columns = configured ?? Math.floor((source.width - margin * 2 + spacing) / (width + spacing));
  const frame = first + maskIndex * tile.frames + index;
  const left = margin + (frame % columns) * (width + spacing);
  const top = margin + Math.floor(frame / columns) * (height + spacing);
  if (columns <= 0 || margin + columns * (width + spacing) - spacing > source.width - margin ||
    top + height > source.height - margin) throw new RangeError('Tile frames exceed sheet bounds: ' + tile.name + ' (' + sheet + ').');
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const start = ((top + Math.floor(y * height / size)) * source.width + left + Math.floor(x * width / size)) * 4;
    let destination = y * size + x;
    if (rotate || flipX) {
      const [toX, toY] = tilePoint(x, y, size - 1, rotate, flipX);
      destination = toY * size + toX;
    }
    pixels.set(source.pixels.subarray(start, start + 4), destination * 4);
  }
  return pixels;
}

function proceduralFrame(tile, mask, frame, variant, size, seed) {
  const pixels = new Uint8ClampedArray(size * size * 4);
  const edgeWidth = Math.max(1, Math.floor(size * 0.14));
  const cycle = frame * 2 * Math.PI / tile.frames;
  const decor = tile.decor[variant - 1];
  const angle = 2 * Math.PI / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const random = hash(seed, x, y) / 4294967295;
    const px = x / size, py = y / size;
    const seams = (x % Math.ceil(size / 3) === 0 || y % Math.ceil(size / 3) === 0);
    let texture = random * .23;
    if (tile.pattern === 'grid') texture = seams ? .64 : .15 + texture;
    if (tile.pattern === 'stone') texture += (Math.sin(3 * angle * x + Math.cos(angle * y) * 2) + 1) * .13;
    if (tile.pattern === 'water') texture += (Math.cos(3 * angle * y + Math.sin(angle * x - cycle) * 2 + cycle) + 1) * .34;
    if (tile.pattern === 'lava') texture += (1 - Math.abs(Math.sin(2 * angle * y + Math.cos(angle * x + cycle) * 2))) ** 3 * .78;
    if (tile.pattern === 'current') texture += Math.max(0, 1 - Math.abs(Math.sin(2 * angle * x + 2 * angle * y + cycle)) * 7) * .82;
    const weights = [y, size - 1 - x, size - 1 - y, x];
    let border = 0;
    if (tile.connect) {
      for (let i = 0; i < 4; i++) {
        if (!(mask & 1 << i)) border = Math.max(border, 1 - weights[i] / edgeWidth);
        if ((mask & corners[i]) === corners[i] && !(mask & 16 << i)) {
          border = Math.max(border, 1 - Math.hypot(weights[i], weights[(i + 1) % 4]) / (edgeWidth * 1.65));
        }
      }
    }
    const decoration = decor === 'crack' ? Math.abs(px - .44 - Math.sin(y * .5) * .09) < .045 && py > .24 && py < .78
      : decor && (px - .48) ** 2 * (decor === 'grass' ? 1.7 : 1) + (py - .53) ** 2 < .035 + random * .026;
    for (let c = 0; c < 3; c++) {
      const surface = tile.base[c] + (tile.accent[c] - tile.base[c]) * Math.min(1, texture);
      const painted = decoration ? surface * .32 + colors[decor][c] * .68 : surface;
      pixels[(y * size + x) * 4 + c] = painted + (tile.edge[c] - painted) * border * .78;
    }
    pixels[(y * size + x) * 4 + 3] = 255;
  }
  return pixels;
}

export function terrainAtlas(spec, read) {
  const { size, padding } = spec;
  const stride = size + padding * 2;
  const columnLimit = Math.floor(4096 / stride);
  const tiles = Object.values(spec.tiles);
  const entries = [];
  let column = 0, row = 0, columns = 0;
  for (const tile of tiles) {
    const { rotate, flipX } = tile.imported ?? {};
    const sourceMasks = tile.connect && (rotate || flipX)
      ? new Map(terrainMasks.map((mask, i) => [tileMask(mask, rotate, flipX), i])) : undefined;
    for (const [maskIndex, mask] of (tile.connect ? terrainMasks : [0]).entries()) {
      for (let variant = 0; variant < tile.variants; variant++) {
        if (column + tile.frames > columnLimit) { column = 0; row++; }
        entries.push({ tile: tile.name, mask, maskIndex: sourceMasks?.get(mask) ?? maskIndex, variant, column, row, frames: tile.frames });
        column += tile.frames;
        columns = Math.max(columns, column);
      }
    }
  }
  const rows = row + 1;
  const width = columns * stride, height = rows * stride;
  if (height > 4096) throw new RangeError('Tiles exceed the 4096px atlas height.');
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (const cell of entries) {
    const tile = spec.tiles[cell.tile];
    for (let frame = 0; frame < tile.frames; frame++) {
      const art = tile.imported ? importedFrame(tile, cell.maskIndex, frame, size, read)
        : proceduralFrame(tile, cell.mask, frame, cell.variant, size, spec.seed);
      for (let y = -padding; y < size + padding; y++) for (let x = -padding; x < size + padding; x++) {
        const readX = Math.max(0, Math.min(size - 1, x)), readY = Math.max(0, Math.min(size - 1, y));
        const pixel = (readY * size + readX) * 4;
        const at = ((cell.row * stride + padding + y) * width + (cell.column + frame) * stride + padding + x) * 4;
        pixels.set(art.subarray(pixel, pixel + 4), at);
      }
    }
  }
  const metadata = {
    version: 1, kind: 'gspec-tileset', name: spec.name, size, padding, stride, columns, rows, seed: spec.seed,
    image: spec.name + '.tiles.png', masks: terrainMasks, layouts: Object.entries(spec.layouts).map(([view, grid]) => ({
      view, width: grid[0].length, height: grid.length, cells: grid.flat().map((name) => name ?? ''),
    })),
    tiles: tiles.map(({ name, connect, material, sound, collision, polygon, fps, variants, chance }) =>
      ({ name, connect, material, sound, collision, polygon: polygon.flat(), fps, variants, chance })),
    entries: entries.map(({ maskIndex, ...entry }) => entry),
  };
  return { width, height, pixels, metadata };
}
