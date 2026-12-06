import { normalizeSprite, spriteLimits } from '../runtime/sprites.mjs';

export function isSpriteGenStrip(value) {
  return Number.isInteger(value?.strip?.frames ?? value?.frames) && value?.version !== 1;
}

export function readSpriteGenStrip(descriptor, pages, name) {
  const track = descriptor.strip ?? descriptor;
  const { frames: count, w: width, h: height, end_frame: last = count - 1 } = track;
  const duration = Number.isFinite(track.fps) && track.fps > 0 ? 1000 / track.fps : track.delay_ms;
  if (pages.length !== 1 || !Number.isInteger(count) || count < 1 || count > spriteLimits.frames
    || !Number.isInteger(last) || last < 0 || last >= count || !Number.isInteger(width) || !Number.isInteger(height)
    || pages[0].width !== count * width || pages[0].height !== height) throw new Error('Invalid sprite-gen strip size or frame count.');
  const frames = Array.from({ length: last + 1 }, (_, i) => ({
    page: 0, x: i * width, y: 0, width, height, duration, pivot: track.anchor,
  }));
  const markers = (track.events ?? descriptor.events ?? []).map(({ name, frame }) => ({ name, frame }));
  return normalizeSprite({ version: 1, name, pages, frames, markers, blend: track.blend,
    playback: track.loop ? 'loop' : track.hold_last ? 'hold' : 'once' });
}

export function spriteGenStates(descriptor) {
  return Object.keys(descriptor?.frame_layout?.rows ?? {});
}

export function readSpriteGenAtlas(descriptor, pages, name, requestedState) {
  const layout = descriptor.frame_layout;
  const states = spriteGenStates(descriptor);
  const state = requestedState || states[0];
  const animation = descriptor.animation?.rows?.[state] ?? {};
  if (!states.includes(state)) throw new Error(`Unknown atlas state. Available: ${states.join(', ')}.`);
  if (pages.length !== 1 || layout.sheetWidth !== pages[0].width || layout.sheetHeight !== pages[0].height) {
    throw new Error('The atlas PNG does not match the sprite-gen manifest.');
  }
  const rects = layout.rows[state];
  if (!Array.isArray(rects) || rects.length > spriteLimits.frames
    || (animation.durations_ms != null && (!Array.isArray(animation.durations_ms) || animation.durations_ms.length !== rects.length))) {
    throw new Error('Invalid sprite-gen atlas row.');
  }
  const frames = rects.map(({ x, y, w: width, h: height, id }, i) => ({
    page: 0, x, y, width, height, duration: animation.durations_ms?.[i] ?? 1000 / (animation.fps ?? 6),
    pivot: [width / 2, height], ...(typeof id === 'string' && { id }),
  }));
  return normalizeSprite({ version: 1, name, pages, frames, playback: animation.loop === false ? 'once' : 'loop' });
}
