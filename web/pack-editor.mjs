import { buildPackPreview, packMedia, paintPackPreview } from './pack-preview.mjs';
import { generatedSpriteName } from '../runtime/pack-images.mjs';
import { loadPackImages, packBrowserImages } from './generated-pack-images.mjs';
import { formatInputValue } from '../runtime/parameters.mjs';
import { buildSpriteAtlas } from './pack-atlas.mjs';
import { activeCaptions } from '../runtime/director.mjs';
import { skinResources, uiButtonStates, widgetLabel } from '../runtime/ui-skin.mjs';
import { fillTerrainRegion, pickTerrainTile } from '../runtime/tileset.mjs';
import { terrainBounds } from './tileset-preview.mjs';
import { compareLayerStorage, measureLayerSeams } from './environment-preview.mjs';
import { convexPolygon, kitResources, kitScenario } from '../runtime/game-kit.mjs';
import { createAssetBrowser } from './asset-browser.mjs';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { materialOutlineThickness } from '../runtime/sprite-material.mjs';

const rate = 44100;

export function packEditor(element, { loadSprite, loadAudio, masks, rename, exportSelection, catalogPreferences, catalogScope,
  jumpToSource, batchEdit, editField }) {
  const get = (key) => element.querySelector('[data-pack-' + key + ']');
  const canvas = get('canvas');
  const layer = document.createElement('canvas');
  const sprites = new Map();
  const audio = new Map();
  const picker = get('selection');
  const preset = get('preset');
  const status = get('status');
  const seek = get('seek');
  let pack, preview, player, audioContext, animation;
  let playbackGain;
  let muted = false;
  let previewSprites;
  let previewSettings;
  let previewSources;
  let imageSources;
  let nextSelection;
  let generation = 0;
  let playing = false;
  let priorKit;
  let priorTerrain;
  let priorEnvironment;
  let priorRoom;
  let terrainCorner;
  const initialTerrain = new Map();
  let stale = false;
  const catalog = createAssetBrowser(get, {
    open(key) { showChoices(key); picker.value = key; void update(); },
    preferences: catalogPreferences, source: jumpToSource, refresh: () => update(),
    batch: batchEdit, palette: (asset, value) => editField(asset.line, 'colors', formatInputValue(value)),
    thumbnail: updateThumbnail,
  });

  function updateThumbnail() {
    if (!preview || stale) return;
    catalog.thumbnail(picker.value, () => {
      if (preview.image) return preview.image.canvas.toDataURL();
      const thumbnail = document.createElement('canvas');
      thumbnail.width = 152;
      thumbnail.height = 86;
      const context = thumbnail.getContext('2d');
      context.imageSmoothingEnabled = false;
      context.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
      return thumbnail.toDataURL();
    });
  }

  function environmentSettings() {
    const phase = get('environment-phase').value;
    return { pan: get('environment-pan').valueAsNumber, lighting: get('environment-lighting').checked,
      seams: get('environment-seams').checked, masks: get('environment-masks').checked,
      ratio: Number(get('environment-ratio').value), fixedPhase: phase === '' ? undefined : Number(phase) };
  }

  function selectedEnvironmentLayer() {
    return preview?.environment?.layers.find(({ name }) => name === get('environment-layer').value);
  }

  function showEnvironmentDepth() {
    const depth = get('environment-depth');
    const layer = selectedEnvironmentLayer();
    depth.value = layer ? Number((layer.depth * 100).toPrecision(12)) : '';
    depth.disabled = !layer?.line;
  }

  function paint(time = seek.valueAsNumber) {
    if (!preview) return;
    paintPackPreview(canvas, preview, time, previewSprites, layer, { tile: get('tile').checked, channel: get('channel').value, matte: get('matte').value,
      guide: get('genre-guide').checked,
      ...(preview.skin && { uiWidget: get('ui-widget').value, uiState: get('ui-state').value, uiWidth: get('ui-width').valueAsNumber,
        uiHeight: get('ui-height').valueAsNumber, uiScale: Number(get('ui-scale').value), uiProgress: get('ui-progress').valueAsNumber,
        uiLocale: get('ui-locale').value }),
      ...(preview.material && { dissolve: get('material-dissolve').valueAsNumber, background: get('material-background').checked }),
      ...(preview.tileset && { terrainView: get('terrain-view').value, terrainCollision: get('terrain-collision').checked }),
      ...(preview.room && { roomCollision: get('room-collision').checked }),
      ...(preview.environment && { environment: environmentSettings() }),
      ...(preview.kit && { kit: { section: get('kit-section').value, name: get('kit-item').value, zones: get('kit-zones').checked } }) });
    if (preview.waveform) {
      const context = canvas.getContext('2d');
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(preview.waveform, 0, 0);
      context.fillStyle = '#BFACFB';
      context.fillRect(time / preview.duration * (canvas.width - 1), canvas.height * .1, 1, canvas.height * .8);
    }
    if (preview.kit && get('kit-section').value === 'scenario') {
      const frame = kitScenario(preview.kit, time);
      get('kit-info').value = [frame.history.at(-1)?.action, frame.parts.length + '개 파트',
        frame.stopped.length ? frame.stopped.join(', ') + ' 정지' : ''].filter(Boolean).join(' · ');
    }
    const image = preview.image?.metadata;
    const progress = preview.duration ? Math.round(time) + ' / ' + preview.duration + ' ms' : '';
    get('time').value = [image && image.width + ' × ' + image.height + ' px', progress].filter(Boolean).join(' · ');
    const captions = preview.plan ? activeCaptions(preview.plan, time) : (preview.sequence?.instances ?? [])
      .filter(({ at, end }) => time >= at && time < end).flatMap(({ at, plan }) => activeCaptions(plan, time - at));
    const output = get('caption');
    output.value = captions.map(({ speaker, text }) => speaker ? speaker + ' · ' + text : text).join('  ');
    output.hidden = !output.value;
  }

  function selectAtlasPage() {
    if (!preview?.atlas) return;
    const { width, height, pixels } = preview.atlas.pages[Number(get('atlas-page').value)];
    const surface = preview.image?.canvas ?? document.createElement('canvas');
    surface.width = width;
    surface.height = height;
    surface.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
    preview.image = { canvas: surface, metadata: { width, height } };
    paint();
  }

  function stop() {
    playing = false;
    cancelAnimationFrame(animation);
    if (player) {
      player.stop();
      player.disconnect();
      player = undefined;
    }
    get('play').textContent = '재생';
  }

  function selected() {
    const [type, name] = picker.value.split(':');
    return { type, name };
  }

  function requestSettings() {
    const parsed = get('event').value.trim() ? JSON.parse(get('event').value) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('이벤트 및 입력은 JSON 객체로 지정하세요.');
    const scene = { width: 360, height: 200, origin: { x: 84, y: 122 }, impact: { x: 192, y: 105 }, ...parsed.scene };
    const signals = parsed.signals ?? (pack.name === 'thunder_kit'
      ? [{ name: 'impact', at: 360, data: { impact: scene.impact, material: 'glass', impactSpeed: 180 } }] : []);
    const environment = preview?.environment && environmentSettings();
    return { scene, sceneOverride: parsed.scene, event: parsed.event, signals, inputs: { ...parsed.inputs, ...catalog.inputs() },
      ...(parsed.overrides && { overrides: parsed.overrides }), preset: preset.value || undefined,
      ...(preview?.material && { materialTimeMs: seek.valueAsNumber, materialDissolve: get('material-dissolve').valueAsNumber,
        materialBackground: get('material-background').checked }),
      ...(preview?.tileset && { terrainLayouts: { [preview.tileset.name]: preview.grids } }),
      ...(environment && { environmentTarget: preview.environment.name, environmentTimeMs: seek.valueAsNumber, environmentPan: environment.pan,
        environmentPhase: environment.fixedPhase, environmentLighting: environment.lighting }),
      ...(preview?.kit && { gameKitTarget: preview.kit.name, gameKitEdits: { contours: preview.contours, boxes: preview.boxes } }) };
  }

  function showChoices(current) {
    const query = get('search').value.toLowerCase().trim();
    const matches = ({ name }) => name === current.split(':')[1] || name.toLowerCase().includes(query);
    picker.replaceChildren();
    for (const [label, type, values] of [
      ['이펙트', 'asset', [...pack.assets.values()].filter(({ kind }) => kind === 'effect')],
      ['모션', 'asset', [...pack.assets.values()].filter(({ kind }) => kind === 'motion')],
      ['사운드', 'asset', [...pack.assets.values()].filter(({ kind }) => kind === 'sound')],
      ['텍스처', 'asset', [...pack.assets.values()].filter(({ kind }) => kind === 'texture')],
      ['스프라이트', 'asset', [...pack.assets.values()].filter(({ kind }) => kind === 'sprite')],
      ['마스크', 'asset', [...pack.assets.values()].filter(({ kind }) => kind === 'mask')],
      ['팔레트', 'asset', [...pack.assets.values()].filter(({ kind }) => kind === 'palette')],
      ['게임 UI', 'skin', [...(pack.skins?.values() ?? [])]],
      ['2D 재질', 'material', [...(pack.materials?.values() ?? [])]],
      ['지형 타일셋', 'tileset', [...pack.tilesets.values()]],
      ['배경과 조명', 'environment', [...pack.environments.values()]],
      ['게임 데이터', 'gamekit', [...pack.gameKits.values()]],
      ['아틀라스', 'atlas', [...pack.atlases.values()]],
      ['시퀀스', 'sequence', [...pack.sequences.values()]],
    ]) {
      const group = document.createElement('optgroup');
      group.label = label;
      group.append(...values.filter(matches).map(({ name }) => new Option(name, type + ':' + name)));
      if (group.children.length) picker.append(group);
    }
    if ([...picker.options].some(({ value }) => value === current)) picker.value = current;
  }

  async function update() {
    if (stale) return;
    const kitOptions = priorKit;
    priorKit = undefined;
    const terrainOptions = priorTerrain;
    priorTerrain = undefined;
    const environmentOptions = priorEnvironment?.selection === picker.value ? priorEnvironment : undefined;
    priorEnvironment = undefined;
    const current = ++generation;
    stop();
    preview = undefined;
    get('caption').hidden = true;
    const { name, type } = selected();
    get('rename').disabled = type !== 'asset';
    get('play').disabled = true;
    get('export').disabled = true;
    get('bundle').disabled = true;
    get('measure').hidden = get('performance').hidden = true;
    get('measure').disabled = false;
    get('compare').hidden = true;
    get('tile-field').hidden = get('channel-field').hidden = get('matte-field').hidden = get('atlas-field').hidden = true;
    get('ui-controls').hidden = true;
    get('material-controls').hidden = true;
    get('terrain-controls').hidden = true;
    get('room-controls').hidden = true;
    get('environment-controls').hidden = true;
    get('kit-controls').hidden = true;
    get('tile').checked = false;
    get('channel').value = '';
    if (!name) {
      status.value = '자산을 선택하세요.';
      return;
    }
    status.value = '미리보기 준비 중';
    try {
      const skin = type === 'skin' && pack.skins.get(name);
      const kit = type === 'gamekit' && pack.gameKits.get(name);
      const assets = type === 'sequence' ? [...pack.assets.values()] : type === 'asset' ? [pack.assets.get(name)]
        : skin ? [...skinResources(skin).timed].map((asset) => pack.assets.get(asset))
          : kit ? [...kitResources(kit)].map((asset) => pack.assets.get(asset)) : [];
      const paths = packMedia(assets);
      const results = await Promise.allSettled([
        ...[...paths.sprites].filter((path) => !generatedSpriteName(path) && !sprites.has(path)).map(async (path) => {
          const data = await loadSprite(path);
          if (current === generation) sprites.set(path, data);
          else for (const image of data.images) image.close();
        }),
        ...[...paths.audio].filter((path) => !audio.has(path)).map(async (path) => {
          const data = await loadAudio(path);
          if (current === generation) audio.set(path, data);
        }),
      ]);
      const sources = await (imageSources ??= loadPackImages(pack));
      if (current !== generation) return;
      const settings = requestSettings();
      const images = packBrowserImages(pack, settings, sources);
      previewSprites = images.sprites(paths.sprites, sprites);
      if (type === 'atlas') {
        const atlas = await buildSpriteAtlas(pack.atlases.get(name), images);
        if (current !== generation) return;
        preview = { atlas, markers: [], duration: 0 };
        get('atlas-page').replaceChildren(...atlas.pages.map(({ file }, index) => new Option(file, String(index))));
        get('atlas-field').hidden = atlas.pages.length < 2;
        selectAtlasPage();
      } else preview = buildPackPreview(pack, { type, name }, settings, { sprites: previewSprites, audio, masks, images });
      previewSettings = settings;
      previewSources = sources;
      seek.max = preview.duration;
      seek.value = Math.min(preview.duration, terrainOptions?.time ?? kitOptions?.time ?? environmentOptions?.time ??
        (preview.room ? priorRoom?.time : undefined) ?? 0);
      get('play').disabled = seek.disabled = !preview.duration;
      if (preview.room) {
        get('room-controls').hidden = false;
        const picker = get('room-event');
        const brush = get('room-brush');
        const tile = priorRoom?.brush ?? brush.value;
        brush.replaceChildren(new Option('확인 / 이벤트', ''), ...Object.keys(preview.room.tileset.tiles).map((name) => new Option(name)));
        brush.value = Object.hasOwn(preview.room.tileset.tiles, tile) ? tile : '';
        priorRoom = undefined;
        const currentEvent = picker.value;
        const events = [...new Set(pack.sequences.get(name).plays.map(({ on }) => on).filter(Boolean))];
        picker.replaceChildren(new Option('셀 정보', ''), ...events.map((name) => new Option(name)));
        picker.value = events.includes(currentEvent) ? currentEvent : '';
      }
      if (preview.skin) {
        get('ui-controls').hidden = false;
        get('ui-widget').replaceChildren(...Object.values(skin.widgets).map(({ name }) => new Option(name)));
        get('ui-state').replaceChildren(...uiButtonStates.map((name) => new Option(name)));
        selectWidget();
      }
      if (preview.material) {
        get('material-controls').hidden = false;
        get('material-dissolve').value = preview.material.dissolve;
        get('material-background').checked = Boolean(preview.material.backdrop);
        get('material-background-field').hidden = !preview.material.refraction || !preview.material.backdrop;
        const image = preview.images.raster(preview.material.sprite);
        const outline = materialOutlineThickness(image.pixels, Math.min(image.width, image.height));
        get('material-support').value = outline ? '밝은·어두운 배경 대비 권장 외곽선 ' + outline + 'px' : '';
        const labels = {
          'unity-urp': preview.support.background ? '카메라 Opaque Texture' : '알파 합성',
          'unity-flat': '투명 PNG · 일반 알파 합성',
          'godot-4': preview.support.background ? 'Screen Texture · 연속 굴절에는 BackBufferCopy' : '알파 합성',
          png: '투명 PNG · 일반 알파 합성',
        };
        get('material-profiles').replaceChildren(...preview.support.profiles.map(({ target, label, mode }) => {
          const row = document.createElement('tr');
          for (const [index, value] of [label, mode === 'shader' ? '실시간 셰이더' : '굽기', labels[target]].entries()) {
            const cell = document.createElement(index === 0 ? 'th' : 'td');
            if (!index) cell.scope = 'row';
            cell.textContent = value;
            row.append(cell);
          }
          return row;
        }));
      }
      get('genre-field').hidden = !preview.guide;
      if (preview.tileset) {
        get('terrain-controls').hidden = false;
        get('terrain-view').replaceChildren(...Object.keys(preview.grids)
          .map((name) => new Option(name === 'side' ? '횡스크롤' : '탑다운', name)));
        get('terrain-brush').replaceChildren(new Option('확인', ''), new Option('지우기', '.'),
          ...Object.keys(preview.tileset.tiles).map((name) => new Option(name, name)));
        if (terrainOptions?.view && Object.hasOwn(preview.grids, terrainOptions.view)) {
          get('terrain-view').value = terrainOptions.view;
          get('terrain-brush').value = terrainOptions.brush;
        }
        get('terrain-info').value = terrainOptions?.info ?? '';
        if (!initialTerrain.has(preview.tileset.name)) initialTerrain.set(preview.tileset.name, preview.tileset.layouts);
      }
      if (preview.environment) {
        get('environment-controls').hidden = false;
        get('environment-pan').value = environmentOptions?.pan ?? 0;
        get('environment-phase').replaceChildren(new Option('타임라인', ''), ...preview.environment.phases
          .map(({ name, at }) => new Option(name, String(at))));
        get('environment-phase').value = environmentOptions?.phase ?? '';
        const layers = get('environment-layer');
        layers.replaceChildren(...preview.environment.layers.map(({ name }) => new Option(name)));
        if (environmentOptions?.layer) layers.value = environmentOptions.layer;
        showEnvironmentDepth();
        get('environment-report').value = '';
        get('environment-measure').disabled = !preview.layers.some(({ repeat }) => repeat === 'tile');
      }
      if (preview.kit) {
        get('kit-controls').hidden = false;
        get('kit-section').value = kitOptions?.section ?? 'scenario';
        chooseKitSection();
        if (kitOptions?.item && [...get('kit-item').options].some(({ value }) => value === kitOptions.item)) {
          get('kit-item').value = kitOptions.item;
          chooseKitItem();
          if (kitOptions.vertex) get('kit-vertex').value = kitOptions.vertex;
          kitFields();
        }
      }
      if (type === 'asset' && pack.assets.get(name)?.kind === 'sound' && preview.plan) {
        preview.waveform = waveformCanvas(canvas.width, canvas.height, preview.plan, audio);
      }
      const image = preview.image?.metadata;
      get('tile-field').hidden = !(image?.repeatX || image?.repeatY);
      get('channel-field').hidden = !image?.channels;
      get('matte-field').hidden = !image;
      get('export').disabled = !exportSelection;
      get('bundle').disabled = !exportSelection;
      get('measure').hidden = !preview.sequence && !preview.plan?.visualEvents?.length;
      const table = get('markers');
      const markers = preview.markers.map(({ name, timeMs, step }) => [timeMs, step ? step + '.' + name : name]);
      for (const instance of preview.sequence?.instances ?? []) markers.push([instance.at, instance.step + ' → ' + instance.asset]);
      table.replaceChildren(...markers.sort((a, b) => a[0] - b[0]).map(([time, label]) => {
        const entry = document.createElement('button');
        entry.type = 'button';
        entry.className = 'button subtle compact';
        entry.textContent = Math.round(time) + 'ms · ' + label;
        entry.addEventListener('click', () => { stop(); seek.value = time; paint(time); });
        return entry;
      }));
      const traces = (preview.sequence?.parameterBindings ?? preview.plan?.parameterBindings ?? [])
        .map((entry) => [entry.step ?? entry.cue, entry.field, entry.input, '=', String(entry.value)].join(' '));
      for (const [input, { source, base, value }] of Object.entries(preview.overridesApplied ?? {})) {
        const label = source === 'shared' ? '공유 입력' : source === 'asset preset' ? '자산 프리셋' : '자산 직접 설정';
        traces.push(`${input} · ${label} · ${formatInputValue(base)} → ${formatInputValue(value)}`);
      }
      for (const [anchor, [x, y]] of Object.entries(image?.anchors ?? {})) traces.push(anchor + ' · ' + x + ', ' + y + ' px');
      for (const warning of preview.atlas?.manifest.warnings ?? []) {
        if (warning.code === 'no-padding') traces.push('패딩이 0px이면 선형 필터링에서 옆 스프라이트의 색이 번질 수 있습니다.');
        if (warning.code === 'soft-alpha-threshold') traces.push(warning.cell + ' · 알파 기준으로 픽셀 ' + warning.pixels + '개 제외');
        if (warning.code === 'preserved-nine-slice') traces.push(warning.cell + ' · 9슬라이스 테두리를 보존하기 위해 트리밍 생략');
      }
      get('trace').value = traces.join('\n');
      get('compare').hidden = !preview.image || type === 'atlas' || !pack.presets.size;
      showComparison();
      status.value = results.some(({ status }) => status === 'rejected') ? '일부 미디어 파일을 열지 못했습니다.'
        : preview.atlas ? name + ' · ' + preview.atlas.manifest.frames.length + '개 셀 · ' + preview.atlas.pages.length + '페이지'
          : preview.tileset ? name + ' · ' + Object.keys(preview.tileset.tiles).length + '개 타일 · ' + preview.tileset.size + 'px'
            : preview.environment ? name + ' · 배경 ' + preview.layers.length + '개 · 소품 ' + preview.environment.props.length + '개'
              : preview.kit ? name + ' · 프리팹 ' + preview.kit.prefabs.length + '개 · 메시 ' + preview.kit.meshes.length + '개'
                : preview.image ? name + ' · PNG' : name + ' · ' + preview.duration + 'ms';
      paint();
      catalog.opened(picker.value);
      updateThumbnail();
    } catch (error) {
      if (current === generation) status.value = error.message;
    }
  }

  function selectWidget() {
    if (!preview?.skin) return;
    stop();
    const widget = preview.skin.widgets[get('ui-widget').value];
    if (!widget) return;
    get('ui-state-field').hidden = widget.kind !== 'button';
    get('ui-test').hidden = widget.kind !== 'button';
    const locale = get('ui-locale');
    const language = locale.value;
    const languages = Object.keys(widget.labels ?? {});
    locale.replaceChildren(...languages.map((tag) => new Option(tag)));
    if (languages.includes(language)) locale.value = language;
    get('ui-locale-field').hidden = !languages.length;
    get('ui-test').setAttribute('aria-label', widgetLabel(widget, locale.value) ?? '입력 테스트');
    get('ui-progress-field').hidden = widget.kind !== 'gauge';
    get('ui-width-field').hidden = get('ui-height-field').hidden = widget.kind === 'icon';
    get('ui-progress').value = widget.progress ?? 50;
    get('ui-state').value = 'normal';
    preview.uiMotion = preview.widgetAsset(widget.motion);
    const sound = preview.widgetAsset(widget.sound);
    preview.duration = Math.max(preview.uiMotion?.duration ?? 0, sound?.duration ?? 0);
    preview.mix = sound?.mix;
    seek.max = preview.duration;
    seek.value = 0;
    get('play').disabled = seek.disabled = !preview.duration;
    paint();
  }

  function kitFields() {
    if (!preview?.kit) return;
    const section = get('kit-section').value;
    const name = get('kit-item').value;
    const vertex = Number(get('kit-vertex').value);
    const point = section === 'collider' && preview.contours[name]?.[vertex];
    const box = section === 'hitbox' && preview.boxes[name];
    const model = section === 'mesh' && preview.models.get(name);
    get('kit-x-field').hidden = get('kit-y-field').hidden = !point && !box;
    get('kit-width-field').hidden = get('kit-height-field').hidden = !box;
    get('kit-x').value = box?.x ?? point?.[0] ?? '';
    get('kit-y').value = box?.y ?? point?.[1] ?? '';
    get('kit-width').value = box?.width ?? '';
    get('kit-height').value = box?.height ?? '';
    get('kit-info').value = model ? model.vertices.length + '개 꼭짓점 · ' + model.faces.length + '개 삼각형'
      : box ? '셀 ' + preview.kit.hitboxes.find((entry) => entry.name === name).cel
        : point ? preview.contours[name].length + '개 꼭짓점' : '';
    paint();
  }

  function chooseKitItem() {
    if (!preview?.kit) return;
    const points = get('kit-section').value === 'collider' ? preview.contours[get('kit-item').value] : undefined;
    get('kit-vertex-field').hidden = !points?.length;
    get('kit-vertex').replaceChildren(...(points ?? []).map((_, index) => new Option(String(index + 1), String(index))));
    kitFields();
  }

  function chooseKitSection() {
    if (!preview?.kit) return;
    stop();
    const section = get('kit-section').value;
    const collection = { collider: 'colliders', hitbox: 'hitboxes', mesh: 'meshes' }[section];
    const entries = collection ? preview.kit[collection] : [];
    get('kit-item-field').hidden = !entries.length;
    get('kit-zone-field').hidden = section !== 'scenario';
    get('kit-item').replaceChildren(...entries.map(({ name }) => new Option(name)));
    chooseKitItem();
  }

  function editKitGeometry(event) {
    if (!preview?.kit || !event.currentTarget.checkValidity() || !Number.isFinite(event.currentTarget.valueAsNumber)) return;
    const key = get('kit-item').value;
    const x = get('kit-x').valueAsNumber, y = get('kit-y').valueAsNumber;
    const section = get('kit-section').value;
    priorKit = { section, item: key, vertex: get('kit-vertex').value, time: seek.valueAsNumber };
    if (section === 'collider') {
      const index = Number(get('kit-vertex').value);
      const points = preview.contours[key].map((point, i) => i === index ? [x, y] : point);
      if (convexPolygon(points)) {
        const collider = preview.kit.colliders.find(({ name }) => name === key);
        try { editField(collider.line, 'points', '"' + points.map((point) => point.join(',')).join(';') + '"'); }
        catch (error) { get('kit-info').value = error.message; }
      }
      else {
        priorKit = undefined;
        kitFields();
        get('kit-info').value = '볼록 다각형을 유지하는 좌표를 입력하세요.';
        return;
      }
    } else if (section === 'hitbox') {
      const hitbox = preview.kit.hitboxes.find(({ name }) => name === key);
      const box = [x, y, get('kit-width').valueAsNumber, get('kit-height').valueAsNumber];
      try { editField(hitbox.line, 'box', '"' + box.join(',') + '"'); }
      catch (error) { get('kit-info').value = error.message; }
    }
  }

  function showComparison() {
    const compare = get('compare');
    const gallery = get('comparison-gallery');
    gallery.replaceChildren();
    if (!pack || !preview?.image || compare.hidden || !compare.open) return;
    const { name } = selected();
    const size = Number(get('comparison-size').value);
    for (const style of [undefined, ...pack.presets.keys()].slice(0, 12)) {
      const item = document.createElement('figure');
      const title = document.createElement('figcaption');
      title.textContent = style ?? '기본';
      item.append(title);
      try {
        const sample = packBrowserImages(pack, { ...previewSettings, preset: style }, previewSources).image(name);
        const swatch = document.createElement('canvas');
        swatch.width = swatch.height = size;
        paintPackPreview(swatch, { image: sample });
        item.prepend(swatch);
      } catch (error) { title.textContent += ' · ' + error.message; }
      gallery.append(item);
    }
  }

  get('search').addEventListener('input', () => {
    if (pack) showChoices(picker.value);
  });
  for (const control of [picker, preset]) control.addEventListener('change', update);
  get('apply').addEventListener('click', update);
  get('compare').addEventListener('toggle', () => { if (get('compare').open && preview?.image) showComparison(); });
  get('comparison-size').addEventListener('change', () => showComparison());
  get('rename').addEventListener('click', async () => {
    const next = get('name').value.trim();
    if (!next) return;
    get('rename').disabled = true;
    try {
      const previous = selected().name;
      nextSelection = 'asset:' + next;
      if (await rename(previous, next)) get('name').value = '';
      else nextSelection = undefined;
    } catch (error) {
      nextSelection = undefined;
      status.value = error.message;
    } finally {
      get('rename').disabled = selected().type !== 'asset';
    }
  });
  async function save(selection) {
    if (!preview || !exportSelection) return;
    get('export').disabled = get('bundle').disabled = true;
    try { status.value = await exportSelection(pack, selection, requestSettings(), { sprites: new Map(sprites), audio: new Map(audio) }); }
    catch (error) { status.value = error.message; }
    finally { get('export').disabled = get('bundle').disabled = !preview; }
  }
  get('export').addEventListener('click', () => save(selected()));
  get('bundle').addEventListener('click', () => save({ type: 'bundle' }));
  get('measure').addEventListener('click', async () => {
    const current = generation;
    const report = get('performance');
    const button = get('measure');
    if (!preview || button.disabled) return;
    stop();
    button.disabled = true;
    get('play').disabled = true;
    seek.disabled = true;
    report.hidden = false;
    report.value = '프레임 측정 중';
    let peak = 0, omitted = 0, elapsed = 0, longest = 0;
    const frames = 60;
    try {
      for (let frame = 0; frame < frames; frame++) {
        if (current !== generation) return;
        const started = performance.now();
        const stats = paintPackPreview(canvas, preview, frame / frames * preview.duration, previewSprites, layer, { measure: true });
        const duration = performance.now() - started;
        elapsed += duration;
        longest = Math.max(longest, duration);
        peak = Math.max(peak, stats.particles ?? 0);
        omitted = Math.max(omitted, stats.omittedParticles ?? 0);
        if (frame % 6 === 5) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      if (current !== generation) return;
      report.value = `${frames}프레임 · 평균 ${(elapsed / frames).toFixed(2)}ms · 최대 ${longest.toFixed(2)}ms · 최대 입자 ${peak} · 최대 생략 ${omitted}`;
    } catch (error) { if (current === generation) report.value = error.message; }
    finally {
      if (current === generation) {
        get('play').disabled = seek.disabled = button.disabled = false;
        paint();
      }
    }
  });
  seek.addEventListener('input', () => { stop(); paint(); });
  get('tile').addEventListener('change', () => paint());
  get('channel').addEventListener('change', () => paint());
  get('matte').addEventListener('change', () => paint());
  get('atlas-page').addEventListener('change', selectAtlasPage);
  get('ui-widget').addEventListener('change', selectWidget);
  for (const key of ['ui-state', 'ui-width', 'ui-height', 'ui-scale', 'ui-progress', 'ui-locale']) get(key).addEventListener('input', () => paint());
  const uiControl = get('ui-test');
  function previewUiState(state) {
    if (get('ui-state').value === 'disabled' || preview?.skin?.widgets[get('ui-widget').value]?.kind !== 'button') return;
    get('ui-state').value = state;
    paint();
  }
  uiControl.addEventListener('pointerover', () => previewUiState('hover'));
  uiControl.addEventListener('pointerout', () => previewUiState(document.activeElement === uiControl ? 'focus' : 'normal'));
  uiControl.addEventListener('pointerdown', () => previewUiState('pressed'));
  uiControl.addEventListener('pointercancel', () => previewUiState('normal'));
  uiControl.addEventListener('keydown', (event) => { if (event.key === ' ' || event.key === 'Enter') previewUiState('pressed'); });
  uiControl.addEventListener('click', () => {
    if (get('ui-state').value === 'disabled') return;
    previewUiState('focus');
    if (!get('play').disabled) { stop(); get('play').click(); }
  });
  let gamepadFrame;
  uiControl.addEventListener('focus', () => {
    previewUiState('focus');
    if (!navigator.getGamepads) return;
    cancelAnimationFrame(gamepadFrame);
    let down = false;
    let ready = false;
    function checkGamepad() {
      if (document.activeElement !== uiControl || uiControl.hidden || get('ui-controls').hidden) return;
      let pads;
      try { pads = Array.from(navigator.getGamepads()).filter(Boolean); }
      catch { return; }
      const pressed = pads.some((pad) => pad.buttons[0]?.pressed);
      if (pressed && !down && ready) previewUiState('pressed');
      if (!pressed && down && ready && pads.length) uiControl.click();
      if (down && !pads.length) previewUiState('focus');
      if (!pressed) ready = true;
      down = pressed;
      gamepadFrame = requestAnimationFrame(checkGamepad);
    }
    gamepadFrame = requestAnimationFrame(checkGamepad);
  });
  uiControl.addEventListener('blur', () => {
    cancelAnimationFrame(gamepadFrame);
    previewUiState('normal');
  });
  for (const key of ['material-dissolve', 'material-background']) get(key).addEventListener('input', () => paint());
  get('genre-guide').addEventListener('change', () => paint());
  get('terrain-view').addEventListener('change', () => { get('terrain-info').value = ''; paint(); });
  get('terrain-region').addEventListener('change', () => { terrainCorner = undefined; });
  get('terrain-collision').addEventListener('input', () => paint());
  get('kit-section').addEventListener('change', chooseKitSection);
  get('kit-item').addEventListener('change', chooseKitItem);
  get('kit-vertex').addEventListener('change', kitFields);
  get('kit-zones').addEventListener('input', () => paint());
  for (const key of ['x', 'y', 'width', 'height']) get('kit-' + key).addEventListener('change', editKitGeometry);
  for (const key of ['pan', 'phase', 'ratio', 'lighting', 'masks', 'seams']) get('environment-' + key).addEventListener('input', () => paint());
  get('environment-layer').addEventListener('change', showEnvironmentDepth);
  get('environment-depth').addEventListener('change', () => {
    const layer = selectedEnvironmentLayer();
    const depth = get('environment-depth');
    if (!layer?.line || !depth.validity.valid || !Number.isFinite(depth.valueAsNumber)) {
      showEnvironmentDepth();
      return;
    }
    if (Math.abs(depth.valueAsNumber / 100 - layer.depth) < 1e-10) return;
    priorEnvironment = { selection: picker.value, layer: layer.name, time: seek.valueAsNumber, pan: get('environment-pan').valueAsNumber,
      phase: get('environment-phase').value };
    try { editField(layer.line, 'depth', depth.valueAsNumber + '%'); }
    catch (error) { priorEnvironment = undefined; status.value = error.message; showEnvironmentDepth(); }
  });
  get('environment-measure').addEventListener('click', async () => {
    if (!preview?.environment) return;
    const current = generation;
    const button = get('environment-measure');
    const output = get('environment-report');
    button.disabled = true;
    output.value = '텍스처 측정 중';
    try {
      const { layers, environment } = preview;
      const reports = [];
      for (const layer of layers.filter(({ repeat }) => repeat === 'tile')) {
        const seams = measureLayerSeams(layer.art);
        const stats = await compareLayerStorage(layer, environment.width * 3);
        reports.push([layer.name, '가로 경계 ' + seams.boundaryMean + ' / 내부 ' + seams.internalMean,
          '세로 경계 ' + seams.verticalBoundaryMean + ' / 내부 ' + seams.verticalInternalMean,
          stats.webpBytes ? stats.fullPngBytes + ' → ' + stats.webpBytes + ' B · RMSE ' + stats.rmse : stats.pngBytes + ' B'].join(' · '));
        if (current !== generation) return;
      }
      output.value = reports.join(' / ');
    } catch (error) { if (current === generation) output.value = error.message; }
    finally { if (current === generation) button.disabled = false; }
  });
  get('terrain-reset').addEventListener('click', () => {
    if (!preview?.tileset) return;
    const view = get('terrain-view').value;
    const original = initialTerrain.get(preview.tileset.name)?.[view] ?? preview.tileset.layouts[view];
    preview.grids[view] = original.map((row) => [...row]);
    get('terrain-info').value = '';
    persistTerrainLayout(view);
  });
  get('room-collision').addEventListener('change', () => paint());
  canvas.addEventListener('click', (event) => {
    if (preview?.room) {
      const layout = preview.sequence.room.layout;
      const grid = preview.room.grids[layout];
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((event.clientX - rect.left) * grid[0].length / rect.width);
      const y = Math.floor((event.clientY - rect.top) * grid.length / rect.height);
      const brush = get('room-brush').value;
      if (brush && grid[y]?.[x] !== undefined && grid[y][x] !== brush) {
        const text = grid.map((row, rowIndex) => row.map((tile, columnIndex) =>
          rowIndex === y && columnIndex === x ? brush : tile ?? '.').join(' ')).join(' / ');
        priorRoom = { brush, time: seek.valueAsNumber };
        try {
          editField(preview.room.tileset.layoutLines[layout], 'rows', '"' + text + '"');
          get('room-info').value = [x + ',' + y, brush].join(' · ');
        } catch (error) {
          priorRoom = undefined;
          get('room-info').value = error.message;
        }
        return;
      }
      const item = pickTerrainTile(preview.room.tileset, grid, x, y);
      get('room-info').value = item ? [x + ',' + y, item.tile.name, item.tile.material, item.tile.sound].filter(Boolean).join(' · ') : '빈 타일';
      const name = get('room-event').value;
      if (!item || !name || brush) return;
      try {
        const text = get('event').value;
        const settings = text.trim() ? JSON.parse(text) : {};
        // Clicks replace the previous preview signal of the same name.
        settings.signals = [...(settings.signals ?? []).filter((signal) => signal.name !== name),
          { name, at: 0, data: { cell: [x, y] } }];
        get('event').value = JSON.stringify(settings, null, 2);
        void update();
      } catch (error) { get('room-info').value = error.message; }
      return;
    }
    if (!preview?.tileset) return;
    const grid = preview.grids[get('terrain-view').value];
    const rect = canvas.getBoundingClientRect();
    const { left, top, cell } = terrainBounds(canvas, grid);
    const x = Math.floor(((event.clientX - rect.left) * canvas.width / rect.width - left) / cell);
    const y = Math.floor(((event.clientY - rect.top) * canvas.height / rect.height - top) / cell);
    if (grid[y]?.[x] === undefined) return;
    const brush = get('terrain-brush').value;
    if (brush) {
      const view = get('terrain-view').value;
      const mode = get('terrain-region').value;
      const replacement = brush === '.' ? null : brush;
      if (mode === 'rectangle' && !(terrainCorner?.preview === preview && terrainCorner.view === view && terrainCorner.brush === brush)) {
        terrainCorner = { preview, view, brush, x, y };
        get('terrain-info').value = `${x}, ${y} · 반대쪽 모서리를 선택하세요.`;
        return;
      }
      const start = mode === 'rectangle' ? terrainCorner : { x, y };
      terrainCorner = undefined;
      if (mode === 'connected') fillTerrainRegion(grid, x, y, replacement);
      else {
        for (let row = Math.min(y, start.y); row <= Math.max(y, start.y); row++) {
          grid[row].fill(replacement, Math.min(x, start.x), Math.max(x, start.x) + 1);
        }
      }
    }
    const item = pickTerrainTile(preview.tileset, grid, x, y);
    get('terrain-info').value = item
      ? `${x}, ${y} · ${item.tile.name} · ${item.tile.material} · ${item.tile.sound ?? ''} · 연결 ${item.mask} · 변형 ${item.variant}`
      : `${x}, ${y} · 빈 타일`;
    if (brush) persistTerrainLayout(get('terrain-view').value);
    else paint();
  });
  function persistTerrainLayout(view) {
    const line = preview.tileset.layoutLines[view];
    const rows = preview.grids[view].map((row) => row.map((tile) => tile ?? '.').join(' ')).join(' / ');
    if (!line) { paint(); return; }
    priorTerrain = { view, brush: get('terrain-brush').value, info: get('terrain-info').value, time: seek.valueAsNumber };
    try {
      editField(line, 'rows', '"' + rows + '"');
      paint();
    } catch (error) {
      priorTerrain = undefined;
      get('terrain-info').value = error.message;
    }
  }
  get('play').addEventListener('click', async () => {
    if (playing) { stop(); return; }
    if (!preview?.duration) return;
    const current = generation;
    let from = seek.valueAsNumber;
    if (from >= preview.duration) from = 0;
    playing = true;
    get('play').textContent = '정지';
    try {
      const mix = preview.kit && get('kit-section').value !== 'scenario' ? undefined : preview.mix?.(rate);
      if (mix?.left.length) {
        audioContext ??= new AudioContext();
        await audioContext.resume();
        if (current !== generation || !playing) return;
        player = audioContext.createBufferSource();
        player.buffer = audioContext.createBuffer(mix.right ? 2 : 1, mix.left.length, rate);
        player.buffer.copyToChannel(mix.left, 0);
        if (mix.right) player.buffer.copyToChannel(mix.right, 1);
        if (!playbackGain) {
          playbackGain = audioContext.createGain();
          playbackGain.connect(audioContext.destination);
        }
        playbackGain.gain.value = muted ? 0 : 1;
        player.connect(playbackGain);
        player.start(0, from / 1000);
      }
    } catch (error) { status.value = error.message; }
    const started = performance.now();
    const frame = (now) => {
      if (!playing || current !== generation || !preview) return;
      const time = Math.min(preview.duration, from + now - started);
      seek.value = time;
      paint(time);
      if (time >= preview.duration) stop();
      else animation = requestAnimationFrame(frame);
    };
    animation = requestAnimationFrame(frame);
  });

  return {
    setMuted(value) {
      muted = value;
      if (playbackGain) playbackGain.gain.value = muted ? 0 : 1;
    },
    async open(document, reset) {
      if (reset || pack?.name !== document.name) {
        this.clear();
        get('event').value = '';
        get('search').value = '';
      }
      if (pack !== document) imageSources = undefined;
      pack = document;
      stale = false;
      element.hidden = false;
      catalog.bind(pack, catalogScope?.(), reset);
      showChoices(nextSelection ?? (picker.value || (pack.skins?.size ? 'skin:' + pack.skins.keys().next().value
        : pack.materials?.size ? 'material:' + pack.materials.keys().next().value : pack.tilesets.size ? 'tileset:' + pack.tilesets.keys().next().value
          : pack.environments.size ? 'environment:' + pack.environments.keys().next().value : pack.gameKits.size ? 'gamekit:' + pack.gameKits.keys().next().value
            : pack.sequences.size ? 'sequence:' + pack.sequences.keys().next().value : '')));
      nextSelection = undefined;
      const previous = preset.value;
      preset.replaceChildren(new Option('기본', ''), ...[...pack.presets.keys()].map((name) => new Option(name, name)));
      preset.value = pack.presets.has(previous) ? previous : '';
      await update();
    },
    clear() {
      generation++;
      stop();
      preview = undefined;
      previewSprites = undefined;
      previewSettings = undefined;
      previewSources = imageSources = undefined;
      pack = undefined;
      stale = false;
      priorRoom = undefined;
      initialTerrain.clear();
      picker.replaceChildren();
      for (const data of sprites.values()) for (const image of data.images) image.close();
      sprites.clear();
      audio.clear();
      element.hidden = true;
    },
    hold(message) {
      if (!pack || element.hidden) return false;
      stale = true;
      generation++;
      stop();
      get('status').value = message;
      get('export').disabled = get('bundle').disabled = get('rename').disabled = true;
      return true;
    },
  };
}

function waveformCanvas(width, height, plan, audio) {
  const picture = document.createElement('canvas');
  picture.width = width;
  picture.height = height;
  const context = picture.getContext('2d');
  const { left } = mixTimelineChannels({ ...plan, duration: Math.min(plan.duration, 12000) }, 8000, audio);
  context.strokeStyle = '#68CBAD';
  context.beginPath();
  const bucket = Math.max(1, Math.ceil(left.length / width));
  for (let x = 0; x < width; x++) {
    let peak = 0;
    for (let i = x * bucket; i < Math.min((x + 1) * bucket, left.length); i++) peak = Math.max(peak, Math.abs(left[i]));
    context.moveTo(x + .5, height / 2 - peak * height * .43);
    context.lineTo(x + .5, height / 2 + peak * height * .43);
  }
  context.stroke();
  return picture;
}
