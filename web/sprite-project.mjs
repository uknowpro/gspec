import { normalizeSprite, resolveSpriteEdit } from '../runtime/sprites.mjs';
import { isSpriteGenStrip, readSpriteGenAtlas, readSpriteGenStrip, spriteGenStates } from './sprite-gen.mjs';
import { isFrameAtlas, readFrameAtlas } from './atlas-import.mjs';

const packageSize = 32 * 1024 * 1024;
const numericOrder = new Intl.Collator('en', { numeric: true });

export function spritePath(name) {
  if (!/^[a-z][\w-]{0,63}$/i.test(name)) throw new Error('Use a sprite name beginning with a letter, with up to 64 letters, digits, hyphens or underscores.');
  return `sprites/${name}.sprite.json`;
}

export function replaceSpriteSource(previous, incoming) {
  if (!previous.edit) return { data: incoming, lost: 0, added: 0 };
  const before = previous.clip.frames;
  const after = incoming.clip.frames;
  const matching = new Map();
  const used = new Set();
  const rectKey = ({ x, y, width, height }) => `${x}:${y}:${width}:${height}`;
  const mapFrames = (find) => before.forEach((frame, index) => {
    if (matching.has(index)) return;
    const match = find(frame, index);
    if (match < 0 || used.has(match)) return;
    matching.set(index, match);
    used.add(match);
  });
  const identifiers = new Map();
  after.forEach(({ id }, index) => { if (id) identifiers.set(id, identifiers.has(id) ? -1 : index); });
  mapFrames(({ id }) => identifiers.get(id) ?? -1);
  mapFrames((frame) => after.findIndex((candidate, index) => !used.has(index) && (!frame.id || !candidate.id || frame.id === candidate.id)
    && incoming.images[candidate.page] === previous.images[frame.page] && rectKey(candidate) === rectKey(frame)));
  if (before.length === after.length) mapFrames((frame, index) => !frame.id || !after[index].id ? index : -1);
  let lost = 0;
  const positions = new Map();
  const frames = [];
  previous.edit.frames.forEach((row, index) => {
    const source = matching.get(row.source);
    if (source === undefined) { lost++; return; }
    positions.set(index, frames.length);
    const moved = { ...row, source };
    try { resolveSpriteEdit(incoming.clip, { frames: [moved], playback: 'once' }); }
    catch {
      lost++;
      frames.push({ source, ...(row.duration !== undefined && { duration: row.duration }), ...(row.flipX !== undefined && { flipX: row.flipX }),
        ...(row.layer !== undefined && { layer: row.layer }) });
      return;
    }
    frames.push(moved);
  });
  after.forEach((_, source) => { if (!used.has(source)) frames.push({ source }); });
  if (!frames.length) return { data: incoming, lost, added: after.length - used.size };
  let edit = { ...previous.edit, frames };
  if (edit.loopRange) edit.loopRange = { from: positions.get(edit.loopRange.from), to: positions.get(edit.loopRange.to) };
  try { resolveSpriteEdit(incoming.clip, edit); }
  catch {
    edit = { ...edit, playback: 'once' };
    delete edit.loopRange;
  }
  return { data: { ...incoming, edit }, lost, added: after.length - used.size };
}

export function validateSpritePackage(data) {
  if (data?.version !== 1 || !Array.isArray(data.images)) throw new Error('Invalid sprite package version.');
  const clip = normalizeSprite(data.clip);
  if (data.images.length !== clip.pages.length || !data.images.every((image) => typeof image === 'string'
    && image.startsWith('iVBORw0KGgo') && /^[A-Za-z0-9+/]+=*$/.test(image))) throw new Error('Expected a PNG image for every sprite page.');
  if (clip.pages.reduce((area, page) => area + page.width * page.height, 0) > 32_000_000
    || data.images.reduce((size, image) => size + image.length, 0) > packageSize) throw new Error('Sprite package is too large.');
  resolveSpriteEdit(clip, data.edit);
  return { version: 1, clip, images: [...data.images], ...(data.edit && { edit: data.edit }) };
}

export function readPng(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.readAsDataURL(file);
  });
}

export function spriteGrid(width, height, columns, rows, fps) {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1 || columns * rows > 4096 ||
      width % columns || height % rows) throw new RangeError('시트를 같은 크기의 격자로 나눌 수 없습니다.');
  const frameWidth = width / columns, frameHeight = height / rows;
  return Array.from({ length: rows * columns }, (_, index) => ({ page: 0, id: 'cell-' + (index + 1),
    x: index % columns * frameWidth, y: Math.floor(index / columns) * frameHeight,
    width: frameWidth, height: frameHeight, duration: 1000 / fps }));
}

export function sliceSpriteSheet({ width, height, data }, fps, gutter = 2) {
  if (!Number.isInteger(gutter) || gutter < 1 || gutter > 64 || !Number.isFinite(fps) || fps < 1 || fps > 120 ||
      width * height > 16_000_000 || data.length !== width * height * 4) throw new RangeError('Use a PNG sheet with up to 16 megapixels and a 1–64 px gutter.');
  function bands(box, rows) {
    const primary = rows ? box.y : box.x;
    const count = rows ? box.height : box.width;
    const secondary = rows ? box.x : box.y;
    const cross = rows ? box.width : box.height;
    const spans = [];
    let start = -1;
    let last = -1;
    for (let index = primary; index < primary + count; index++) {
      let opaque = false;
      for (let other = secondary; other < secondary + cross; other++) {
        const pixel = rows ? index * width + other : other * width + index;
        if (data[pixel * 4 + 3]) { opaque = true; break; }
      }
      if (!opaque) continue;
      if (start < 0 || index - last > gutter) {
        if (start >= 0) spans.push([start, last - start + 1]);
        start = index;
      }
      last = index;
    }
    if (start >= 0) spans.push([start, last - start + 1]);
    return spans.map(([edge, extent]) => rows ? { ...box, y: edge, height: extent } : { ...box, x: edge, width: extent });
  }
  const frames = [];
  const queue = [ { x: 0, y: 0, width, height } ];
  while (queue.length) {
    const box = queue.pop();
    const split = bands(box, true).flatMap((band) => bands(band, false));
    if (split.length === 1) {
      const cell = split[0];
      const tight = bands(cell, true);
      if (tight.length > 1) queue.push(...tight.reverse());
      else if (tight.length) {
        const { x, y, width, height } = tight[0];
        frames.push({ x, y, width, height, page: 0, id: `slice-${x}-${y}`, duration: 1000 / fps });
      }
    } else if (split.length > 1) queue.push(...split.reverse());
    if (queue.length + frames.length > 4096) throw new RangeError('A sheet can contain at most 4,096 detected cells.');
  }
  if (!frames.length) throw new RangeError('The sheet has no visible cells.');
  return frames;
}

export async function importSpriteFiles(files, { name, fps = 24, state, columns = 1, rows = 1, autoSlice = false, gutter = 2 } = {}) {
  spritePath(name);
  if (!files.length || files.reduce((size, file) => size + file.size, 0) > 23 * 1024 * 1024) throw new Error('Select files under 23 MiB in total.');
  const manifests = files.filter(({ name }) => /\.json$/i.test(name));
  if (manifests.length > 1) throw new Error('Select one JSON descriptor at a time.');
  const metadata = manifests[0] ? JSON.parse(await manifests[0].text()) : null;
  if (metadata?.clip && metadata?.images) return validateSpritePackage({ ...metadata, clip: { ...metadata.clip, name } });
  const pngs = files.filter(({ name }) => /\.png$/i.test(name)).sort((a, b) => numericOrder.compare(a.name, b.name));
  if (!pngs.length || pngs.length > 64 || !Number.isFinite(fps) || fps < 1 || fps > 120) throw new Error('Select up to 64 PNGs at 1–120 FPS.');
  const pageNames = isFrameAtlas(metadata) ? [metadata.meta.image]
    : metadata?.game_input ? [metadata.game_input] : metadata?.pages?.every((page) => page.file) ? metadata.pages.map(({ file }) => file) : null;
  const matchingFiles = pageNames ? pageNames.map((file) => pngs.find(({ name }) => name === file)) : pngs;
  const missing = matchingFiles.findIndex((file) => !file);
  if (missing >= 0) throw new Error(`A PNG named by the descriptor is missing: ${pageNames[missing]}.`);
  if (autoSlice && (metadata || matchingFiles.length !== 1)) throw new RangeError('자동 분할에는 JSON 없이 PNG 시트 한 장을 선택하세요.');
  const pages = [];
  const images = [];
  let detected;
  for (const file of matchingFiles) {
    const bitmap = await createImageBitmap(file);
    try {
      pages.push({ width: bitmap.width, height: bitmap.height });
      if (autoSlice) {
        if (bitmap.width * bitmap.height > 16_000_000) throw new RangeError('자동 분할은 최대 16 메가픽셀 시트를 지원합니다.');
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(bitmap, 0, 0);
        detected = sliceSpriteSheet(context.getImageData(0, 0, bitmap.width, bitmap.height), fps, gutter);
      }
    } finally { bitmap.close(); }
    images.push(await readPng(file));
  }
  if (isSpriteGenStrip(metadata)) return validateSpritePackage({ version: 1, clip: readSpriteGenStrip(metadata, pages, name), images });
  if (spriteGenStates(metadata).length) return validateSpritePackage({ version: 1, clip: readSpriteGenAtlas(metadata, pages, name, state), images });
  if (isFrameAtlas(metadata)) return validateSpritePackage({ version: 1, clip: readFrameAtlas(metadata, pages, name, state, fps), images });
  const grid = columns !== 1 || rows !== 1;
  if (grid && (metadata || pages.length !== 1)) throw new RangeError('격자 분할에는 JSON 없이 PNG 시트 한 장을 선택하세요.');
  const fallbackFrames = detected ?? (grid ? spriteGrid(pages[0].width, pages[0].height, columns, rows, fps)
    : pages.map(({ width, height }, page) => ({ page, x: 0, y: 0, width, height, duration: 1000 / fps,
    ...(/^[\w.-]{1,128}$/.test(matchingFiles[page].name) && { id: matchingFiles[page].name }) })));
  if (metadata?.pages && metadata.pages.some(({ width, height }, i) => width !== pages[i]?.width || height !== pages[i]?.height)) throw new Error('PNG dimensions do not match the descriptor.');
  return validateSpritePackage({ version: 1, clip: { version: 1, frames: fallbackFrames, ...metadata, name, pages }, images });
}

export function spriteStore(hasProject) {
  const cache = new Map();
  const endpoint = (path) => `/api/project/sprite?path=${encodeURIComponent(path)}`;
  return {
    retain(paths) {
      for (const path of cache.keys()) if (!paths.has(path)) cache.delete(path);
    },
    async save(path, value, etag) {
      const data = validateSpritePackage(value);
      const body = JSON.stringify(data);
      let revision;
      if (hasProject()) {
        const headers = etag ? { 'If-Match': etag } : { 'If-None-Match': '*' };
        const response = await fetch(endpoint(path), { method: 'PUT', headers, body });
        if (!response.ok) throw new Error((await response.text()).trim());
        revision = response.headers.get('ETag');
      }
      cache.set(path, { data, revision });
      return cache.get(path);
    },
    async load(path, { refresh = false } = {}) {
      if (!/^(sprites|sprite-samples)\/[A-Za-z][\w-]{0,63}\.sprite\.json$/.test(path)) throw new Error('Invalid sprite package path.');
      if (!refresh && cache.has(path)) return cache.get(path);
      const response = await fetch(path.startsWith('sprite-samples/') ? `/${path}` : endpoint(path));
      if (!response.ok) throw new Error(`Could not open ${path}.`);
      const record = { data: validateSpritePackage(await response.json()), revision: response.headers.get('ETag') };
      cache.set(path, record);
      return record;
    },
  };
}

export async function decodeSpritePages(data) {
  const result = await Promise.allSettled(data.images.map(async (png, i) => {
    const bytes = Uint8Array.from(atob(png), (byte) => byte.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    if (bitmap.width !== data.clip.pages[i].width || bitmap.height !== data.clip.pages[i].height) {
      bitmap.close();
      throw new Error('Sprite PNG page dimensions did not match its descriptor.');
    }
    return bitmap;
  }));
  const error = result.find((item) => item.status === 'rejected');
  if (error) {
    for (const item of result) if (item.status === 'fulfilled') item.value.close();
    throw error.reason;
  }
  const clip = resolveSpriteEdit(data.clip, data.edit);
  const extent = data.clip.frames.reduce((size, { width, height }) => Math.max(size, width, height), 1);
  return { clip, images: result.map(({ value }) => value), extent };
}
