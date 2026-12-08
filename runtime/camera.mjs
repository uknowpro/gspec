import { clockElapsed } from './clocks.mjs';
import { easings } from './motion.mjs';
import { mixColor, mixHexColor } from './color.mjs';
import { hostAnchorAt } from './anchor-track.mjs';

const neutral = { time: 0, x: 0, y: 0, scale: 100, color: '#FFFFFF', opacity: 0, ease: 'linear' };
const groupedTracks = new WeakMap();

export function planCamera(keys, markers, view) {
  if (!keys?.length) return undefined;
  const planned = keys.flatMap(({ at, sync, offset, x, y, scale, color, opacity, ease, angle, cameraGroup, weight, cameraView,
    frameFrom, frameTo, safeInset, cameraCut, focusAnchor, focusBlur, focusAperture }, sourceIndex) => {
    if (cameraView && cameraView !== view) return [];
    return [{
    sourceIndex, time: sync ? markers.get(sync.slice(1)) + offset : at, x, y, scale, color, opacity, ease,
    ...(angle !== undefined && { angle }), ...(cameraGroup && { cameraGroup }), ...(weight !== undefined && { weight }),
    ...(frameFrom && { frameFrom }), ...(frameTo && { frameTo }), ...(safeInset != null && { safeInset }),
    ...(cameraCut && { cameraCut }), ...(focusAnchor && { focusAnchor }), ...(focusBlur != null && { focusBlur }),
    ...(focusAperture != null && { focusAperture }),
    }];
  }).sort((a, b) => a.time - b.time);
  if (!planned.length) return undefined;
  if (planned.some(({ cameraGroup, weight }) => cameraGroup || weight !== undefined)) return planned;
  return planned[0].time ? [neutral, ...planned] : planned;
}

export function cameraViewport(plan, aspect = plan.width / plan.height) {
  const width = Math.min(plan.width, plan.height * aspect);
  const height = Math.min(plan.height, plan.width / aspect);
  return { width, height, x: (plan.width - width) / 2, y: (plan.height - height) / 2 };
}

function cameraAnchor(plan, name, time) {
  const scene = plan.cameraScene;
  if (!name || !scene) return undefined;
  return hostAnchorAt(scene, name, time) ?? (['origin', 'target', 'impact'].includes(name) ? scene[name] : undefined);
}

function framedKey(key, plan, time, aspect) {
  const anchors = [key.frameFrom, key.frameTo].map((name) => cameraAnchor(plan, name, time)).filter(Boolean);
  const focusPoint = key.focusAnchor && cameraAnchor(plan, key.focusAnchor, time);
  if (!anchors.length && !focusPoint) return key;
  const view = cameraViewport(plan, aspect);
  const margin = (key.safeInset ?? 0) / 100;
  const middle = { x: plan.width / 2, y: plan.height / 2 };
  let { x, y, scale } = key;
  if (anchors.length) {
    const center = { x: (anchors[0].x + (anchors[1]?.x ?? anchors[0].x)) / 2 + x,
      y: (anchors[0].y + (anchors[1]?.y ?? anchors[0].y)) / 2 + y };
    const angle = (key.angle ?? 0) * Math.PI / 180;
    const positions = anchors.map(({ x, y }) => ({ x: (x - center.x) * Math.cos(angle) - (y - center.y) * Math.sin(angle),
      y: (x - center.x) * Math.sin(angle) + (y - center.y) * Math.cos(angle) }));
    const horizontal = Math.max(...positions.map(({ x }) => Math.abs(x))) + 0.5;
    const vertical = Math.max(...positions.map(({ y }) => Math.abs(y))) + 0.5;
    scale = Math.min(scale, 100 * view.width * (0.5 - margin) / horizontal, 100 * view.height * (0.5 - margin) / vertical);
    x = center.x - middle.x;
    y = center.y - middle.y;
  }
  return { ...key, x, y, scale, ...(focusPoint && { focusPoint }) };
}

function sampleTrack(keys, plan, time, hex, aspect) {
  const next = keys.findIndex((key) => key.time > time);
  if (next < 1) return framedKey(next === 0 ? keys[0] : keys.at(-1), plan, time, aspect);
  const from = framedKey(keys[next - 1], plan, time, aspect);
  const to = framedKey(keys[next], plan, time, aspect);
  if (to.cameraCut && to.cameraCut !== 'blend') return from;
  const clock = plan.clocks?.camera;
  const progress = easings[to.ease](clockElapsed(clock, from.time, time) / clockElapsed(clock, from.time, to.time));
  const angle = (from.angle ?? 0) + ((to.angle ?? 0) - (from.angle ?? 0)) * progress;
  const weight = (from.weight ?? 100) + ((to.weight ?? 100) - (from.weight ?? 100)) * progress;
  const a = from.focusPoint ?? to.focusPoint, b = to.focusPoint ?? from.focusPoint;
  return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress,
    scale: from.scale + (to.scale - from.scale) * progress, opacity: from.opacity + (to.opacity - from.opacity) * progress,
    ...(angle && { angle }), ...(hex && { weight }), ...(a && b && {
      focusPoint: { x: a.x + (b.x - a.x) * progress, y: a.y + (b.y - a.y) * progress },
      focusBlur: (from.focusBlur ?? 0) + ((to.focusBlur ?? 0) - (from.focusBlur ?? 0)) * progress,
      focusAperture: (from.focusAperture ?? 40) + ((to.focusAperture ?? 40) - (from.focusAperture ?? 40)) * progress,
    }),
    color: (hex ? mixHexColor : mixColor)(from.color, to.color, progress) };
}

function cameraTrackAt(plan, milliseconds, aspect) {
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
  if (!tracks.size) return sampleTrack(keys, plan, time, false, aspect);
  const values = [...tracks.values()].map((track) => sampleTrack(track, plan, time, true, aspect));
  const total = Math.max(100, values.reduce((sum, value) => sum + (value.weight ?? 100), 0));
  const weighted = (field, initial = 0) => initial + values.reduce((sum, value) =>
    sum + ((value[field] ?? initial) - initial) * (value.weight ?? 100), 0) / total;
  let color = neutral.color, seen = 0;
  for (const value of values) {
    const weight = value.opacity * (value.weight ?? 100);
    seen += weight;
    if (seen) color = mixHexColor(color, value.color, weight / seen);
  }
  const focus = values.filter(({ focusPoint, weight }) => focusPoint && weight > 0)
    .sort((a, b) => (b.weight ?? 100) - (a.weight ?? 100))[0];
  return { x: weighted('x'), y: weighted('y'), scale: weighted('scale', 100),
    angle: weighted('angle'), opacity: weighted('opacity'), color,
    ...(focus && { focusPoint: focus.focusPoint, focusBlur: focus.focusBlur, focusAperture: focus.focusAperture }) };
}

export function cameraAt(plan, milliseconds, { aspect } = {}) {
  if (!plan.cameraTrack?.length) return undefined;
  const time = plan.loop ? milliseconds % plan.duration : Math.min(milliseconds, plan.duration);
  const cancel = plan.cameraCancels?.findLast(({ at }) => at <= time);
  const renewed = cancel && plan.cameraTrack.some(({ time: at, cameraCut }) => at > cancel.at && at <= time && cameraCut && cameraCut !== 'blend');
  if (!cancel || renewed) return cameraTrackAt(plan, time, aspect);
  const current = cameraTrackAt(plan, cancel.at, aspect);
  if (!current) return undefined;
  const strength = cancel.returnMs ? (1 - Math.min(1, (time - cancel.at) / cancel.returnMs)) ** 2 : 0;
  return { x: current.x * strength, y: current.y * strength, scale: 100 + (current.scale - 100) * strength,
    angle: (current.angle ?? 0) * strength, color: current.color, opacity: current.opacity * strength,
    ...(current.focusPoint && { focusPoint: current.focusPoint, focusAperture: current.focusAperture, focusBlur: (current.focusBlur ?? 0) * strength }) };
}

export function cameraFraming(plan, time, aspect, features = []) {
  const view = cameraViewport(plan, aspect);
  const key = cameraAt(plan, time, { aspect }) ?? neutral;
  const scale = key.scale / 100, angle = (key.angle ?? 0) * Math.PI / 180;
  const anchors = ['origin', 'target'].map((name) => ({ ...cameraAnchor(plan, name, time), name }));
  return [...anchors, ...features].filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)).map((anchor) => {
    const { name } = anchor;
    const dx = anchor.x - plan.width / 2 - key.x, dy = anchor.y - plan.height / 2 - key.y;
    const x = plan.width / 2 + (dx * Math.cos(angle) - dy * Math.sin(angle)) * scale;
    const y = plan.height / 2 + (dx * Math.sin(angle) + dy * Math.cos(angle)) * scale;
    return { name, x, y, clipped: x < view.x || x > view.x + view.width || y < view.y || y > view.y + view.height };
  });
}

export function screenFlowAngle(plan, time, degrees, tracking = 100) {
  const a = cameraAt(plan, Math.max(0, time - 20));
  const b = cameraAt(plan, time + 20);
  const angle = degrees * Math.PI / 180;
  if (!a || !b || !tracking) return degrees;
  const ratio = tracking / 100;
  return Math.atan2(Math.sin(angle) * 14 - (b.y - a.y) * ratio,
    Math.cos(angle) * 14 - (b.x - a.x) * ratio) * 180 / Math.PI;
}
