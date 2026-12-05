export function referenceFrameTimes(timing, duration) {
  const times = timing?.frameTimesMs;
  if (!(duration > 0) || !Array.isArray(times) || times.length < 1 || times.length > 600_000
    || times.some((time, index) => !Number.isFinite(time) || time < 0 || time >= duration * 1000 || time <= (times[index - 1] ?? -1))) {
    throw new TypeError('올바른 순서의 프레임 시작 시간(frameTimesMs)이 필요합니다.');
  }
  return times;
}

export function referenceFrameAt(times, time) {
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (times[middle] <= time + 1e-6) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export function referenceVideo(panel, save) {
  const get = (key) => panel.querySelector(`[data-reference-${key}]`);
  const video = get('video');
  const file = get('file');
  const frameFile = get('frame-file');
  const position = get('position');
  const fps = get('fps');
  const offset = get('offset');
  const follow = get('follow');
  const list = get('notes');
  const note = get('note');
  const status = get('status');
  let url;
  let records = [];
  let frameTimes;

  function showMediaStatus() {
    const length = Number.isFinite(video.duration) ? `${video.duration.toFixed(2)}초` : '길이 미정';
    status.value = `${video.videoWidth}×${video.videoHeight} · ${length}${frameTimes ? ` · 프레임 시간 ${frameTimes.length}개` : ''}`;
  }

  function showPosition() {
    const time = video.currentTime * 1000;
    const frame = frameTimes ? referenceFrameAt(frameTimes, time) : -1;
    position.value = frame >= 0 ? frameTimes[frame] : Math.round(time);
  }

  function seek(seconds) {
    if (!video.readyState || !Number.isFinite(seconds)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, seconds));
    showPosition();
  }

  function renderNotes() {
    list.replaceChildren(...records.map((record) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.className = 'button subtle compact';
      button.type = 'button';
      button.textContent = `${record.time}${record.end === '' ? '' : `–${record.end}`}ms · ${record.note}`;
      button.addEventListener('click', () => { follow.checked = false; video.pause(); seek(record.time / 1000); });
      item.append(button);
      return item;
    }));
    get('export').disabled = !records.length;
  }

  file.addEventListener('change', () => {
    video.pause();
    if (url) URL.revokeObjectURL(url);
    const media = file.files[0];
    url = media && URL.createObjectURL(media);
    records = [];
    frameTimes = undefined;
    frameFile.value = '';
    frameFile.disabled = true;
    fps.disabled = false;
    renderNotes();
    follow.checked = false;
    if (url) video.src = url;
    else { video.removeAttribute('src'); video.load(); }
    video.hidden = !url;
    status.value = url ? '동영상 확인 중' : '';
  });
  video.addEventListener('loadedmetadata', () => {
    position.value = 0;
    const finite = Number.isFinite(video.duration);
    if (finite) position.max = video.duration * 1000;
    else position.removeAttribute('max');
    get('x').max = video.videoWidth;
    get('y').max = video.videoHeight;
    frameFile.disabled = false;
    showMediaStatus();
  });
  video.addEventListener('error', () => { status.value = '브라우저가 이 동영상 형식을 열 수 없습니다.'; });
  video.addEventListener('timeupdate', () => { if (document.activeElement !== position) showPosition(); });
  frameFile.addEventListener('change', async () => {
    const media = file.files[0];
    const timing = frameFile.files[0];
    if (!media || !video.readyState) return;
    try {
      if (timing?.size > 12 * 1024 * 1024) throw new RangeError('프레임 시간 파일은 최대 12 MiB까지 지원합니다.');
      const input = timing && JSON.parse(await timing.text());
      if (media !== file.files[0] || timing !== frameFile.files[0]) return;
      if (input?.source && input.source !== media.name) throw new TypeError('프레임 시간의 source가 동영상 파일 이름과 다릅니다.');
      frameTimes = timing ? referenceFrameTimes(input, video.duration) : undefined;
      fps.disabled = Boolean(frameTimes);
      showPosition();
      showMediaStatus();
    } catch (error) {
      if (media !== file.files[0] || timing !== frameFile.files[0]) return;
      frameTimes = undefined;
      fps.disabled = false;
      frameFile.value = '';
      showPosition();
      status.value = error.message;
    }
  });
  position.addEventListener('change', () => { follow.checked = false; seek(position.valueAsNumber / 1000); });
  for (const [key, delta] of [['previous', -1], ['next', 1]]) {
    get(key).addEventListener('click', () => {
      if (!fps.reportValidity()) return;
      follow.checked = false;
      video.pause();
      if (frameTimes) {
        const index = Math.max(0, Math.min(frameTimes.length - 1, referenceFrameAt(frameTimes, video.currentTime * 1000) + delta));
        const time = frameTimes[index];
        const after = frameTimes[index + 1] ?? video.duration * 1000;
        seek((time + Math.min(.25, (after - time) / 4)) / 1000);
        return;
      }
      const rate = fps.valueAsNumber;
      seek((Math.round(video.currentTime * rate) + delta) / rate);
    });
  }
  get('mark').addEventListener('click', () => {
    if (!url || !video.readyState || !note.value.trim() || !fps.reportValidity()) return;
    const frame = frameTimes ? referenceFrameAt(frameTimes, video.currentTime * 1000) : -1;
    const time = frameTimes?.[frame] ?? Math.round(video.currentTime * 1000);
    const fields = ['end', 'x', 'y'].map(get);
    if (!fields.every((field) => field.reportValidity())) return;
    const [end, x, y] = fields.map(({ value }) => value === '' ? '' : Number(value));
    if (end !== '' && (end < time || end > video.duration * 1000)) {
      status.value = '끝 시간은 현재 위치부터 영상 종료 사이여야 합니다.';
      return;
    }
    records.push({ time, end, x, y, note: note.value.trim(), fps: frame >= 0 ? '' : fps.valueAsNumber,
      evidence: get('evidence').value, frame: frame + 1 });
    records.sort((a, b) => a.time - b.time);
    note.value = '';
    for (const field of fields) field.value = '';
    renderNotes();
  });
  get('export').addEventListener('click', () => {
    const cell = (raw) => {
      const text = String(raw);
      return `"${(/^[\s=+@-]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
    };
    const indexed = records.some(({ frame }) => frame > 0);
    const header = `source,fps,width,height,start_ms,end_ms,x_px,y_px,evidence,note${indexed ? ',frame' : ''}`;
    const rows = records.map(({ time, end, x, y, note: annotation, fps: rate, evidence, frame }) =>
      [file.files[0].name, rate, video.videoWidth, video.videoHeight, time, end, x, y, evidence, annotation, ...(indexed ? [frame || ''] : [])].map(cell).join(','));
    save([header, ...rows].join('\n') + '\n', 'text/csv', 'reference-notes.csv');
  });
  return {
    sync(time, playing) {
      if (!follow.checked || !video.readyState) return;
      const target = Math.max(0, Math.min(video.duration, time + (offset.valueAsNumber || 0) / 1000));
      const shouldPlay = playing && target < video.duration;
      if (Math.abs(video.currentTime - target) > (shouldPlay && !video.paused ? 0.14 : 0.003)) seek(target);
      if (!shouldPlay && !video.paused) video.pause();
      if (shouldPlay && video.paused) video.play().catch(() => {});
    },
  };
}
