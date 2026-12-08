import { demoAnchorNames, demoCue, demoFrame, demoGroundPoint, demoPhase, demoPhases, demoRoles, demoSettings, demoSlot, demoSpritePath, paintDemoCharacter } from '../runtime/demo-character.mjs';
import { decodeSpritePages } from './sprite-project.mjs';

const pathFor = (id) => `sprite-samples/${id}.sprite.json`;
const builtins = new Map([
  ['storm-summoner', '천뢰 마법사 · 시전'],
  ['shield-knight', '방패 기사 · 방어'],
  ['star-ranger', 'SF 정찰병 · 조준'],
  ['forest-courier', '숲 배달부 · 이동'],
  ['frost-weaver', '서리술사 · 빙결'],
  ['orbit-drone', '궤도 드론 · 사격'],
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
    .filter(({ name }) => demoPhases.includes(name))
    .map(({ name, frame }) => [name, frame]));
  asset.clip = { ...clip, frames: clip.frames.map((frame) => {
    const pivot = frame.anchors?.foot ?? (frame.pivot[0] === frame.width / 2 && frame.pivot[1] === frame.height / 2
      ? [frame.pivot[0], frame.height] : frame.pivot);
    return { ...frame, pivot };
  }) };
  asset.size = Math.max(...asset.clip.frames.map(({ height }) => height));
  asset.poses = Object.keys(poses).length ? poses : undefined;
}

function dispose(asset) {
  asset?.images.forEach((image) => image.close());
}

export function demoCharacters(element, { load, canStore, change, render, openImport, snapshot, writeScene, editCast }) {
  const get = (name) => element.querySelector('[data-demo-' + name + ']');
  const roleField = get('role');
  const picker = get('sprite');
  const thumbnail = get('thumbnail');
  const status = get('status');
  const form = get('fields');
  const guides = get('guides');
  const config = get('config');
  const scenePicker = get('scene');
  const sceneForm = get('scene-fields');
  const anchorInfo = get('anchor-info');
  const anchorOptions = sceneForm.elements.anchor.list;
  const built = new Map();
  const slots = Object.fromEntries(demoRoles.map((role) => [role, { value: demoSlot(), asset: undefined, job: 0 }]));
  const undo = new Map();
  let key;
  let effect;
  let scope = 0;
  let scenes = [];
  let sceneKey;
  let scene;
  let sceneRequest = 0;
  let nextScene;
  const sceneAssets = new Map();
  const targetAnchors = new Map();

  const current = () => slots[roleField.value];
  const values = () => demoSettings(Object.fromEntries(demoRoles.map((role) => [role, slots[role].value])));
  function previewSprite(asset) {
    const phaseStatus = get('phase-status');
    const missing = asset?.poses && demoPhases.filter((phase) => !Object.hasOwn(asset.poses, phase));
    const labels = { idle: '대기', charge: '준비', action: '동작', recovery: '회복' };
    phaseStatus.value = !asset ? '' : missing?.length ? '단계 마커 없음 · ' + missing.map((name) => labels[name]).join(', ')
      : !asset.poses && !asset.pixelArt ? '단계 마커가 없어 클립 순서로 재생합니다.' : '';
    phaseStatus.hidden = !phaseStatus.value;
    thumbnail.hidden = !asset;
    if (!asset) return;
    const { width, height } = thumbnail;
    const frame = demoFrame(asset, 0, 'idle');
    const scale = Math.min((width - 8) / frame.width, (height - 8) / frame.height);
    const context = thumbnail.getContext('2d');
    context.clearRect(0, 0, width, height);
    context.imageSmoothingEnabled = !asset.pixelArt;
    const shownWidth = frame.width * scale, shownHeight = frame.height * scale;
    context.drawImage(asset.images[frame.page], frame.x, frame.y, frame.width, frame.height,
      (width - shownWidth) / 2, (height - shownHeight) / 2, shownWidth, shownHeight);
  }
  const choices = (value) => [
    new Option('장면 기본값', ''),
    new Option('표시하지 않음', 'none'),
    ...[false, true].map((pixel) => {
      const group = document.createElement('optgroup');
      group.label = pixel ? '픽셀 아트' : '카툰';
      for (const [path, definition] of builtins) {
        if (definition.pixel === pixel) group.append(new Option(definition.title, path));
      }
      return group;
    }),
    ...(value && !builtins.has(value) && value !== 'none' ? [new Option(value, value)] : []),
  ];
  function updateForm() {
    const value = current().value;
    picker.replaceChildren(...choices(value.sprite));
    picker.value = value.sprite;
    for (const id of ['scale', 'x', 'y', 'angle', 'anchor']) form.elements[id].value = value[id];
    form.elements.flip.checked = value.flip;
    get('undo').disabled = !undo.has(roleField.value);
    if (!scene) previewSprite(current().asset);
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

  function showSceneCast() {
    const { member, sprite, role, scale, x, y, angle, elevation, anchor, align, anchorClock, groundMode, flip, sameCastInAllScenes } = sceneForm.elements;
    const entry = scene?.cast.find(({ name }) => name === member.value);
    sceneForm.hidden = !entry;
    anchorInfo.hidden = true;
    previewSprite(entry ? sceneAssets.get(entry.sprite) : current().asset);
    if (!entry) return;
    for (const field of [sprite, role, scale, x, y, angle, elevation, anchor, align, anchorClock, groundMode]) field.value = entry[field.name];
    flip.checked = entry.flip;
    sameCastInAllScenes.checked = false;
    sameCastInAllScenes.closest('label').hidden = !scenes.some((other) => other !== scene &&
      other.cast.some(({ name }) => name === entry.name));
  }

  async function showScene() {
    const request = ++sceneRequest;
    scene = scenes.find(({ name }) => name === scenePicker.value);
    targetAnchors.clear();
    const { member } = sceneForm.elements;
    const previous = member.value;
    member.replaceChildren(...(scene?.cast ?? []).map(({ name }) => new Option(name)));
    if (scene?.cast.some(({ name }) => name === previous)) member.value = previous;
    showSceneCast();
    const paths = new Set((scene?.cast ?? []).map(({ sprite }) => sprite));
    for (const [path, asset] of sceneAssets) {
      if (paths.has(path)) continue;
      if (!builtins.has(path)) dispose(asset);
      sceneAssets.delete(path);
    }
    render();
    const errors = await Promise.all([...paths].filter((path) => !sceneAssets.has(path)).map(async (path) => {
      try {
        const asset = await assetFor(path);
        if (request === sceneRequest) sceneAssets.set(path, asset);
        else if (!builtins.has(path)) dispose(asset);
      } catch (error) {
        return path + ' · ' + error.message;
      }
    }));
    if (request !== sceneRequest) return;
    if (scene) status.value = errors.filter(Boolean).join('\n');
    showSceneCast();
    render();
  }

  function syncScenes(key, incoming) {
    if (key === sceneKey && JSON.stringify(scenes) === JSON.stringify(incoming)) return;
    const selection = nextScene || (key === sceneKey ? scenePicker.value : incoming[0]?.name);
    nextScene = undefined;
    if (key !== sceneKey) {
      for (const [path, asset] of sceneAssets) if (!builtins.has(path)) dispose(asset);
      sceneAssets.clear();
    }
    sceneKey = key;
    scenes = incoming;
    get('scene-choice').hidden = !incoming.length;
    scenePicker.replaceChildren(...incoming.map(({ name }) => new Option(name)), new Option('편집기 배치', ''));
    scenePicker.value = incoming.some(({ name }) => name === selection) ? selection : selection === '' || !incoming.length ? '' : incoming[0].name;
    void showScene();
  }

  scenePicker.addEventListener('change', () => void showScene());
  sceneForm.elements.member.addEventListener('change', () => { showSceneCast(); render(); });
  sceneForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const { member, sprite, role, scale, x, y, angle, elevation, anchor, align, anchorClock, groundMode, flip, sameCastInAllScenes } = sceneForm.elements;
    const entry = scene?.cast.find(({ name }) => name === member.value);
    if (!entry) return;
    if (!demoSpritePath(sprite.value)) { status.value = '프로젝트에 있는 .sprite.json 경로를 선택하세요.'; return; }
    try {
      editCast(scene.name, { ...entry, sprite: sprite.value, role: role.value, scale: scale.valueAsNumber,
        x: x.valueAsNumber, y: y.valueAsNumber, angle: angle.valueAsNumber, elevation: elevation.valueAsNumber,
        anchor: anchor.value, align: align.value, anchorClock: anchorClock.value, groundMode: groundMode.value, flip: flip.checked }, entry,
      { allScenes: sameCastInAllScenes.checked && !sameCastInAllScenes.closest('label').hidden });
    } catch (error) { status.value = error.message; }
  });
  get('write-scene').addEventListener('click', () => {
    try {
      const name = writeScene(values(), Object.fromEntries(demoRoles.map((role) => [role, slots[role].path])));
      if (scenes.some((entry) => entry.name === name)) {
        scenePicker.value = name;
        void showScene();
      } else {
        nextScene = name;
      }
    } catch (error) { status.value = error.message; }
  });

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

  const assign = (path, role) => demoSpritePath(path) && demoRoles.includes(role)
    && select(role, { ...slots[role].value, sprite: path });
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
  const drop = get('import');
  drop.addEventListener('click', () => openImport(roleField.value));
  drop.addEventListener('dragover', (event) => {
    if (![...event.dataTransfer.types].includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    drop.classList.add('is-drop-target');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-drop-target'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('is-drop-target');
    if (event.dataTransfer.files.length) openImport(roleField.value, [...event.dataTransfer.files]);
  });
  for (const [control, effectOnly] of [['snapshot', false], ['effect-snapshot', true]]) get(control).addEventListener('click', () => {
    const time = get('snapshot-time');
    if (!time.reportValidity()) return;
    try { snapshot(effectOnly, time.value ? time.valueAsNumber : undefined, get('snapshot-meta').checked); }
    catch (error) { status.value = error.message; }
  });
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
    syncScenes,
    snapshotDuration(duration) {
      const time = get('snapshot-time');
      time.disabled = duration === undefined;
      time.max = duration === undefined ? '' : String(Math.floor(duration));
      if (duration === undefined || Number(time.value) > duration) time.value = '';
    },
    scene: () => scene,
    selectTarget(point) {
      if (!scene || !guides.checked) return false;
      const hits = [...targetAnchors].map(([name, [x, y]]) => ({ name, distance: Math.hypot(point.x - x, point.y - y) }));
      const closest = hits.filter(({ distance }) => distance <= 8).sort((a, b) => a.distance - b.distance)[0];
      if (!closest) return false;
      element.open = true;
      sceneForm.elements.member.value = closest.name;
      showSceneCast();
      sceneForm.elements.sprite.focus();
      render();
      return true;
    },
    paintCast(context, positions, time, action, impact, casterPhase = demoPhase(time, action), inspection) {
      if (inspection) targetAnchors.clear();
      let inspected = false;
      for (const item of scene?.cast ?? []) {
        const asset = sceneAssets.get(item.sprite);
        if (!asset) continue;
        const anchors = item.anchorClock === 'action' ? positions.reference ?? positions.anchors : positions.anchors;
        const marker = item.actionMarker && positions.markers?.find(({ name }) => name === item.actionMarker);
        const clock = marker?.timeMs ?? (item.role === 'target' ? impact : action);
        const socket = item.socket && positions.socket?.(item.socket, item.anchorClock === 'action' ? clock : time);
        const position = item.align === 'anchor' ? socket || anchors?.[item.role] : undefined;
        const { x, y } = position ?? positions[item.role] ?? positions.caster;
        const ground = item.groundMode === 'surface' && !position && demoGroundPoint(positions.terrain, x + item.x);
        const phase = marker ? demoPhase(time, clock) : item.role === 'target' ? demoPhase(time, impact) : item.role === 'ally' ? 'idle' : casterPhase;
        const referenceFrame = item.anchorClock === 'action' && item.align === 'anchor'
          ? demoFrame(asset, clock, item.role === 'ally' && !marker ? 'idle' : 'action') : undefined;
        const placement = paintDemoCharacter(context, asset, { ...item, referenceFrame, angle: item.angle + (position?.angle ?? ground?.angle ?? 0),
          flip: item.flip !== Boolean(position?.flip) }, x, ground?.y ?? y, time, phase, { guides: guides.checked });
        if (!inspection || !placement) continue;
        if (item.role === 'target') targetAnchors.set(item.name, placement.anchors[placement.anchor]);
        if (item.name !== sceneForm.elements.member.value) continue;
        inspected = true;
        const names = [...new Set([...demoAnchorNames, ...Object.keys(placement.anchors)])];
        if (anchorOptions.dataset.names !== names.join(' ')) {
          anchorOptions.replaceChildren(...names.map((name) => new Option(name)));
          anchorOptions.dataset.names = names.join(' ');
        }
        const [wx, wy] = placement.anchors[placement.anchor];
        const screen = inspection.transformPoint({ x: wx, y: wy });
        const coords = (values) => values.map((value) => Number(value.toFixed(1))).join(', ');
        const fallback = item.anchor === placement.anchor ? placement.anchor : item.anchor + ' → ' + placement.anchor;
        const label = fallback + ' · 크롭 ' + coords(placement.pixels) + ' · 월드 ' + coords([wx, wy]) + ' · 화면 ' + coords([screen.x, screen.y]);
        if (anchorInfo.value !== label) anchorInfo.value = label;
      }
      if (inspection) anchorInfo.hidden = !inspected;
    },
    async reload(path) {
      await Promise.all(demoRoles.filter((role) => slots[role].path === path)
        .map((role) => select(role, slots[role].value, { store: false })));
    },
    edit(path, clip) {
      const authored = sceneAssets.get(path);
      if (authored) updateFrames(authored, clip);
      for (const role of demoRoles) {
        const { path: selected, asset } = slots[role];
        if (asset && selected === path) updateFrames(asset, clip);
      }
    },
    async assign(path, role = roleField.value) {
      element.open = true;
      roleField.value = role;
      return assign(path, role);
    },
    paint(context, role, x, y, time, phase) {
      const { asset, value } = slots[role];
      const drawSlot = role === 'target' && !value.sprite ? { ...value, flip: !value.flip } : value;
      return asset && paintDemoCharacter(context, asset, drawSlot, x, y, time, phase, { guides: guides.checked });
    },
    anchor(role) { return slots[role].value.anchor; },
    usingDefault(role) { return !slots[role].value.sprite; },
    overrides(role) { return Boolean(scene || slots[role].asset || slots[role].value.sprite === 'none'); },
  };
}
