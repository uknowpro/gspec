import { resolveSpriteEdit, spriteEditFor, spriteLimits } from './sprites.mjs';

export function spriteEditor({ element, store, onChange, onSave }) {
  const find = (selector) => element.querySelector(selector);
  const list = find('[data-frames]');
  const message = find('[data-edit-status]');
  const panel = find('[data-edit-panel]');
  const history = [];
  let record;
  let path;
  let edit;
  let selected = 0;
  let loading = 0;
  let saving = false;
  const cropControls = [...panel.querySelectorAll('[data-crop]')];

  function refresh() {
    panel.hidden = !record;
    if (!record) return;
    const clip = resolveSpriteEdit(record.data.clip, edit);
    list.replaceChildren(...clip.frames.map(({ duration }, i) => new Option(`${i + 1} · ${duration.toFixed(2)} ms`, i)));
    list.value = String(selected);
    find('[data-frame-duration]').value = clip.frames[selected].duration;
    const row = edit.frames[selected];
    const original = record.data.clip.frames[row.source];
    const [x, y] = row.pivot ?? original.pivot;
    find('[data-pivot-x]').value = x;
    find('[data-pivot-y]').value = y;
    find('[data-flip]').checked = row.flipX ?? original.flipX;
    const crop = row.crop ?? [0, 0, original.width, original.height];
    cropControls.forEach((control, i) => { control.value = crop[i]; });
    find('[data-move-up]').disabled = selected === 0;
    find('[data-move-down]').disabled = selected + 1 === clip.frames.length;
    find('[data-duplicate]').disabled = clip.frames.length === spriteLimits.frames;
    find('[data-remove]').disabled = clip.frames.length === 1;
    find('[data-undo]').disabled = !history.length;
    find('[data-save-sprite]').disabled = saving || path.startsWith('sprite-samples/');
  }

  function change(mutator) {
    const next = structuredClone(edit);
    const nextSelected = mutator(next) ?? selected;
    try {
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
    }
  }

  async function open(nextPath) {
    if (saving) return;
    const generation = ++loading;
    try {
      const next = await store.load(nextPath);
      if (generation !== loading) return;
      path = nextPath;
      record = next;
      edit = next.data.edit ?? spriteEditFor(next.data.clip);
      selected = 0;
      history.length = 0;
      find('[data-open-sprite]').elements.path.value = nextPath;
      message.value = nextPath;
      refresh();
    } catch (error) {
      if (generation === loading) message.value = error.message;
    }
  }

  find('[data-open-sprite]').addEventListener('submit', (event) => {
    event.preventDefault();
    open(event.currentTarget.elements.path.value.trim());
  });
  list.addEventListener('change', () => { selected = Number(list.value); refresh(); });
  find('[data-frame-duration]').addEventListener('change', (e) => change((next) => { next.frames[selected].duration = Number(e.target.value); }));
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
