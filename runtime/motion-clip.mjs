import { normalizeSprite } from './sprites.mjs';

export const clipPlayback = ['once', 'hold', 'loop', 'pingpong', 'staged'];

export function prepareMotionClip(source, spec, cells) {
  const strip = [];
  for (const { frame, duration, repeat } of cells) {
    if (!source.frames[frame - 1]) throw new RangeError(`Motion clip source frame ${frame} is unavailable.`);
    for (let index = 0; index < repeat; index++) strip.push({ ...source.frames[frame - 1], duration });
  }
  return normalizeSprite({ ...source, frames: strip, playback: spec.clipPlayback, markers: [], ...(spec.clipPlayback === 'staged' && {
    loopRange: { from: spec.loopFrom - 1, to: spec.loopTo - 1 },
  }) });
}

export function motionClipTimes(clip, length) {
  const times = new Set([0]);
  const starts = clip.frames.map(({ start }) => start);
  const add = (items, base, end) => {
    for (const start of items) if (start + base < end) {
      times.add(Number((start + base).toFixed(3)));
      if (times.size > 5000) throw new RangeError('The motion export has more than 5000 frames.');
    }
  };
  if (clip.playback === 'staged') {
    const left = starts[clip.loopRange.from], right = starts[clip.loopRange.to + 1];
    const release = Math.max(0, length - (clip.duration - right));
    add(starts.filter((start) => start < left), 0, release);
    const body = starts.slice(clip.loopRange.from, clip.loopRange.to + 1).map((start) => start - left);
    for (let base = left; base < release; base += right - left) add(body, base, release);
    add(starts.slice(clip.loopRange.to + 1).map((start) => start - right), release, length);
  } else if (clip.playback === 'loop' || clip.playback === 'pingpong') {
    let cycle = clip.duration;
    if (clip.playback === 'pingpong' && clip.frames.length > 2) {
      const reverse = clip.frames.slice(1, -1).reverse();
      for (const frame of reverse) { starts.push(cycle); cycle += frame.duration; }
    }
    for (let base = 0; base < length; base += cycle) add(starts, base, length);
  } else {
    add(starts, 0, length);
    if (clip.playback === 'once' && clip.duration < length) times.add(clip.duration);
  }
  return [...times].filter((time) => time < length).sort((a, b) => a - b);
}
