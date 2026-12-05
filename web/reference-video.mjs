export function referenceVideo(panel, save) {
  const get = (key) => panel.querySelector(`[data-reference-${key}]`);
  const video = get('video');
  const file = get('file');
  const position = get('position');
  const fps = get('fps');
  const offset = get('offset');
  const follow = get('follow');
  const list = get('notes');
  const note = get('note');
  const status = get('status');
  let url;
  let records = [];

  function seek(seconds) {
    if (!video.readyState || !Number.isFinite(seconds)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, seconds));
    position.value = Math.round(video.currentTime * 1000);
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
    if (finite) position.max = Math.round(video.duration * 1000);
    else position.removeAttribute('max');
    get('x').max = video.videoWidth;
    get('y').max = video.videoHeight;
    status.value = `${video.videoWidth}×${video.videoHeight} · ${finite ? `${video.duration.toFixed(2)}초` : '길이 미정'}`;
  });
  video.addEventListener('error', () => { status.value = '브라우저가 이 동영상 형식을 열 수 없습니다.'; });
  video.addEventListener('timeupdate', () => { if (document.activeElement !== position) position.value = Math.round(video.currentTime * 1000); });
  position.addEventListener('change', () => { follow.checked = false; seek(position.valueAsNumber / 1000); });
  for (const [key, delta] of [['previous', -1], ['next', 1]]) {
    get(key).addEventListener('click', () => {
      if (!fps.reportValidity()) return;
      follow.checked = false;
      video.pause();
      const rate = fps.valueAsNumber;
      seek((Math.round(video.currentTime * rate) + delta) / rate);
    });
  }
  get('mark').addEventListener('click', () => {
    if (!url || !video.readyState || !note.value.trim() || !fps.reportValidity()) return;
    const time = Math.round(video.currentTime * 1000);
    const fields = ['end', 'x', 'y'].map(get);
    if (!fields.every((field) => field.reportValidity())) return;
    const [end, x, y] = fields.map(({ value }) => value === '' ? '' : Number(value));
    if (end !== '' && (end < time || end > video.duration * 1000)) {
      status.value = '끝 시간은 현재 위치부터 영상 종료 사이여야 합니다.';
      return;
    }
    records.push({ time, end, x, y, note: note.value.trim(), fps: fps.valueAsNumber, evidence: get('evidence').value });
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
    const rows = records.map(({ time, end, x, y, note: annotation, fps: rate, evidence }) =>
      [file.files[0].name, rate, video.videoWidth, video.videoHeight, time, end, x, y, evidence, annotation].map(cell).join(','));
    save(['source,fps,width,height,start_ms,end_ms,x_px,y_px,evidence,note', ...rows].join('\n') + '\n', 'text/csv', 'reference-notes.csv');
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
