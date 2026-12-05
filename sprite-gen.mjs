import { normalizeSprite, spriteLimits } from './sprites.mjs';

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
