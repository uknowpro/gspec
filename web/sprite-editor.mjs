import { inspectSpritePixels, projectSpriteAnchor, resolveSpriteEdit, spriteClipTag, spriteEditFor, spriteFrameAt, spriteLimits, spritePalette, spritePixelDifference } from '../runtime/sprites.mjs';
import { spritePicture } from '../runtime/sprite-paint.mjs';
import { decodeSpritePages } from './sprite-project.mjs';

export function spriteEditor({ element, store, onChange, onSave, onOpen }) {
  const find = (selector) => element.querySelector(selector);
  const list = find('[data-frames]');
  const tagPicker = find('[data-sprite-tag]');
  const message = find('[data-edit-status]');
  const panel = find('[data-edit-panel]');
  const history = [];
  let record;
  let path;
  let edit;
  let selected = 0;
  let loading = 0;
  let saving = false;
  let preview;
  let previewAnimation;
  let comparison = false;
  let anchorReview;
  const cropControls = [...panel.querySelectorAll('[data-crop]')];
  const surface = find('[data-sprite-preview]');
  const scratch = document.createElement('canvas');
  const comparisonLayer = document.createElement('canvas');
  const blending = { normal: 'source-over', add: 'lighter', screen: 'screen', multiply: 'multiply' };

  function drawPreview(frame, blend, neighbors = [], previous) {
    if (!preview) return;
    const context = surface.getContext('2d');
    const half = surface.width / 2;
    const { page, x, y, width, height, pivot, flipX } = frame;
    const scale = Math.min((half - 30) / width, (surface.height - 30) / height);
    const difference = find('[data-frame-difference]');
    const contacts = find('[data-foot-contacts]').checked;
    const result = find('[data-frame-difference-value]');
    result.hidden = !difference.checked;
    let mask;
    if (difference.checked && previous) {
      comparisonLayer.width = half;
      comparisonLayer.height = surface.height;
      const pixels = comparisonLayer.getContext('2d', { willReadFrequently: true });
      pixels.imageSmoothingEnabled = false;
      function read(cel) {
        pixels.clearRect(0, 0, half, surface.height);
        pixels.save();
        pixels.translate(half / 2, surface.height / 2);
        if (cel.flipX) pixels.scale(-1, 1);
        const { image, x, y } = spritePicture(preview.images[cel.page], cel);
        pixels.drawImage(image, x, y, cel.width, cel.height,
          -cel.pivot[0] * scale, -cel.pivot[1] * scale, cel.width * scale, cel.height * scale);
        pixels.restore();
        return pixels.getImageData(0, 0, half, surface.height).data;
      }
      const study = spritePixelDifference(read(previous), read(frame));
      pixels.putImageData(new ImageData(study.mask, half, surface.height), 0, 0);
      mask = comparisonLayer;
      result.value = `${((study.visible ? study.changed / study.visible : 0) * 100).toFixed(1)}% 변경 · 현재 윤곽 청록 · 이전 윤곽 분홍`;
    } else if (difference.checked) result.value = '비교할 이전 프레임 없음';
    for (const [i, color] of ['#162132', '#e9e7e1'].entries()) {
      const left = i * half;
      context.save();
      context.fillStyle = color;
      context.fillRect(left, 0, half, surface.height);
      context.beginPath();
      context.rect(left, 0, half, surface.height);
      context.clip();
      context.translate(left + half / 2, surface.height / 2);
      context.imageSmoothingEnabled = false;
      const paint = (cel, opacity, composite) => {
        context.save();
        context.globalAlpha = opacity;
        context.globalCompositeOperation = composite;
        context.scale(cel.flipX ? -1 : 1, 1);
        const { image, x, y } = spritePicture(preview.images[cel.page], cel);
        context.drawImage(image, x, y, cel.width, cel.height,
          -cel.pivot[0] * scale, -cel.pivot[1] * scale, cel.width * scale, cel.height * scale);
        context.restore();
      };
      neighbors.forEach((neighbor) => paint(neighbor, 0.28, 'source-over'));
      paint(frame, 1, blending[blend]);
      if (mask) context.drawImage(mask, -half / 2, -surface.height / 2);
      context.scale(flipX ? -1 : 1, 1);
      for (const [name, [ax, ay]] of Object.entries(frame.anchors ?? {})) {
        const foot = /(?:foot|heel|toe)/i.test(name);
        context.fillStyle = foot ? '#65e3d3' : '#e99b42';
        const x = (ax - pivot[0]) * scale, y = (ay - pivot[1]) * scale;
        context.fillRect(x - 2, y - 2, 4, 4);
        if (foot && contacts) {
          context.fillRect(x - 10, y + 3, 20, 1);
          context.save();
          context.translate(x, y);
          if (flipX) context.scale(-1, 1);
          context.font = '10px sans-serif';
          context.fillStyle = i ? '#133b48' : '#a7ffed';
          context.fillText(name, 5, -4);
          context.restore();
        }
      }
      context.restore();
      context.fillStyle = i ? '#1e2940' : '#b4c7df';
      context.fillRect(left + half / 2 - 4, surface.height / 2, 9, 1);
      context.fillRect(left + half / 2, surface.height / 2 - 4, 1, 9);
    }
    const sampling = Math.min(1, 128 / Math.max(width, height));
    scratch.width = Math.max(1, Math.round(width * sampling));
    scratch.height = Math.max(1, Math.round(height * sampling));
    const pixels = scratch.getContext('2d', { willReadFrequently: true });
    pixels.imageSmoothingEnabled = false;
    pixels.drawImage(preview.images[page], x, y, width, height, 0, 0, scratch.width, scratch.height);
    const { visible, soft, edge, center } = inspectSpritePixels(pixels.getImageData(0, 0, scratch.width, scratch.height).data, scratch.width, scratch.height);
    const output = find('[data-alpha-check]');
    if (!center) {
      output.value = sampling === 1 ? '투명 프레임' : '표본에 보이는 픽셀이 없습니다.';
      return;
    }
    const [cx, cy] = [center[0] * width / scratch.width, center[1] * height / scratch.height];
    output.value = `알파 중심 ${cx.toFixed(1)}, ${cy.toFixed(1)} · 기준점 ${pivot[0]}, ${pivot[1]} · 반투명 ${soft}/${visible} · 경계 접점 ${edge}`;
    context.fillStyle = '#fa8abd';
    for (const left of [0, half]) {
      const x = left + half / 2 + (cx - pivot[0]) * scale * (flipX ? -1 : 1);
      const y = surface.height / 2 + (cy - pivot[1]) * scale;
      if (x >= left + 2 && x < left + half - 2 && y >= 2 && y < surface.height - 2) context.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }

  function refresh() {
    panel.hidden = !record;
    if (!record) return;
    const origin = record.data.origin;
    const sourceLabel = find('[data-sprite-origin]');
    sourceLabel.hidden = !origin;
    sourceLabel.textContent = origin ? [origin.format, origin.file, origin.animation, ...origin.notes ?? []].filter(Boolean).join(' · ') : '';
    const clip = resolveSpriteEdit(record.data.clip, edit);
    const chosenTag = tagPicker.value;
    tagPicker.closest('label').hidden = !clip.tags?.length;
    tagPicker.replaceChildren(new Option('전체 프레임', ''), ...(clip.tags ?? []).map(({ name }) => new Option(name)));
    if (clip.tags?.some(({ name }) => name === chosenTag)) tagPicker.value = chosenTag;
    list.replaceChildren(...clip.frames.map(({ duration }, i) => new Option(`${i + 1} · ${duration.toFixed(2)} ms`, i)));
    list.value = String(selected);
    find('[data-frame-duration]').value = clip.frames[selected].duration;
    find('[data-frame-layer]').value = clip.frames[selected].layer ?? '';
    const row = edit.frames[selected];
    const original = record.data.clip.frames[row.source];
    const [x, y] = row.pivot ?? original.pivot;
    find('[data-pivot-x]').value = x;
    find('[data-pivot-y]').value = y;
    find('[data-flip]').checked = row.flipX ?? original.flipX;
    const crop = row.crop ?? [0, 0, original.width, original.height];
    cropControls.forEach((control, i) => { control.value = crop[i]; });
    find('[data-frame-palette]').value = Object.entries(row.palette ?? original.palette ?? {}).map((pair) => pair.join(':')).join(', ');
    find('[data-sprite-blend]').value = clip.blend;
    find('[data-sprite-playback]').value = clip.playback;
    find('[data-loop-range]').hidden = clip.playback !== 'staged';
    find('[data-loop-start]').value = (clip.loopRange?.from ?? 1) + 1;
    find('[data-loop-end]').value = (clip.loopRange?.to ?? Math.max(1, clip.frames.length - 2)) + 1;
    find('[data-marker-list]').replaceChildren(...clip.markers.filter(({ frame }) => frame === selected)
      .map(({ name, offset }) => new Option(`${name} · ${offset}ms`, name)));
    find('[data-compare-sprite]').setAttribute('aria-pressed', String(comparison));
    const anchors = { ...original.anchors, ...row.anchors };
    const anchorList = find('[data-anchor-list]');
    const chosen = anchorList.value;
    anchorList.replaceChildren(new Option('선택', ''), ...Object.keys(anchors).filter((name) => anchors[name]).map((name) => new Option(name)));
    anchorList.value = anchors[chosen] ? chosen : '';
    find('[data-remove-anchor]').disabled = !anchorList.value;
    const errors = find('[data-anchor-errors]');
    const review = anchorReview?.edit === edit ? anchorReview.errors : [];
    errors.replaceChildren(new Option(review.length ? '검토할 프레임' : '큰 오차 없음', ''), ...review.map(({ index, detail }) =>
      new Option(`${index + 1} · ${detail}`, String(index))));
    errors.disabled = !review.length;
    const onions = !comparison && find('[data-onion-skin]').checked ? [clip.frames[selected - 1], clip.frames[selected + 1]].filter(Boolean) : [];
    drawPreview(comparison ? original : clip.frames[selected], comparison ? record.data.clip.blend : clip.blend, onions,
      comparison ? record.data.clip.frames[row.source - 1] : clip.frames[selected - 1]);
    find('[data-move-up]').disabled = selected === 0;
    find('[data-move-down]').disabled = selected + 1 === clip.frames.length;
    find('[data-duplicate]').disabled = clip.frames.length === spriteLimits.frames;
    find('[data-remove]').disabled = clip.frames.length === 1;
    find('[data-undo]').disabled = !history.length;
    find('[data-save-sprite]').disabled = saving || path.startsWith('sprite-samples/');
  }

  function change(mutator) {
    cancelAnimationFrame(previewAnimation);
    const next = structuredClone(edit);
    try {
      const nextSelected = mutator(next) ?? selected;
      resolveSpriteEdit(record.data.clip, next);
      history.push({ edit, selected });
      if (history.length > 100) history.shift();
      edit = next;
      selected = nextSelected;
      message.value = '편집 내용이 저장되기를 기다리는 중입니다.';
      refresh();
      onChange(path, { ...record.data, edit });
    } catch (error) {
      message.value = error.message;
      refresh();
    }
  }

  async function open(nextPath) {
    if (saving) return;
    cancelAnimationFrame(previewAnimation);
    const generation = ++loading;
    try {
      const next = await store.load(nextPath);
      const imageData = await decodeSpritePages(next.data);
      if (generation !== loading) {
        imageData.images.forEach((image) => image.close());
        return;
      }
      if (record && path !== nextPath) onChange(path, record.data);
      preview?.images.forEach((image) => image.close());
      preview = imageData;
      path = nextPath;
      record = next;
      edit = next.data.edit ?? spriteEditFor(next.data.clip);
      selected = 0;
      tagPicker.value = '';
      comparison = false;
      anchorReview = undefined;
      history.length = 0;
      find('[data-open-sprite]').elements.path.value = nextPath;
      message.value = nextPath;
      refresh();
      onOpen?.(path, imageData.clip);
    } catch (error) {
      if (generation === loading) message.value = error.message;
    }
  }

  find('[data-open-sprite]').addEventListener('submit', (event) => {
    event.preventDefault();
    open(event.currentTarget.elements.path.value.trim());
  });
  list.addEventListener('change', () => { cancelAnimationFrame(previewAnimation); selected = Number(list.value); refresh(); });
  find('[data-onion-skin]').addEventListener('change', () => { cancelAnimationFrame(previewAnimation); refresh(); });
  for (const control of ['[data-frame-difference]', '[data-foot-contacts]']) {
    find(control).addEventListener('change', () => { cancelAnimationFrame(previewAnimation); refresh(); });
  }
  find('[data-anchor-list]').addEventListener('change', (event) => {
    const name = event.target.value;
    const row = edit.frames[selected];
    const point = row.anchors?.[name] ?? record.data.clip.frames[row.source].anchors?.[name];
    if (name && point) {
      find('[data-anchor-name]').value = name;
      [find('[data-anchor-x]').value, find('[data-anchor-y]').value] = point;
    }
    find('[data-remove-anchor]').disabled = !name;
  });
  find('[data-set-anchor]').addEventListener('click', () => {
    const name = find('[data-anchor-name]').value.trim();
    if (!/^[a-z][\w-]{0,63}$/i.test(name)) { message.value = '영문자로 시작하는 부착점 이름을 입력하세요.'; return; }
    const position = [find('[data-anchor-x]').valueAsNumber, find('[data-anchor-y]').valueAsNumber];
    change((next) => { const row = next.frames[selected]; row.anchors = { ...row.anchors, [name]: position }; });
    if (find('[data-anchor-list]').querySelector(`option[value="${name}"]`)) {
      find('[data-anchor-list]').value = name;
      find('[data-remove-anchor]').disabled = false;
    }
  });
  find('[data-remove-anchor]').addEventListener('click', () => {
    const name = find('[data-anchor-list]').value;
    if (!name) return;
    change((next) => { const row = next.frames[selected]; row.anchors = { ...row.anchors, [name]: null }; });
  });
  find('[data-frame-duration]').addEventListener('change', (e) => change((next) => { next.frames[selected].duration = Number(e.target.value); }));
  find('[data-frame-layer]').addEventListener('change', ({ target }) => change((next) => {
    if (target.value === '') delete next.frames[selected].layer;
    else next.frames[selected].layer = target.valueAsNumber;
  }));
  for (const axis of ['x', 'y']) find(`[data-pivot-${axis}]`).addEventListener('change', () => change((next) => {
    next.frames[selected].pivot = [Number(find('[data-pivot-x]').value), Number(find('[data-pivot-y]').value)];
  }));
  find('[data-pivot-preset]').addEventListener('change', (e) => {
    const mode = e.currentTarget.value;
    if (!mode) return;
    change((next) => {
      const source = record.data.clip.frames[next.frames[selected].source];
      next.frames[selected].pivot = mode === 'original' ? source.pivot : [source.width / 2, mode === 'ground' ? source.height : source.height / 2];
    });
    e.currentTarget.value = '';
  });
  find('[data-flip]').addEventListener('change', (e) => change((next) => { next.frames[selected].flipX = e.target.checked; }));
  find('[data-apply-crop]').addEventListener('click', () => change((next) => {
    next.frames[selected].crop = cropControls.map((control) => Number(control.value));
  }));
  find('[data-suggest-crop]').addEventListener('click', () => {
    const frame = record.data.clip.frames[edit.frames[selected].source];
    const { page, x, y, width, height } = frame;
    if (width * height > 16_000_000) { message.value = '1,600만 픽셀 이하 프레임을 선택하세요.'; return; }
    scratch.width = width;
    scratch.height = height;
    const context = scratch.getContext('2d', { willReadFrequently: true });
    context.drawImage(preview.images[page], x, y, width, height, 0, 0, width, height);
    const { crop } = inspectSpritePixels(context.getImageData(0, 0, width, height).data, width, height);
    if (!crop) { message.value = '투명 프레임에 제안할 경계가 없습니다.'; return; }
    cropControls.forEach((control, i) => { control.value = crop[i]; });
    message.value = '경계를 확인한 뒤 자르기를 적용하세요.';
  });
  find('[data-apply-palette]').addEventListener('click', () => change((next) => {
    const value = find('[data-frame-palette]').value.trim();
    next.frames[selected].palette = value ? spritePalette(value) : {};
  }));
  find('[data-propagate-anchors]').addEventListener('click', () => {
    const clip = resolveSpriteEdit(record.data.clip, edit);
    const reference = clip.frames[selected];
    const anchors = Object.entries(reference.anchors ?? {}).filter(([name]) => /hand|foot|heel|toe|blade|tip/i.test(name));
    if (!anchors.length) { message.value = '기준 프레임에 손, 발 또는 검끝 부착점을 먼저 지정하세요.'; return; }
    const errors = [];
    const before = edit;
    change((next) => {
      clip.frames.forEach((frame, index) => {
        if (index === selected) return;
        const row = next.frames[index];
        const [left, top] = row.crop ?? [0, 0];
        const issues = [];
        for (const [name, point] of anchors) {
          const desired = projectSpriteAnchor(reference, frame, point);
          const actual = frame.anchors?.[name];
          const distance = actual ? Math.hypot(actual[0] - desired[0], actual[1] - desired[1])
            : Math.hypot(Math.max(0, -desired[0], desired[0] - frame.width), Math.max(0, -desired[1], desired[1] - frame.height));
          if (distance > Math.max(3, 0.12 * Math.max(frame.width, frame.height))) issues.push(`${name} ${distance.toFixed(1)}px`);
          if (!actual && row.anchors?.[name] !== null) row.anchors = { ...row.anchors, [name]: [desired[0] + left, desired[1] + top] };
        }
        if (issues.length) errors.push({ index, detail: issues.join(', ') });
      });
    });
    if (edit !== before) { anchorReview = { edit, errors }; refresh(); }
  });
  find('[data-anchor-errors]').addEventListener('change', (event) => {
    if (event.target.value === '') return;
    selected = Number(event.target.value);
    refresh();
  });
  find('[data-sprite-blend]').addEventListener('change', (e) => change((next) => { next.blend = e.target.value; }));
  find('[data-sprite-playback]').addEventListener('change', (e) => change((next) => {
    next.playback = e.target.value;
    if (next.playback === 'staged' && !next.loopRange) next.loopRange = { from: 1, to: next.frames.length - 2 };
  }));
  find('[data-apply-loop]').addEventListener('click', () => change((next) => {
    next.loopRange = { from: Number(find('[data-loop-start]').value) - 1, to: Number(find('[data-loop-end]').value) - 1 };
  }));
  find('[data-add-marker]').addEventListener('click', () => change((next) => {
    const row = next.frames[selected];
    const name = find('[data-marker-name]').value.trim();
    const offset = Number(find('[data-marker-offset]').value);
    row.markers = [...(row.markers ?? []).filter((marker) => marker.name !== name), { name, offset }];
  }));
  find('[data-remove-marker]').addEventListener('click', () => change((next) => {
    const name = find('[data-marker-list]').value;
    const row = next.frames[selected];
    row.markers = (row.markers ?? []).filter((marker) => marker.name !== name);
    row.hiddenMarkers = [...new Set([...(row.hiddenMarkers ?? []), name])].filter(Boolean);
  }));
  tagPicker.addEventListener('change', () => {
    cancelAnimationFrame(previewAnimation);
    const tag = resolveSpriteEdit(record.data.clip, edit).tags?.find(({ name }) => name === tagPicker.value);
    if (tag) selected = tag.frames[0];
    refresh();
  });
  find('[data-play-sprite]').addEventListener('click', () => {
    cancelAnimationFrame(previewAnimation);
    const clip = spriteClipTag(resolveSpriteEdit(record.data.clip, edit), tagPicker.value);
    const length = clip.playback === 'once' ? clip.duration : clip.duration * 2;
    const start = performance.now();
    let last;
    function play(now) {
      const frame = spriteFrameAt(clip, now - start, length);
      if (!frame) { refresh(); return; }
      if (frame !== last) drawPreview(frame, clip.blend);
      last = frame;
      previewAnimation = requestAnimationFrame(play);
    }
    previewAnimation = requestAnimationFrame(play);
  });
  find('[data-compare-sprite]').addEventListener('click', () => {
    cancelAnimationFrame(previewAnimation);
    comparison = !comparison;
    refresh();
  });
  for (const [selector, offset] of [['[data-move-up]', -1], ['[data-move-down]', 1]]) {
    find(selector).addEventListener('click', () => change((next) => {
      const [frame] = next.frames.splice(selected, 1);
      next.frames.splice(selected + offset, 0, frame);
      return selected + offset;
    }));
  }
  find('[data-duplicate]').addEventListener('click', () => change((next) => {
    next.frames.splice(selected + 1, 0, { ...next.frames[selected] });
    return selected + 1;
  }));
  find('[data-remove]').addEventListener('click', () => change((next) => {
    next.frames.splice(selected, 1);
    return Math.min(selected, next.frames.length - 1);
  }));
  find('[data-undo]').addEventListener('click', () => {
    ({ edit, selected } = history.pop());
    refresh();
    onChange(path, { ...record.data, edit });
  });
  find('[data-save-sprite]').addEventListener('click', async () => {
    const value = { ...record.data, edit };
    saving = true;
    refresh();
    try {
      record = await store.save(path, value, record.revision);
      onSave(path, record.data);
      message.value = `저장됨 · ${path}`;
    } catch (error) {
      message.value = error.message;
    } finally {
      saving = false;
      refresh();
    }
  });
  return { open };
}
