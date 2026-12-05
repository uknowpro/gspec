import { eventAudioDuration } from '../runtime/audio.mjs';
import { runtimeMarkers } from '../runtime/runtime.mjs';
import { scheduledPoses } from '../runtime/motion-state.mjs';

export function cueName(cue, index) {
  return cue.name || `레이어 ${index + 1}`;
}

export function cueKind(cue) {
  if (cue.visual !== 'none') return cue.audio === 'none' ? 'visual' : 'mixed';
  return cue.audio === 'none' ? 'inactive' : 'audio';
}

export function setCueSelection(container, index) {
  const selected = index instanceof Set ? index : new Set([index]);
  for (const control of container.querySelectorAll('[data-cue]')) {
    control.setAttribute('aria-pressed', String(selected.has(Number(control.dataset.cue))));
  }
}

export function drawLayerTracks({ tracks, markers, cues, timeline, duration, selection, sprites, audioAssets, onCue, seek, onMarker }) {
  tracks.replaceChildren();
  markers.replaceChildren();
  if (!timeline || !duration) return;
  const percent = (milliseconds) => Math.min(100, Math.max(0, milliseconds / 10 / duration));
  const layers = new Map();
  for (const event of timeline.events) {
    const index = Number(event.id.split(':', 1)[0]);
    const sound = eventAudioDuration(event, audioAssets, timeline);
    const visual = event.visual === 'none' ? 0 : event.visualDuration ?? event.activeFor;
    if (!sound && !visual) continue;
    const delay = sound ? event.delay ?? 0 : 0;
    const start = event.time + (visual ? 0 : delay);
    const end = event.time + Math.max(visual, sound + delay);
    if (!layers.has(index)) layers.set(index, new Map());
    const visits = layers.get(index);
    const lane = visits.get(event.stateStart);
    if (lane) {
      lane.start = Math.min(start, lane.start);
      lane.end = Math.max(end, lane.end);
    } else visits.set(event.stateStart, { start, end, time: event.time, segments: event.segments });
  }
  const rows = document.createDocumentFragment();
  for (const motion of timeline.motions ?? []) {
    const label = document.createElement('span');
    label.className = 'track-label';
    label.textContent = motion.name;
    const track = document.createElement('div');
    track.className = 'track lane-track';
    for (const time of scheduledPoses(motion).slice(0, 240)) {
      const key = document.createElement('button');
      key.className = 'lane-marker pose-marker';
      key.type = 'button';
      key.style.left = `clamp(0px, calc(${percent(time)}% - 14px), calc(100% - 28px))`;
      key.title = `${motion.name} 포즈 · ${Math.round(time)} ms`;
      key.setAttribute('aria-label', key.title);
      key.addEventListener('click', () => seek(time / 1000, false));
      track.append(key);
    }
    rows.append(label, track);
  }
  for (const [index, cue] of cues.entries()) {
    const name = cueName(cue, index);
    const visits = layers.get(index);
    const label = document.createElement('span');
    label.className = 'track-label';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button subtle compact';
    button.dataset.cue = index;
    button.textContent = name;
    button.title = visits ? name : `${name} · 현재 입력에서 실행되지 않음`;
    button.addEventListener('click', (event) => onCue(index, !event.shiftKey, event.shiftKey));
    label.append(button);
    const track = document.createElement('div');
    track.className = 'track lane-track';
    track.toggleAttribute('data-inactive', !visits);
    for (const [stateStart, lane] of visits ?? []) {
      if (lane.start >= duration * 1000) continue;
      const region = document.createElement('button');
      region.type = 'button';
      region.className = 'lane-region';
      region.dataset.cue = index;
      region.dataset.kind = cueKind(cue);
      region.style.left = `min(${percent(lane.start)}%, calc(100% - 28px))`;
      region.style.width = `${percent(lane.end) - percent(lane.start)}%`;
      const end = Math.min(duration * 1000, lane.end);
      const range = `${Math.round(lane.start)}–${Math.round(end)} ms`;
      region.title = `${name} · ${range}`;
      region.setAttribute('aria-label', region.title);
      region.addEventListener('click', (event) => {
        onCue(index, stateStart === undefined && !event.shiftKey, event.shiftKey);
        if (stateStart !== undefined && !event.shiftKey) seek(lane.time / 1000, false);
      });
      track.append(region);
      for (const { at, length, active } of lane.segments ?? []) {
        const rangeStart = lane.time + at;
        if (rangeStart >= lane.end) continue;
        const segment = document.createElement('span');
        segment.className = 'lane-segment';
        segment.classList.toggle('inactive', !active);
        segment.style.left = `${percent(rangeStart)}%`;
        segment.style.width = `${percent(Math.min(lane.end, rangeStart + length)) - percent(rangeStart)}%`;
        segment.setAttribute('aria-hidden', 'true');
        track.append(segment);
      }
    }
    rows.append(label, track);
  }
  tracks.append(rows);
  setCueSelection(tracks, selection);
  const impacts = timeline.impacts.filter(({ at }) => !timeline.markers?.some(({ timeMs }) => timeMs === at));
  const events = [...impacts.map(({ at }) => ({ name: '타격', timeMs: at })), ...runtimeMarkers(timeline, sprites)];
  for (const { name, timeMs, cue } of events) {
    const marker = document.createElement('button');
    marker.type = 'button';
    marker.className = 'lane-marker';
    marker.style.left = `clamp(0px, calc(${percent(timeMs)}% - 14px), calc(100% - 28px))`;
    marker.title = `${name} · ${Math.round(timeMs)} ms`;
    marker.setAttribute('aria-label', marker.title);
    marker.addEventListener('click', () => {
      if (!cue && timeline.markers?.some((entry) => entry.name === name && entry.timeMs === timeMs)) onMarker(name, timeMs / 1000);
      else seek(timeMs / 1000, false);
    });
    markers.append(marker);
  }
}
