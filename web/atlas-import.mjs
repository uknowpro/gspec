import { spriteLimits } from '../runtime/sprites.mjs';

export function isFrameAtlas(data) {
  return Boolean((data?.meta && typeof data.meta.image === 'string' && data.frames && typeof data.frames === 'object') ||
    (Array.isArray(data?.textures) && data.textures.length && data.textures.every((page) =>
      typeof page?.image === 'string' && page.frames && typeof page.frames === 'object')));
}

function atlasPages(data) {
  return data.textures ?? [{ ...data.meta, frames: data.frames }];
}

export function atlasPageNames(data) {
  const names = atlasPages(data).map(({ image }) => image);
  if (new Set(names).size !== names.length) throw new RangeError('Atlas texture names must be unique.');
  return names;
}

export function combineAtlasDocuments(documents) {
  if (documents.length === 1) {
    const [{ value }] = documents;
    const related = value?.meta?.related_multi_packs;
    if (Array.isArray(related) && related.length) throw new RangeError(`Select the other atlas JSON files: ${related.join(', ')}.`);
    return value;
  }
  if (!documents.every(({ value }) => isFrameAtlas(value) && !atlasStates(value).length)) {
    throw new RangeError('Select one JSON descriptor, or matching TexturePacker multipack JSON files.');
  }
  const names = new Set(documents.map(({ name }) => name));
  for (const { value } of documents) {
    const missing = (value.meta?.related_multi_packs ?? []).filter((name) => !names.has(name));
    if (missing.length) throw new RangeError(`Select the other atlas JSON files: ${missing.join(', ')}.`);
  }
  return { textures: documents.flatMap(({ value }) => atlasPages(value)) };
}

export function atlasStates(data) {
  if (!isFrameAtlas(data) || !Array.isArray(data.meta?.frameTags)) return [];
  return data.meta.frameTags.filter((tag) => typeof tag?.name === 'string' && tag.name.length).map(({ name }) => name);
}

function pivotKey(keys, index) {
  if (!Array.isArray(keys)) return undefined;
  let match;
  for (const key of keys) if (Number.isInteger(key?.frame) && key.frame <= index && (!match || key.frame >= match.frame)) match = key;
  return match;
}

export function readFrameAtlas(data, pages, name, state, fps) {
  const textures = atlasPages(data);
  if (pages.length !== textures.length || pages.length > spriteLimits.pages) throw new RangeError('PNG count does not match the supported atlas page count.');
  const entries = textures.flatMap(({ image, size, frames, rotationDirection }, page) => {
    const bitmap = pages[page];
    if (!bitmap || (size && (bitmap.width !== size.w || bitmap.height !== size.h))) {
      throw new RangeError(`PNG dimensions do not match the atlas JSON: ${image}.`);
    }
    const cells = Array.isArray(frames) ? frames.map((frame, index) => [frame?.filename ?? String(index + 1), frame]) : Object.entries(frames);
    return cells.map(([filename, record]) => ({ filename, record, page, rotationDirection }));
  });
  if (entries.length > spriteLimits.frames) throw new RangeError('The atlas has too many frames.');
  const tags = Array.isArray(data.meta?.frameTags) ? data.meta.frameTags : [];
  const tag = state ? tags.find((entry) => entry?.name === state) : undefined;
  if (state && !tag) throw new RangeError('The selected atlas tag was not found.');
  if (!tag && tags.length > 64) throw new RangeError('Choose an atlas tag when there are more than 64 tags.');
  const { from = 0, to = entries.length - 1, direction = 'forward' } = tag ?? {};
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to >= entries.length) {
    throw new RangeError('The selected atlas tag has an invalid frame range.');
  }
  if (!['forward', 'reverse', 'pingpong', 'pingpong_reverse'].includes(direction)) {
    throw new RangeError('Unsupported atlas playback direction: ' + direction);
  }
  const slice = Array.isArray(data.meta?.slices) ? data.meta.slices.find((entry) => /^(?:pivot|foot|feet|origin)$/i.test(entry?.name)) : undefined;
  const ids = new Set();
  const frames = entries.slice(from, to + 1).map(({ filename, record, page, rotationDirection }, index) => {
    const { x, y, w, h } = record?.frame ?? {};
    const source = record?.spriteSourceSize ?? {};
    const original = record?.sourceSize ?? {};
    if (record?.rotated !== undefined && typeof record.rotated !== 'boolean') throw new RangeError(`Unsupported rotation flag for atlas frame "${filename}".`);
    const rotation = record?.rotated ? record.rotationDirection ?? rotationDirection ?? 'cw' : undefined;
    if (rotation && rotation !== 'cw' && rotation !== 'ccw') throw new RangeError(`Unsupported rotation for atlas frame "${filename}".`);
    const width = rotation ? source.w ?? w : w;
    const height = rotation ? source.h ?? h : h;
    const boundsW = rotation ? height : width;
    const boundsH = rotation ? width : height;
    const bitmap = pages[page];
    if (![x, y, w, h, width, height].every(Number.isInteger) || x < 0 || y < 0 || width < 1 || height < 1
      || ((w !== width || h !== height) && (w !== boundsW || h !== boundsH))
      || x + boundsW > bitmap.width || y + boundsH > bitmap.height) {
      throw new RangeError(`Invalid atlas rectangle for "${filename}".`);
    }
    const sliceKey = pivotKey(slice?.keys, from + index);
    const custom = sliceKey?.pivot;
    const px = custom ? (sliceKey.bounds?.x ?? 0) + custom.x : (original.w ?? width) * (record.pivot?.x ?? .5);
    const py = custom ? (sliceKey.bounds?.y ?? 0) + custom.y : (original.h ?? height) * (record.pivot?.y ?? 1);
    const pivot = [px - (source.x ?? 0), py - (source.y ?? 0)];
    const stem = String(filename).replace(/[^\w.-]+/g, '-').slice(0, 104) || 'frame';
    let id = stem;
    for (let suffix = from + index + 1; ids.has(id); suffix++) id = `${stem}-frame-${suffix}`;
    ids.add(id);
    return { page, x, y, width, height, pivot, duration: record.duration ?? 1000 / fps, id, ...(rotation && { rotation }) };
  });
  if (direction === 'reverse' || direction === 'pingpong_reverse') frames.reverse();
  const sharedTags = !tag ? tags.flatMap((entry) => {
    const { name, from, to, direction = 'forward' } = entry ?? {};
    if (typeof name !== 'string' || !name.trim() || !Number.isInteger(from) || !Number.isInteger(to) ||
        from < 0 || to < from || to >= entries.length || !['forward', 'reverse', 'pingpong', 'pingpong_reverse'].includes(direction)) return [];
    const indices = Array.from({ length: to - from + 1 }, (_, index) => index + from);
    if (direction === 'reverse' || direction === 'pingpong_reverse') indices.reverse();
    return [{ name, frames: indices, playback: direction.startsWith('pingpong') ? 'pingpong' : 'loop' }];
  }) : [];
  return { version: 1, name, pages, frames, playback: direction.startsWith('pingpong') ? 'pingpong' : tag ? 'loop' : 'once',
    ...(sharedTags.length && { tags: sharedTags }) };
}
