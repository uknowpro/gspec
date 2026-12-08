export const spriteLimits = Object.freeze({ pages: 64, frames: 4096, dimension: 8192, duration: 120000 });
export const spriteBlends = ['normal', 'add', 'screen', 'multiply'];
export const spritePlayback = ['once', 'hold', 'loop', 'staged', 'pingpong'];
const identifier = /^[a-z][\w-]*$/i;

function requireValue(condition, path) {
  if (!condition) throw new TypeError(`Invalid sprite ${path}.`);
}

function point(value, label) {
  requireValue(Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n) && Math.abs(n) <= spriteLimits.dimension * 2), label);
  return [...value];
}

function dimension(n) {
  return Number.isInteger(n) && n >= 1 && n <= spriteLimits.dimension;
}

function frameAnchors(value, label) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length <= 32, `${label} anchors`);
  return Object.fromEntries(Object.entries(value).map(([name, position]) => {
    requireValue(identifier.test(name) && name.length <= 64, `${label} anchor name`);
    return [name, point(position, `${label} anchor ${name}`)];
  }));
}

export function normalizeSprite(value) {
  requireValue(value?.version === 1, 'version');
  const { pages, frames, name, blend = 'normal', playback = 'once', markers = [] } = value;
  requireValue(typeof name === 'string' && identifier.test(name), 'name');
  requireValue(spriteBlends.includes(blend), 'blend');
  requireValue(spritePlayback.includes(playback), 'playback');
  requireValue(Array.isArray(pages) && pages.length > 0 && pages.length <= spriteLimits.pages, 'pages');
  const normalizedPages = pages.map((page, i) => {
    requireValue(dimension(page?.width) && dimension(page.height), `page ${i + 1} dimensions`);
    return { width: page.width, height: page.height };
  });
  requireValue(Array.isArray(frames) && frames.length > 0 && frames.length <= spriteLimits.frames, 'frames');
  let total = 0;
  const normalizedFrames = frames.map((frame, i) => {
    const { page, x, y, width, height, duration, pivot = [width / 2, height / 2], flipX = false, anchors, layer, id, palette } = frame ?? {};
    const sheet = Number.isInteger(page) && normalizedPages[page];
    const label = `frame ${i + 1}`;
    requireValue(sheet && dimension(width) && dimension(height) && Number.isInteger(x) && Number.isInteger(y)
      && x >= 0 && y >= 0 && x + width <= sheet.width && y + height <= sheet.height, `${label} rectangle`);
    requireValue(Number.isFinite(duration) && duration >= 1 && duration <= spriteLimits.duration, `${label} duration`);
    const start = total;
    total += duration;
    requireValue(typeof flipX === 'boolean', `${label} flip`);
    requireValue(layer === undefined || Number.isInteger(layer) && Math.abs(layer) <= 100, `${label} layer offset`);
    requireValue(id === undefined || typeof id === 'string' && /^[\w.-]{1,128}$/.test(id), `${label} ID`);
    return { page, x, y, width, height, pivot: point(pivot, `${label} pivot`), flipX, duration, start,
      ...(anchors && { anchors: frameAnchors(anchors, label) }), ...(layer !== undefined && { layer }), ...(id !== undefined && { id }),
      ...(palette && { palette: spritePalette(palette) }) };
  });
  requireValue(total <= spriteLimits.duration, 'total duration');
  requireValue(Array.isArray(markers) && markers.length <= spriteLimits.frames, 'markers');
  const normalizedMarkers = markers.map((marker) => {
    const { name, frame, offset = 0 } = marker ?? {};
    requireValue(typeof name === 'string' && identifier.test(name) && Number.isInteger(frame)
      && normalizedFrames[frame] && Number.isFinite(offset) && offset >= 0 && offset < normalizedFrames[frame].duration, 'marker');
    return { name, frame, offset, time: normalizedFrames[frame].start + offset };
  }).sort((a, b) => a.time - b.time);
  const result = { version: 1, name, blend, playback, pages: normalizedPages, frames: normalizedFrames, markers: normalizedMarkers, duration: total };
  if (value.tags !== undefined) {
    requireValue(Array.isArray(value.tags) && value.tags.length <= 64, 'tags');
    const names = new Set();
    let references = 0;
    const tags = value.tags.map((entry) => {
      const { name, frames: indices, playback = 'loop' } = entry ?? {};
      requireValue(typeof name === 'string' && name.trim() && name.length <= 128 && !/[\u0000-\u001f\u007f]/u.test(name) &&
        !names.has(name) && Array.isArray(indices) && indices.length && indices.length <= normalizedFrames.length &&
        new Set(indices).size === indices.length && indices.every((index) => Number.isInteger(index) && normalizedFrames[index]) &&
        ['loop', 'once', 'hold', 'pingpong'].includes(playback), 'tag references');
      references += indices.length;
      requireValue(references <= spriteLimits.frames * 8, 'tag reference count');
      names.add(name);
      return { name, frames: [...indices], playback };
    });
    if (tags.length) result.tags = tags;
  }
  if (playback === 'staged') {
    const { from, to } = value.loopRange ?? {};
    requireValue(Number.isInteger(from) && Number.isInteger(to) && from > 0 && to >= from && to < normalizedFrames.length - 1, 'loop range');
    result.loopRange = { from, to };
  }
  return result;
}

export function spriteFrameAt(clip, milliseconds, lifetime = Infinity) {
  if (milliseconds < 0 || milliseconds >= lifetime) return undefined;
  if (milliseconds >= clip.duration && clip.playback === 'once') return undefined;
  const time = spriteTimeAt(clip, milliseconds, lifetime);
  let lower = 0;
  let upper = clip.frames.length;
  while (lower + 1 < upper) {
    const middle = (lower + upper) >>> 1;
    if (clip.frames[middle].start <= time) lower = middle;
    else upper = middle;
  }
  return clip.frames[lower];
}

function spriteTimeAt(clip, age, lifetime) {
  if (clip.playback === 'loop') return age % clip.duration;
  if (clip.playback === 'pingpong') {
    if (clip.frames.length < 3) return age % clip.duration;
    const first = clip.frames[0].duration;
    const last = clip.frames.at(-1).duration;
    const cycle = clip.duration * 2 - first - last;
    const time = age % cycle;
    return time < clip.duration ? time : clip.duration * 2 - last - time - Number.EPSILON * clip.duration;
  }
  if (clip.playback !== 'staged') return age;
  const start = clip.frames[clip.loopRange.from].start;
  const end = clip.frames[clip.loopRange.to + 1].start;
  const release = Math.max(0, lifetime - (clip.duration - end));
  if (age >= release) return Math.min(clip.duration, end + age - release);
  return age < start ? age : start + (age - start) % (end - start);
}

export function spriteEditFor(clip) {
  return { frames: clip.frames.map((_, source) => ({ source })) };
}

export function spriteClipTag(clip, name) {
  const tag = clip.tags?.find((item) => item.name === name);
  if (!tag) return clip;
  const frames = tag.frames.map((index) => clip.frames[index]);
  const positions = new Map(tag.frames.map((source, frame) => [source, frame]));
  const markers = clip.markers.filter(({ frame }) => positions.has(frame)).map((marker) => ({ ...marker, frame: positions.get(marker.frame) }));
  return normalizeSprite({ ...clip, frames, markers, tags: undefined, playback: tag.playback });
}

export function resolveSpriteEdit(clip, edit) {
  if (!edit) return clip;
  requireValue(Array.isArray(edit.frames) && edit.frames.length > 0 && edit.frames.length <= spriteLimits.frames, 'edited frames');
  const frames = edit.frames.map((row) => {
    requireValue(Number.isInteger(row.source) && clip.frames[row.source], 'edited source frame');
    const original = clip.frames[row.source];
    const { x, y, width, height } = original;
    const [left, top, cropWidth, cropHeight] = row.crop ?? [0, 0, width, height];
    requireValue([left, top, cropWidth, cropHeight].every(Number.isInteger) && left >= 0 && top >= 0
      && cropWidth > 0 && cropHeight > 0 && left + cropWidth <= width && top + cropHeight <= height, 'frame crop');
    const pivot = point(row.pivot ?? original.pivot, 'edited pivot');
    const anchors = original.anchors || row.anchors ? Object.fromEntries(Object.entries({ ...original.anchors, ...row.anchors })
      .filter(([, value]) => value !== null).map(([name, value]) => {
        const [ax, ay] = point(value, `edited anchor ${name}`);
        return [name, [ax - left, ay - top]];
      })) : undefined;
    return { ...original, x: x + left, y: y + top, width: cropWidth, height: cropHeight,
      pivot: [pivot[0] - left, pivot[1] - top], flipX: row.flipX ?? original.flipX, duration: row.duration ?? original.duration,
      ...(anchors && { anchors }), ...(row.layer !== undefined && { layer: row.layer }), ...(row.palette && { palette: row.palette }) };
  });
  const markers = edit.frames.flatMap(({ source, markers: authored = [], hiddenMarkers = [] }, frame) => [
    ...clip.markers.filter((marker) => marker.frame === source && !authored.some(({ name }) => name === marker.name) && !hiddenMarkers.includes(marker.name))
      .map((marker) => ({ ...marker, offset: Math.min(marker.offset, frames[frame].duration - 1) })),
    ...authored,
  ].map((marker) => ({ ...marker, frame })));
  let tags;
  if (clip.tags) {
    const bySource = new Map();
    edit.frames.forEach(({ source }, frame) => {
      if (!bySource.has(source)) bySource.set(source, []);
      bySource.get(source).push(frame);
    });
    tags = clip.tags.flatMap((tag) => {
      const indices = tag.frames.flatMap((source) => bySource.get(source) ?? []);
      return indices.length ? [{ ...tag, frames: indices }] : [];
    });
  }
  return normalizeSprite({ ...clip, frames, markers, tags, blend: edit.blend ?? clip.blend,
    playback: edit.playback ?? clip.playback, loopRange: edit.loopRange ?? clip.loopRange });
}

export function inspectSpritePixels(rgba, width, height) {
  let visible = 0;
  let soft = 0;
  let edge = 0;
  let alpha = 0;
  let weightedX = 0;
  let weightedY = 0;
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (!a) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
      visible++;
      alpha += a;
      weightedX += (x + 0.5) * a;
      weightedY += (y + 0.5) * a;
      if (a < 64) soft++;
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) edge++;
    }
  }
  return { visible, soft, edge, ...(alpha && { center: [weightedX / alpha, weightedY / alpha], crop: [left, top, right - left + 1, bottom - top + 1] }) };
}

export function spritePalette(value) {
  requireValue(typeof value === 'string' || value && typeof value === 'object' && !Array.isArray(value), 'palette');
  const entries = typeof value === 'string' ? value.trim().split(/\s*,\s*/).map((pair) => pair.split(/\s*:\s*/)) : Object.entries(value);
  const color = /^#[\da-f]{6}$/i;
  requireValue(entries.length <= 16 && entries.every((pair) => pair.length === 2 && pair.every((shade) => color.test(shade))), 'palette (#rrggbb:#rrggbb)');
  return Object.fromEntries(entries.map(([from, to]) => [from.toUpperCase(), to.toUpperCase()]));
}

export function recolorSpritePixels(data, palette) {
  const replacements = new Map(Object.entries(palette).map(([from, to]) => [parseInt(from.slice(1), 16), parseInt(to.slice(1), 16)]));
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const color = replacements.get((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    if (color === undefined) continue;
    data[i] = color >>> 16;
    data[i + 1] = (color >>> 8) & 255;
    data[i + 2] = color & 255;
  }
  return data;
}

export function projectSpriteAnchor(source, target, anchor) {
  function axis(value, fromPivot, fromEnd, toPivot, toEnd) {
    const before = value < fromPivot;
    const fromSpan = before ? fromPivot : fromEnd - fromPivot;
    const toSpan = before ? toPivot : toEnd - toPivot;
    return Math.round((toPivot + (value - fromPivot) * (Math.max(1, toSpan) / Math.max(1, fromSpan))) * 10) / 10;
  }
  return [axis(anchor[0], source.pivot[0], source.width, target.pivot[0], target.width),
    axis(anchor[1], source.pivot[1], source.height, target.pivot[1], target.height)];
}

export function spritePixelDifference(previous, current) {
  let visible = 0;
  let changed = 0;
  const mask = new Uint8ClampedArray(current.length);
  for (let offset = 0; offset < current.length; offset += 4) {
    const before = previous[offset + 3], after = current[offset + 3];
    if (!Math.max(before, after)) continue;
    visible++;
    let colors = 0;
    for (let channel = 0; channel < 3; channel++) colors = Math.max(colors, Math.abs(previous[offset + channel] * before - current[offset + channel] * after) / 255);
    if (Math.max(Math.abs(before - after), colors) < 15) continue;
    changed++;
    mask.set(after >= before ? [106, 234, 224, 140] : [255, 118, 155, 145], offset);
  }
  return { mask, changed, visible };
}
