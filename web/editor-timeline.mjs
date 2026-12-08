import { eventAudioDuration, eventAudioStart } from '../runtime/audio.mjs';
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

export function cueFolders(cues) {
  const root = { path: '', entries: [], children: new Map() };
  cues.forEach((cue, index) => {
    let parent = root;
    for (const part of cue.folder?.split('/') ?? []) {
      if (!parent.children.has(part)) parent.children.set(part, {
        name: part, path: parent.path ? parent.path + '/' + part : part, entries: [], children: new Map(),
      });
      parent = parent.children.get(part);
    }
    parent.entries.push([index, cue]);
  });
  return root;
}

function groupEntries(group) {
  return [...group.entries, ...[...group.children.values()].flatMap(groupEntries)];
}

function editLane(region, track, lane, timelineMs, complete) {
  let drag;
  let moved = false;
  const initialWidth = region.style.width;
  region.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.shiftKey) return;
    const width = track.getBoundingClientRect().width;
    if (!width) return;
    const resize = region.dataset.kind === 'visual' && event.clientX >= region.getBoundingClientRect().right - 9;
    drag = { id: event.pointerId, x: event.clientX, width, key: resize ? 'lifetime' : 'at', delta: 0 };
    region.setPointerCapture(event.pointerId);
  });
  region.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    const shift = event.clientX - drag.x;
    if (!moved && Math.abs(shift) < 3) return;
    moved = true;
    drag.delta = shift * timelineMs / drag.width;
    if (drag.key === 'lifetime') region.style.width = Math.max(0, (lane.end - lane.start + drag.delta) * 100 / timelineMs) + '%';
    else region.style.transform = `translateX(${shift}px)`;
  });
  function finish(event, commit) {
    if (drag?.id !== event.pointerId) return;
    const { key, delta } = drag;
    drag = undefined;
    region.style.transform = '';
    region.style.width = initialWidth;
    if (commit && moved) complete(key, delta, key === 'at' ? lane.start : lane.end);
    setTimeout(() => { moved = false; }, 0);
  }
  region.addEventListener('pointerup', (event) => finish(event, true));
  region.addEventListener('pointercancel', (event) => finish(event, false));
  return () => moved;
}

function inactiveReason(cue, timeline) {
  const scene = timeline.scene;
  return [cue.onState && '상태 ' + cue.onState, cue.onPhase && '구간 ' + cue.onPhase,
    cue.when && cue.when !== 'any' && '입력 ' + cue.when, cue.material && cue.material !== 'any' && '표면 ' + cue.material,
    cue.spawnFrom && '발생원 ' + cue.spawnFrom, cue.sync && '동기화 ' + cue.sync,
    cue.target === 'attached' && cue.anchor && '부착 ' + cue.anchor,
    scene?.event && '현재 입력 ' + scene.event].filter(Boolean).join(' · ');
}

export function drawLayerTracks({ tracks, markers, cues, timeline, duration, selection, folders, onFolder, onGroup, sprites, audioAssets, onCue, seek, onMarker, onCamera, onCueEdit, keyframes, onKeyEdit, onDuel, differences }) {
  tracks.replaceChildren();
  markers.replaceChildren();
  if (!timeline || !duration) return [];
  const percent = (milliseconds) => Math.min(100, Math.max(0, milliseconds / 10 / duration));
  const cueKeys = new Map();
  for (const key of keyframes ?? []) {
    if (!cueKeys.has(key.cue)) cueKeys.set(key.cue, []);
    cueKeys.get(key.cue).push(key);
  }
  const layers = new Map();
  for (const event of timeline.events) {
    const index = Number(event.id.split(':', 1)[0]);
    const sound = eventAudioDuration(event, audioAssets, timeline);
    const visual = event.visual === 'none' ? 0 : event.visualDuration ?? event.activeFor;
    for (const [kind, length, scheduled] of [['visual', visual, event.time], ['audio', sound, eventAudioStart(event, audioAssets, timeline)]]) {
      if (!length) continue;
      const start = Math.max(0, scheduled);
      const end = scheduled + length;
      if (end <= start) continue;
      const id = `${index}:${kind}`;
      if (!layers.has(id)) layers.set(id, new Map());
      const visits = layers.get(id);
      const lane = visits.get(event.stateStart);
      if (lane) {
        lane.start = Math.min(start, lane.start);
        lane.end = Math.max(end, lane.end);
      } else visits.set(event.stateStart, { start, end, time: event.time, segments: event.segments });
    }
  }
  const rows = document.createDocumentFragment();
  if (timeline.transitionWindows?.length) {
    const label = document.createElement('span');
    label.className = 'track-label';
    label.textContent = '전이 허용 구간';
    const track = document.createElement('div');
    track.className = 'track lane-track';
    for (const { state, when, to, start, end } of timeline.transitionWindows) {
      const region = document.createElement('button');
      region.type = 'button';
      region.className = 'lane-region';
      region.dataset.kind = 'transition';
      region.style.left = `min(${percent(start)}%, calc(100% - 28px))`;
      region.style.width = `${percent(end) - percent(start)}%`;
      region.title = `${state} → ${to} · ${when} · ${Math.round(start)}–${Math.round(end)} ms`;
      region.setAttribute('aria-label', region.title);
      region.addEventListener('click', () => seek(start / 1000, false));
      track.append(region);
    }
    rows.append(label, track);
  }
  if (timeline.transitionDecisions?.length) {
    const label = document.createElement('span');
    label.className = 'track-label';
    label.textContent = '입력 판단';
    const track = document.createElement('div');
    track.className = 'track lane-track';
    const reasons = { accepted: '승인', buffered: '대기', superseded: '새 입력으로 교체', event: '일치하는 이벤트 없음',
      speed: '필요 속도 미달', window: '전이 허용 구간 밖' };
    for (const { from, to, event, at, availableAt, reason } of timeline.transitionDecisions) {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'lane-marker';
      marker.dataset.kind = 'transition';
      marker.style.left = `clamp(0px, calc(${percent(at)}% - 14px), calc(100% - 28px))`;
      marker.title = `${from} · ${event} · ${reasons[reason]}${to ? ` · ${to}` : ''}${availableAt ? ` · ${availableAt}ms` : ''}`;
      marker.setAttribute('aria-label', marker.title);
      marker.addEventListener('click', () => seek(at / 1000, false));
      track.append(marker);
    }
    rows.append(label, track);
  }
  if (timeline.beamDuel) {
    const label = document.createElement('span');
    label.className = 'track-label';
    label.textContent = '빔 대치점';
    const track = document.createElement('div');
    track.className = 'track lane-track';
    for (const [index, { at }] of timeline.beamDuel.points.entries()) {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'lane-marker';
      marker.dataset.kind = 'transition';
      marker.style.left = `clamp(0px, calc(${percent(at)}% - 14px), calc(100% - 28px))`;
      marker.title = `대치점 · ${at} ms`;
      marker.setAttribute('aria-label', marker.title);
      marker.addEventListener('click', () => {
        seek(at / 1000, false);
        onDuel?.(index);
      });
      track.append(marker);
    }
    rows.append(label, track);
  }
  if (timeline.phases?.length) {
    const label = document.createElement('span');
    label.className = 'track-label';
    label.textContent = '모션 구간';
    const track = document.createElement('div');
    track.className = 'track lane-track';
    for (const { name, motion, start, end } of timeline.phases) {
      const region = document.createElement('button');
      region.type = 'button';
      region.className = 'lane-region';
      region.dataset.kind = 'motion';
      region.style.left = `min(${percent(start)}%, calc(100% - 28px))`;
      region.style.width = `${percent(end) - percent(start)}%`;
      region.title = `${motion} · ${name} · ${start}–${end} ms`;
      region.setAttribute('aria-label', region.title);
      region.addEventListener('click', () => seek(start / 1000, false));
      track.append(region);
    }
    rows.append(label, track);
  }
  for (const motion of timeline.motions ?? []) {
    const label = document.createElement('span');
    label.className = 'track-label';
    label.textContent = motion.name;
    const track = document.createElement('div');
    track.className = 'track lane-track';
    for (const { at, end } of motion.holds ?? []) {
      const hold = document.createElement('button');
      hold.type = 'button';
      hold.className = 'lane-region';
      hold.dataset.kind = 'hold';
      hold.style.left = `min(${percent(at)}%, calc(100% - 28px))`;
      hold.style.width = `${percent(end) - percent(at)}%`;
      hold.title = `${motion.name} 히트스톱 · ${Math.round(at)}–${Math.round(Math.min(end, timeline.duration))} ms`;
      hold.setAttribute('aria-label', hold.title);
      hold.addEventListener('click', () => seek(at / 1000, false));
      track.append(hold);
    }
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
    if (motion.root) {
      const rootLabel = document.createElement('span');
      rootLabel.className = 'track-label';
      rootLabel.textContent = `${motion.name} 루트`;
      const rootTrack = document.createElement('div');
      rootTrack.className = 'track lane-track';
      for (const time of scheduledPoses({ ...motion, poses: motion.root }).slice(0, 240)) {
        const key = document.createElement('button');
        key.className = 'lane-marker pose-marker';
        key.type = 'button';
        key.style.left = `clamp(0px, calc(${percent(time)}% - 14px), calc(100% - 28px))`;
        key.title = `${motion.name} 루트 · ${Math.round(time)} ms`;
        key.setAttribute('aria-label', key.title);
        key.addEventListener('click', () => seek(time / 1000, false));
        rootTrack.append(key);
      }
      rows.append(rootLabel, rootTrack);
    }
  }
  if (timeline.cameraTrack?.length) {
    const label = document.createElement('span');
    label.className = 'track-label';
    label.textContent = '카메라';
    const track = document.createElement('div');
    track.className = 'track lane-track';
    for (const { sourceIndex, time } of timeline.cameraTrack) {
      if (sourceIndex === undefined) continue;
      const key = document.createElement('button');
      key.className = 'lane-marker camera-marker';
      key.type = 'button';
      key.style.left = `clamp(0px, calc(${percent(time)}% - 14px), calc(100% - 28px))`;
      key.title = `카메라 키 ${sourceIndex + 1} · ${Math.round(time)} ms`;
      key.setAttribute('aria-label', key.title);
      key.addEventListener('click', () => onCamera(sourceIndex, time / 1000));
      track.append(key);
    }
    rows.append(label, track);
  }
  function drawGroup(group, depth) {
    if (group.path) {
      const indexes = groupEntries(group).map(([index]) => index);
      const header = document.createElement('button');
      header.type = 'button';
      header.className = 'button subtle compact track-folder';
      header.dataset.folder = group.path;
      const open = !folders?.has(group.path);
      header.setAttribute('aria-expanded', String(open));
      header.textContent = group.name + ' · ' + indexes.length;
      header.title = group.path;
      header.addEventListener('click', () => onFolder(group.path));
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'button subtle compact';
      select.textContent = '그룹 선택';
      select.setAttribute('aria-label', group.path + ' 그룹 선택');
      select.addEventListener('click', () => onGroup?.(indexes));
      const row = document.createElement('div');
      row.className = 'track-folder-row';
      row.style.paddingInlineStart = depth * 12 + 'px';
      row.append(header, select);
      rows.append(row);
      if (!open) return;
    }
    for (const [index, cue] of group.entries) {
      const name = cueName(cue, index);
      const kind = cueKind(cue);
      for (const channel of kind === 'mixed' ? ['visual', 'audio'] : [kind]) {
        const visits = layers.get(`${index}:${channel}`);
        const label = document.createElement('span');
        label.className = 'track-label';
        const changed = differences?.get(index);
        if (changed) label.dataset.cueChange = changed;
        const channelName = channel === 'visual' ? '시각' : channel === 'audio' ? '효과음' : '';
        if (channelName) {
          const dot = document.createElement('i');
          dot.className = channel === 'visual' ? 'effect-dot' : 'sound-dot';
          dot.setAttribute('aria-hidden', 'true');
          label.append(dot);
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button subtle compact';
        button.dataset.cue = index;
        button.textContent = name;
        const title = channelName ? `${name} · ${channelName}` : name;
        const reason = !visits && inactiveReason(cue, timeline);
        button.title = (visits ? title : `${title} · 현재 입력에서 실행되지 않음${reason ? ' · ' + reason : ''}`) +
          (changed ? ' · 비교에서 ' + ({ added: '추가', removed: '제외', keys: '키프레임 변경', changed: '값 변경' })[changed] : '');
        button.setAttribute('aria-label', button.title);
        button.addEventListener('click', (event) => {
          onCue(index, false, event.shiftKey);
          const first = visits?.values().next().value;
          if (!event.shiftKey && first) seek(first.start / 1000, false);
        });
        label.append(button);
        const track = document.createElement('div');
        track.className = 'track lane-track';
        track.toggleAttribute('data-inactive', !visits);
        for (const lane of visits?.values() ?? []) {
          if (lane.start >= duration * 1000) continue;
          const region = document.createElement('button');
          region.type = 'button';
          region.className = 'lane-region';
          region.dataset.cue = index;
          region.dataset.kind = channel;
          region.style.left = `min(${percent(lane.start)}%, calc(100% - 28px))`;
          region.style.width = `${percent(lane.end) - percent(lane.start)}%`;
          const end = Math.min(duration * 1000, lane.end);
          region.title = `${title} · ${Math.round(lane.start)}–${Math.round(end)} ms`;
          region.setAttribute('aria-label', region.title);
          const draggable = onCueEdit && !cue.component && !cue.onState && !cue.onPhase && !cue.field;
          region.toggleAttribute('data-editable', Boolean(draggable));
          const moved = draggable ? editLane(region, track, lane, duration * 1000,
            (key, delta, time) => onCueEdit(index, key, delta, time)) : () => false;
          region.addEventListener('click', (event) => {
            if (moved()) return;
            onCue(index, false, event.shiftKey);
            if (!event.shiftKey) seek(lane.start / 1000, false);
          });
          track.append(region);
          for (const { at, length, active } of lane.segments ?? []) {
            const start = Math.max(lane.start, lane.time + at);
            const end = Math.min(lane.end, lane.time + at + length);
            if (start >= end) continue;
            const segment = document.createElement('span');
            segment.className = 'lane-segment';
            segment.classList.toggle('inactive', !active);
            segment.style.left = `${percent(start)}%`;
            segment.style.width = `${percent(end) - percent(start)}%`;
            segment.setAttribute('aria-hidden', 'true');
            track.append(segment);
          }
        }
        const first = visits?.values().next().value;
        if (first && (channel === kind || channel === 'visual') && !cue.onState && !cue.onPhase && !cue.field) {
          for (const entry of cueKeys.get(cue.name) ?? []) {
            const time = first.time + entry.at;
            if (time > timeline.duration) continue;
            const key = document.createElement('button');
            key.type = 'button';
            key.className = 'lane-marker cue-key-marker';
            key.dataset.cue = index;
            if (changed === 'keys') key.dataset.keyChange = 'true';
            key.toggleAttribute('data-editable', Boolean(onKeyEdit && !entry.component));
            key.style.left = `clamp(0px, calc(${percent(time)}% - 6px), calc(100% - 12px))`;
            key.title = `${name} · ${entry.property} · ${Math.round(time)} ms`;
            key.setAttribute('aria-label', key.title);
            const moved = key.hasAttribute('data-editable') ? editLane(key, track, { start: time, end: time }, duration * 1000,
              (_, delta) => onKeyEdit(entry, first.time, delta, index)) : () => false;
            key.addEventListener('click', () => {
              if (moved()) return;
              onCue(index);
              seek(time / 1000, false);
            });
            track.append(key);
          }
        }
        rows.append(label, track);
      }
    }
    for (const child of group.children.values()) drawGroup(child, depth + 1);
  }
  drawGroup(cueFolders(cues), -1);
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
  return events.map(({ timeMs }) => timeMs / 1000);
}
