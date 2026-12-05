import { clockElapsed } from './clocks.mjs';
import { easings } from './motion.mjs';

const neutral = { time: 0, x: 0, y: 0, scale: 100, color: '#FFFFFF', opacity: 0, ease: 'linear' };

export function planCamera(keys, markers) {
  if (!keys?.length) return undefined;
  const planned = keys.map(({ at, sync, offset, x, y, scale, color, opacity, ease }, sourceIndex) => ({
    sourceIndex, time: sync ? markers.get(sync.slice(1)) + offset : at, x, y, scale, color, opacity, ease,
  })).sort((a, b) => a.time - b.time);
  return planned[0].time ? [neutral, ...planned] : planned;
}

function mixColor(from, to, progress) {
  const colors = [];
  for (const channel of [1, 3, 5]) {
    const start = parseInt(from.slice(channel, channel + 2), 16);
    const end = parseInt(to.slice(channel, channel + 2), 16);
    colors.push(Math.round(start + (end - start) * progress));
  }
  return `rgb(${colors.join(' ')})`;
}

export function cameraAt(plan, milliseconds) {
  const keys = plan.cameraTrack;
  if (!keys?.length) return undefined;
  const time = plan.loop ? milliseconds % plan.duration : Math.min(milliseconds, plan.duration);
  const next = keys.findIndex((key) => key.time > time);
  if (next < 1) return next === 0 ? keys[0] : keys.at(-1);
  const from = keys[next - 1];
  const to = keys[next];
  const clock = plan.clocks?.camera;
  const progress = easings[to.ease](clockElapsed(clock, from.time, time) / clockElapsed(clock, from.time, to.time));
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress,
    scale: from.scale + (to.scale - from.scale) * progress, opacity: from.opacity + (to.opacity - from.opacity) * progress,
    color: mixColor(from.color, to.color, progress) };
}
