export function isFrameAtlas(data) {
  return Boolean(data?.meta && typeof data.meta.image === 'string' && data.frames && typeof data.frames === 'object');
}

export function atlasStates(data) {
  if (!isFrameAtlas(data) || !Array.isArray(data.meta.frameTags)) return [];
  return data.meta.frameTags.filter((tag) => typeof tag?.name === 'string' && tag.name.length).map(({ name }) => name);
}

function pivotKey(keys, index) {
  if (!Array.isArray(keys)) return undefined;
  let match;
  for (const key of keys) if (Number.isInteger(key?.frame) && key.frame <= index && (!match || key.frame >= match.frame)) match = key;
  return match;
}

export function readFrameAtlas(data, pages, name, state, fps) {
  const page = pages[0];
  const size = data.meta.size;
  if (!page || pages.length !== 1 || (size && (page.width !== size.w || page.height !== size.h))) {
    throw new RangeError('PNG dimensions do not match the atlas JSON.');
  }
  const entries = Array.isArray(data.frames)
    ? data.frames.map((frame, index) => [frame?.filename ?? String(index + 1), frame])
    : Object.entries(data.frames);
  const tags = Array.isArray(data.meta.frameTags) ? data.meta.frameTags : [];
  const tag = state ? tags.find(({ name }) => name === state) : undefined;
  if (state && !tag) throw new RangeError('The selected atlas tag was not found.');
  const { from = 0, to = entries.length - 1, direction = 'forward' } = tag ?? {};
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to >= entries.length) {
    throw new RangeError('The selected atlas tag has an invalid frame range.');
  }
  if (!['forward', 'reverse', 'pingpong', 'pingpong_reverse'].includes(direction)) {
    throw new RangeError('Unsupported atlas playback direction: ' + direction);
  }
  const slice = Array.isArray(data.meta.slices) ? data.meta.slices.find(({ name }) => /^(?:pivot|foot|feet|origin)$/i.test(name)) : undefined;
  const ids = new Set();
  const frames = entries.slice(from, to + 1).map(([filename, record], index) => {
    if (record?.rotated) throw new RangeError(`Atlas frame "${filename}" is rotated. Export the sheet again with rotation off.`);
    const { x, y, w: width, h: height } = record?.frame ?? {};
    const source = record?.spriteSourceSize ?? {};
    const original = record?.sourceSize ?? {};
    const sliceKey = pivotKey(slice?.keys, from + index);
    const custom = sliceKey?.pivot;
    const px = custom ? (sliceKey.bounds?.x ?? 0) + custom.x : (original.w ?? width) / 2;
    const py = custom ? (sliceKey.bounds?.y ?? 0) + custom.y : original.h ?? height;
    const pivot = [px - (source.x ?? 0), py - (source.y ?? 0)];
    const stem = String(filename).replace(/[^\w.-]+/g, '-').slice(0, 104) || 'frame';
    const id = ids.has(stem) ? `${stem}-frame-${from + index + 1}` : stem;
    ids.add(stem);
    return { page: 0, x, y, width, height, pivot, duration: record?.duration ?? 1000 / fps, id };
  });
  if (direction === 'reverse' || direction === 'pingpong_reverse') frames.reverse();
  return { version: 1, name, pages, frames, playback: direction.startsWith('pingpong') ? 'pingpong' : tag ? 'loop' : 'once' };
}
