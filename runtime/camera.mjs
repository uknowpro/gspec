import { clockElapsed } from './clocks.mjs';
import { easings } from './motion.mjs';
import { mixColor, mixHexColor } from './color.mjs';

const neutral = { time: 0, x: 0, y: 0, scale: 100, color: '#FFFFFF', opacity: 0, ease: 'linear' };
const groupedTracks = new WeakMap();

export function planCamera(keys, markers) {
  if (!keys?.length) return undefined;
  const planned = keys.map(({ at, sync, offset, x, y, scale, color, opacity, ease, angle, cameraGroup, weight }, sourceIndex) => ({
    sourceIndex, time: sync ? markers.get(sync.slice(1)) + offset : at, x, y, scale, color, opacity, ease,
    ...(angle !== undefined && { angle }), ...(cameraGroup && { cameraGroup }), ...(weight !== undefined && { weight }),
  })).sort((a, b) => a.time - b.time);
  if (planned.some(({ cameraGroup, weight }) => cameraGroup || weight !== undefined)) return planned;
  return planned[0].time ? [neutral, ...planned] : planned;
}

function sampleTrack(keys, plan, time, hex) {
  const next = keys.findIndex((key) => key.time > time);
  if (next < 1) return next === 0 ? keys[0] : keys.at(-1);
  const from = keys[next - 1];
  const to = keys[next];
  const clock = plan.clocks?.camera;
  const progress = easings[to.ease](clockElapsed(clock, from.time, time) / clockElapsed(clock, from.time, to.time));
  const angle = (from.angle ?? 0) + ((to.angle ?? 0) - (from.angle ?? 0)) * progress;
  const weight = (from.weight ?? 100) + ((to.weight ?? 100) - (from.weight ?? 100)) * progress;
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress,
    scale: from.scale + (to.scale - from.scale) * progress, opacity: from.opacity + (to.opacity - from.opacity) * progress,
    ...(angle && { angle }), ...(hex && { weight }),
    color: (hex ? mixHexColor : mixColor)(from.color, to.color, progress) };
}

export function cameraAt(plan, milliseconds) {
  const keys = plan.cameraTrack;
  if (!keys?.length || plan.interruption && milliseconds >= plan.interruption.at) return undefined;
  const time = plan.loop ? milliseconds % plan.duration : Math.min(milliseconds, plan.duration);
  if (plan.attack && time >= plan.attack.cap) return undefined;
  let tracks = groupedTracks.get(keys);
  if (!tracks) {
    tracks = new Map();
    if (keys.some(({ cameraGroup, weight }) => cameraGroup || weight !== undefined)) {
      for (const key of keys) {
        const group = key.cameraGroup ?? '';
        if (!tracks.has(group)) tracks.set(group, key.time > 0 ? [{ ...neutral, weight: group ? 0 : 100 }] : []);
        tracks.get(group).push(key);
      }
    }
    groupedTracks.set(keys, tracks);
  }
  if (!tracks.size) return sampleTrack(keys, plan, time, false);
  const values = [...tracks.values()].map((track) => sampleTrack(track, plan, time, true));
  const total = Math.max(100, values.reduce((sum, value) => sum + (value.weight ?? 100), 0));
  const weighted = (field, initial = 0) => initial + values.reduce((sum, value) =>
    sum + ((value[field] ?? initial) - initial) * (value.weight ?? 100), 0) / total;
  let color = neutral.color, seen = 0;
  for (const value of values) {
    const weight = value.opacity * (value.weight ?? 100);
    seen += weight;
    if (seen) color = mixHexColor(color, value.color, weight / seen);
  }
  return { x: weighted('x'), y: weighted('y'), scale: weighted('scale', 100),
    angle: weighted('angle'), opacity: weighted('opacity'), color };
}
