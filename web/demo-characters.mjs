import { demoCue, demoRoles, demoSettings, demoSlot, demoSpritePath, paintDemoCharacter } from '../runtime/demo-character.mjs';
import { decodeSpritePages } from './sprite-project.mjs';

const pathFor = (id) => `sprite-samples/${id}.sprite.json`;
const builtins = new Map([
  ['storm-summoner', '천뢰 마법사 · 시전'],
  ['shield-knight', '방패 기사 · 방어'],
  ['star-ranger', 'SF 정찰병 · 조준'],
  ['forest-courier', '숲 배달부 · 이동'],
  ['survey-walker', '탐사 로봇 · 픽셀 아트'],
].map(([id, title]) => [pathFor(id), { title, pixel: id === 'survey-walker' }]));

const defaults = new Map([
  ['thunder_domain', ['storm-summoner', 'shield-knight']],
  ['prism_repeater', ['star-ranger', 'shield-knight']],
  ['guided_fire_arrow', ['', 'shield-knight']],
  ['guided_fireball', ['storm-summoner', 'shield-knight']],
  ['ground_impact', ['', 'shield-knight']],
  ['courier_steps', ['forest-courier', '']],
  ['flame_breath_spell', ['storm-summoner', 'shield-knight']],
]);

function defaultPath(effect, role) {
  const id = defaults.get(effect)?.[demoRoles.indexOf(role)];
  return id ? pathFor(id) : '';
}

async function readAsset(data, definition) {
  const asset = await decodeSpritePages(data);
  updateFrames(asset, asset.clip);
  asset.pixelArt = definition?.pixel === true;
  return asset;
}

function updateFrames(asset, clip) {
  const poses = Object.fromEntries(clip.markers
    .filter(({ name }) => ['idle', 'charge', 'action', 'recovery'].includes(name))
    .map(({ name, frame }) => [name, frame]));
  asset.clip = { ...clip, frames: clip.frames.map((frame) => {
    const pivot = frame.anchors?.foot ?? (frame.pivot[0] === frame.width / 2 && frame.pivot[1] === frame.height / 2
      ? [frame.pivot[0], frame.height] : frame.pivot);
    return { ...frame, pivot };
  }) };
  asset.size = Math.max(...asset.clip.frames.map(({ height }) => height));
  asset.poses = Object.hasOwn(poses, 'idle') ? poses : undefined;
}

function dispose(asset) {
  asset?.images.forEach((image) => image.close());
}

export function demoCharacters(element, { load, canStore, change, render, openImport, snapshot }) {
  const get = (name) => element.querySelector('[data-demo-' + name + ']');
  const roleField = get('role');
  const picker = get('sprite');
  const status = get('status');
  const form = get('fields');
  const guides = get('guides');
  const config = get('config');
  const built = new Map();
  const slots = Object.fromEntries(demoRoles.map((role) => [role, { value: demoSlot(), asset: undefined, job: 0 }]));
  const undo = new Map();
  let key;
  let effect;
  let scope = 0;

  const current = () => slots[roleField.value];
  const values = () => demoSettings(Object.fromEntries(demoRoles.map((role) => [role, slots[role].value])));
  const choices = (value) => [
    new Option('장면 기본값', ''),
    new Option('표시하지 않음', 'none'),
    ...[...builtins].map(([path, { title }]) => new Option(title, path)),
    ...(value && !builtins.has(value) && value !== 'none' ? [new Option(value, value)] : []),
  ];
  function updateForm() {
    const value = current().value;
    picker.replaceChildren(...choices(value.sprite));
    picker.value = value.sprite;
    for (const id of ['scale', 'x', 'y', 'angle', 'anchor']) form.elements[id].value = value[id];
    form.elements.flip.checked = value.flip;
    get('undo').disabled = !undo.has(roleField.value);
  }

  async function assetFor(path) {
    if (builtins.has(path)) {
      if (!built.has(path)) {
        const pending = load(path).then((data) => readAsset(data, builtins.get(path)));
        pending.catch(() => built.delete(path));
        built.set(path, pending);
      }
      return built.get(path);
    }
    return readAsset(await load(path));
  }

  function replace(slot, asset, path) {
    if (slot.asset && !builtins.has(slot.path)) dispose(slot.asset);
    slot.asset = asset;
    slot.path = path;
  }

  async function select(role, raw, { reset = false, store = true } = {}) {
    const slot = slots[role];
    const previous = slot.value;
    const next = demoSlot(raw);
    const path = next.sprite || defaultPath(effect, role);
    const myScope = scope;
    const job = ++slot.job;
    const pending = () => scope === myScope && slot.job === job;
    if (store) status.value = path && path !== 'none' ? '캐릭터 불러오는 중' : '';
    try {
      const asset = path && path !== 'none' ? await assetFor(path) : undefined;
      if (!pending()) {
        if (!builtins.has(path)) dispose(asset);
        return false;
      }
      replace(slot, asset, path);
      slot.value = next;
      if (store) {
        if (!reset) undo.set(role, previous);
        change(values());
        status.value = path && path !== 'none'
          ? (builtins.get(path)?.title ?? path) + (path.startsWith('sprites/') && !canStore() ? ' · 이 세션에만 적용' : '') : '';
      }
      return true;
    } catch (error) {
      if (pending()) {
        if (!store && next.sprite) {
          await select(role, {}, { reset: true, store: false });
          if (scope === myScope) status.value = '저장한 자산을 열 수 없어 장면 기본값을 사용합니다.';
        } else status.value = error.message;
      }
      return false;
    } finally {
      if (pending()) {
        updateForm();
        render();
      }
    }
  }

  async function restore(documentKey, name, saved, force = false) {
    if (!force && key === documentKey && effect === name) return;
    key = documentKey;
    effect = name;
    scope++;
    undo.clear();
    status.value = '';
    let settings;
    try { settings = demoSettings(saved); } catch { settings = demoSettings(); }
    for (const role of demoRoles) {
      replace(slots[role], undefined);
      slots[role].value = demoSlot();
    }
    updateForm();
    render();
    await Promise.all(demoRoles.map((role) => select(role, settings[role], { store: false })));
  }

  const assign = (path) => demoSpritePath(path) && select(roleField.value, { ...current().value, sprite: path });
  roleField.addEventListener('change', updateForm);
  picker.addEventListener('change', () => void select(roleField.value, { ...current().value, sprite: picker.value }));
  form.addEventListener('change', () => {
    const slot = current();
    slot.value = demoSlot({ sprite: slot.value.sprite, flip: form.elements.flip.checked, anchor: form.elements.anchor.value,
      scale: form.elements.scale.valueAsNumber, x: form.elements.x.valueAsNumber, y: form.elements.y.valueAsNumber,
      angle: form.elements.angle.valueAsNumber });
    updateForm();
    change(values());
    render();
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  guides.addEventListener('change', render);
  get('reset').addEventListener('click', () => void select(roleField.value, {}));
  get('undo').addEventListener('click', () => {
    const role = roleField.value;
    const previous = undo.get(role);
    if (previous) {
      undo.delete(role);
      void select(role, previous, { reset: true });
    }
  });
  get('import').addEventListener('click', openImport);
  get('snapshot').addEventListener('click', snapshot);
  get('cue').addEventListener('click', () => {
    const path = current().path;
    if (!demoSpritePath(path)) {
      status.value = '선택한 역할에 스프라이트를 배정하세요.';
      return;
    }
    config.hidden = false;
    config.value = demoCue(path);
    config.focus();
    config.select();
  });
  get('settings').addEventListener('click', () => {
    config.hidden = false;
    config.value = JSON.stringify(values(), null, 2);
    config.focus();
    config.select();
  });
  get('apply').addEventListener('click', async () => {
    if (config.hidden) {
      config.hidden = false;
      config.focus();
      return;
    }
    try {
      const settings = demoSettings(JSON.parse(config.value));
      await Promise.all(demoRoles.map((role) => select(role, settings[role])));
    } catch (error) { status.value = error.message; }
  });
  updateForm();

  return {
    restore,
    async reload(path) {
      await Promise.all(demoRoles.filter((role) => slots[role].path === path)
        .map((role) => select(role, slots[role].value, { store: false })));
    },
    edit(path, clip) {
      for (const role of demoRoles) {
        const { path: selected, asset } = slots[role];
        if (asset && selected === path) updateFrames(asset, clip);
      }
    },
    async assign(path) {
      element.open = true;
      return assign(path);
    },
    paint(context, role, x, y, time, phase) {
      const { asset, value } = slots[role];
      const drawSlot = role === 'target' && !value.sprite ? { ...value, flip: !value.flip } : value;
      return asset && paintDemoCharacter(context, asset, drawSlot, x, y, time, phase, { guides: guides.checked });
    },
    anchor(role) { return slots[role].value.anchor; },
    usingDefault(role) { return !slots[role].value.sprite; },
    overrides(role) { return Boolean(slots[role].asset || slots[role].value.sprite === 'none'); },
  };
}
