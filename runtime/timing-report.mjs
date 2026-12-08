import { eventAudioDuration, eventAudioStart } from './audio.mjs';
import { motionPoint } from './motion.mjs';
import { runtimeMarkers } from './runtime.mjs';
import { scheduledPoses } from './motion-state.mjs';

export function timingReport(plan, { spriteClips = {}, audioAssets = new Map() } = {}) {
  const rows = [];
  for (const marker of runtimeMarkers(plan, spriteClips)) {
    rows.push({ type: 'marker', name: marker.name, start: marker.timeMs, end: marker.timeMs, x: '', y: '' });
  }
  for (const { at, hold, motion } of plan.impacts) {
    rows.push({ type: 'hold', name: motion ?? '', start: at, end: Math.min(plan.duration, at + hold), x: '', y: '' });
  }
  for (const motion of plan.motions ?? []) {
    for (const time of scheduledPoses(motion)) {
      const { x, y } = motionPoint(motion, time, { x: 0, y: 0 });
      rows.push({ type: 'pose', name: motion.name, start: time, end: time, x, y });
    }
  }
  for (const { state, start, end } of plan.states ?? []) rows.push({ type: 'state', name: state, start, end, x: '', y: '' });
  for (const { state, when, start, end } of plan.transitionWindows ?? []) {
    rows.push({ type: 'transition_window', name: `${state}.${when}`, start, end, x: '', y: '' });
  }
  for (const { from, to, event, at, availableAt, reason } of plan.transitionDecisions ?? []) {
    rows.push({ type: `transition_${reason}`, name: [from, event, to].filter(Boolean).join('.'), start: at, end: availableAt ?? at, x: '', y: '' });
  }
  for (const { name, motion, start, end } of plan.phases ?? []) {
    rows.push({ type: 'motion_phase', name: `${motion}.${name}`, start, end, x: '', y: '' });
  }
  for (const { sourceIndex, time, x, y } of plan.cameraTrack ?? []) {
    if (sourceIndex !== undefined) rows.push({ type: 'camera', name: String(sourceIndex + 1), start: time, end: time, x, y });
  }
  for (const event of plan.events) {
    const { name, id, time, x, y } = event;
    if (event.visual !== 'none') rows.push({ type: 'visual', name: name ?? id, start: time,
      end: Math.min(plan.duration, time + (event.visualDuration ?? event.activeFor)), x, y });
    const duration = eventAudioDuration(event, audioAssets, plan);
    const start = eventAudioStart(event, audioAssets, plan);
    if (duration && start < plan.duration && start + duration > 0) rows.push({ type: 'audio', name: name ?? id, start: Math.max(0, start),
      end: Math.min(plan.duration, start + duration), x, y });
  }
  return rows.sort((a, b) => a.start - b.start || a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
}

export function timingCSV(rows) {
  const format = (value) => typeof value === 'number' ? String(Number(value.toFixed(4))) : value;
  const cell = (value) => `"${format(value).replaceAll('"', '""')}"`;
  return ['type,name,start_ms,end_ms,x_px,y_px', ...rows.map(({ type, name, start, end, x, y }) =>
    [type, name, start, end, x, y].map(cell).join(','))].join('\n') + '\n';
}
