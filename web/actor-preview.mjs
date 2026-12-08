import { actorDirections } from '../runtime/actor-rig.mjs';

function signalsFor(text, duration) {
  const rows = text.trim().split(/\r?\n/).filter((row) => row.trim());
  if (!rows.length || rows.length > 64) throw new RangeError('이벤트를 1–64개 입력하세요.');
  return rows.map((row) => {
    const [start, event, speed, extra] = row.trim().split(/\s+/);
    const at = Number(start);
    if (extra || !/^[a-z][\w-]*$/i.test(event ?? '') || !Number.isFinite(at) || at < 0 || at >= duration ||
      (speed != null && (!Number.isFinite(Number(speed)) || Number(speed) < 0))) {
      throw new RangeError('시간(ms), 이벤트, 선택 속도 순서로 입력하세요.');
    }
    return { at, event, ...(speed != null && { speed: Number(speed) }) };
  }).sort((a, b) => a.at - b.at);
}

function thumbnail(entry) {
  const frame = entry?.clip.frames[0];
  if (!frame) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  canvas.setAttribute('aria-hidden', 'true');
  const scale = 28 / Math.max(frame.width, frame.height);
  const width = Math.max(1, Math.round(frame.width * scale));
  const height = Math.max(1, Math.round(frame.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(entry.images[frame.page], frame.x, frame.y, frame.width, frame.height,
    Math.floor((32 - width) / 2), Math.floor((32 - height) / 2), width, height);
  return canvas;
}

export function actorPreview(element, { apply, save, play, edit, moveMarkers, batch, atlas }) {
  const get = (name) => element.querySelector('[data-actor-' + name + ']');
  const facing = get('facing');
  const outfit = get('outfit');
  const report = get('report');
  const rehearsal = get('rehearse');
  const status = get('state');
  const alignment = get('align');
  const timeMarkers = get('markers');
  let plan;
  let alignmentRows = [];

  function showAlignment() {
    const row = alignmentRows.find(({ line }) => line === Number(alignment.elements.line.value));
    for (const key of ['x', 'y', 'layer']) {
      const field = alignment.elements[key];
      field.disabled = !row || !row.fields.includes(key);
      field.value = field.disabled ? '' : row[key] ?? '';
    }
  }
  alignment.elements.line.addEventListener('change', showAlignment);
  alignment.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const row = alignmentRows.find(({ line }) => line === Number(alignment.elements.line.value));
      if (!row) return;
      const settings = Object.fromEntries(row.fields.flatMap((key) => {
        const value = alignment.elements[key].valueAsNumber;
        return Number.isFinite(value) ? [[key, value + (key === 'layer' ? '' : 'px')]] : [];
      }));
      edit(row.line, settings);
      report.value = row.label + ' 적용';
    } catch (error) { report.value = error.message; }
  });
  timeMarkers.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const select = timeMarkers.elements.markers;
      moveMarkers([...select.selectedOptions].map(({ value }) => value), timeMarkers.elements.delta.valueAsNumber);
      report.value = '마커 이동 완료';
    } catch (error) { report.value = error.message; }
  });
  get('jobs').addEventListener('click', () => {
    try {
      batch(plan.actor.outfits);
      report.value = plan.actor.outfits.length + '개 작업 · 프로젝트 루트에 저장';
    } catch (error) { report.value = error.message; }
  });
  get('atlas').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await atlas();
      report.value = '공용 아틀라스 다운로드';
    } catch (error) { report.value = error.message; }
    finally { button.disabled = false; }
  });

  facing.addEventListener('change', () => apply({ direction: actorDirections.indexOf(facing.value) * 45 }));
  outfit.addEventListener('change', () => apply({ outfit: outfit.value || undefined }));
  rehearsal.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const motionSignals = signalsFor(rehearsal.elements.events.value, plan.duration);
      apply({ motionSignals });
      play();
      report.value = motionSignals.length + '개 이벤트 재생';
    } catch (error) { report.value = error.message; }
  });
  get('save').addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      const name = event.currentTarget.elements.name.value;
      save(name, plan.actor.equipped, plan.actor.swatches);
      report.value = name + ' 조합 저장';
    } catch (error) { report.value = error.message; }
  });

  function update(next, sprites, effect) {
    plan = next;
    const actor = plan?.actor;
    element.hidden = !actor;
    if (!actor) return;
    const directions = actorDirections.filter((_, index) => actor.facings === 8 || index % 2 === 0);
    facing.replaceChildren(...directions.map((name) => new Option(name.toUpperCase(), name)));
    facing.value = actor.facing;
    outfit.replaceChildren(new Option('직접 선택', ''), ...actor.outfits.map(({ name }) => new Option(name, name)));
    outfit.value = actor.outfit ?? '';
    outfit.disabled = !actor.outfits.length;
    const available = new Map();
    for (const item of actor.equipment) {
      if (!available.has(item.slot)) available.set(item.slot, []);
      available.get(item.slot).push(item);
    }
    get('slots').replaceChildren(...[...available].map(([slot, items]) => {
      const label = document.createElement('fieldset');
      const heading = document.createElement('legend');
      heading.textContent = slot;
      label.className = 'actor-slot';
      label.disabled = actor.blocked.includes(slot);
      label.append(heading);
      const blockedBy = actor.blockers?.[slot];
      const hiddenBy = actor.occluders?.[slot];
      if (blockedBy || hiddenBy) {
        const reason = document.createElement('small');
        reason.textContent = blockedBy ? `${blockedBy} 장착으로 사용 불가` : `${hiddenBy} 장착으로 이 슬롯이 가려짐`;
        label.append(reason);
      }
      for (const [item, path] of [['', undefined], ...items.map(({ name, sprite }) => [name, sprite])]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button subtle compact';
        button.setAttribute('aria-pressed', String((actor.equipped[slot] ?? '') === item));
        const glyph = thumbnail(sprites?.get(path));
        if (glyph) button.append(glyph);
        button.append(item || '기본');
        button.addEventListener('click', () => apply({ equipment: { [slot]: item || null } }));
        label.append(button);
      }
      return label;
    }));
    get('swatches').replaceChildren(...actor.channels.map((channel) => {
      const label = document.createElement('label');
      const control = document.createElement('input');
      control.type = 'color';
      control.value = actor.swatches[channel] ?? plan.motions.find(({ tintChannel }) => tintChannel === channel)?.color ?? '#FFFFFF';
      control.addEventListener('change', () => apply({ swatches: { [channel]: control.value } }));
      label.append(channel, control);
      return label;
    }));
    const rows = Object.entries(actor.coverage);
    const missing = rows.flatMap(([name, view]) => view.missing.map((facing) => name + '/' + facing));
    get('coverage').value = missing.length ? '기본 스프라이트를 쓰는 방향 ' + missing.join(', ') : actor.facings + '방향 설정';
    const matrix = plan.motions.filter(({ viewSet }) => viewSet)
      .map(({ name, viewSet, clip, playback }) => [name, actor.coverage[viewSet], clip, playback]);
    get('matrix').replaceChildren(...matrix.map(([name, view, clip, playback]) => {
      const row = document.createElement('div');
      row.textContent = name + ' · ' + view.directions.map((direction) =>
        direction.toUpperCase() + (view.missing.includes(direction) ? ' 기본' : view.placeholders[direction] ? ` ← ${view.placeholders[direction].toUpperCase()}` : ' 정의됨')).join(' / ') +
        (clip ? ' · ' + clip.frames.length + '프레임 · ' + playback : '');
      return row;
    }));
    const chosen = alignment.elements.line.selectedOptions[0]?.textContent;
    alignmentRows = [
      ...(effect?.joints ?? []).map((row) => ({ ...row, label: row.motion + ' / ' + row.name, fields: ['x', 'y'] })),
      ...(effect?.poses ?? []).map((row) => ({ ...row, label: row.motion + ' / ' + (row.sync ?? row.at + 'ms'), fields: ['x', 'y', 'layer'] })),
      ...(effect?.actorViews ?? []).map((row) => ({ ...row, label: row.viewSet + ' / ' + row.viewDirection, fields: ['x', 'y', 'layer'] })),
    ];
    alignment.elements.line.replaceChildren(...alignmentRows.map(({ label, line }) => new Option(label, String(line), false, label === chosen)));
    alignment.hidden = !alignmentRows.length;
    showAlignment();
    const previous = new Set([...timeMarkers.elements.markers.selectedOptions].map(({ value }) => value));
    const markerOptions = (effect?.markers ?? []).filter(({ name }) => effect.flight?.land !== '@' + name)
      .map(({ name, at }) => new Option(name + ' · ' + at + 'ms', name, false, previous.has(name)));
    timeMarkers.elements.markers.replaceChildren(...markerOptions);
    timeMarkers.hidden = !markerOptions.length;
    get('jobs').hidden = !actor.outfits.length;
    get('atlas').hidden = !actor.outfits.length;
    rehearsal.hidden = !actor.initial;
  }

  return {
    update,
    paint(time) {
      if (!plan?.actor || !element.open) return;
      const phase = plan.states?.find(({ start, end }) => time >= start && time < end);
      const text = phase ? phase.state + ' · ' + phase.motion : '';
      if (status.value !== text) status.value = text;
    },
  };
}
