import { catalogItems, referencedBy } from '../runtime/pack-catalog.mjs';

const kinds = {
  effect: '이펙트', motion: '모션', sound: '사운드', texture: '텍스처', sprite: '스프라이트', mask: '마스크',
  palette: '팔레트', skin: '게임 UI', material: '2D 재질', tileset: '지형 타일셋', environment: '배경과 조명',
  gamekit: '게임 데이터', atlas: '아틀라스', sequence: '시퀀스',
};
const button = (text) => Object.assign(document.createElement('button'), { type: 'button', className: 'button compact', textContent: text });
const writablePalette = (asset) => asset?.block && !asset.imported &&
  !asset.block.body.some(({ text }) => /^\s*(?:base\s*=|shade\b|ramp\b)/.test(text));

export function createAssetBrowser(get, actions) {
  const scope = get('catalog');
  const checks = new Set();
  const thumbs = new Map();
  let pack, items = [], selection, paletteInputs = {}, canonical = '';

  function preferences(change) {
    const stored = actions.preferences?.(change);
    return stored && typeof stored === 'object' ? stored : {};
  }

  function selectOptions(control, choices, empty) {
    const value = control.value;
    control.replaceChildren(...(empty === undefined ? [] : [new Option(empty, '')]), ...choices.map(([key, label]) => new Option(label, key)));
    if ([...control.options].some((option) => option.value === value)) control.value = value;
  }

  function render() {
    if (!scope.open || !pack) return;
    const state = preferences();
    const favorite = state.favorites ?? [];
    const recent = state.recent ?? [];
    const query = get('search').value.trim().toLowerCase();
    const kind = get('catalog-kind').value, tag = get('catalog-tag').value, usage = get('catalog-usage').value;
    const tab = get('catalog-list').value;
    const usageItems = usage ? new Set(referencedBy(items, usage).map(({ key }) => key)) : undefined;
    let visible = items.filter((item) => (!kind || item.kind === kind) && (!tag || item.tags.includes(tag)) &&
      (!query || [item.name, ...item.tags, kinds[item.kind], item.license, item.origin].some((term) => term?.toLowerCase().includes(query))) &&
      (!usageItems || usageItems.has(item.key)) && (!tab || (tab === 'favorites' ? favorite : recent).includes(item.key)));
    if (tab === 'recent') visible = visible.sort((a, b) => recent.indexOf(a.key) - recent.indexOf(b.key));
    const results = get('catalog-assets');
    const focusedKey = document.activeElement?.closest('.catalog-asset')?.dataset.key;
    const focusedSlot = document.activeElement?.dataset.role;
    results.replaceChildren(...visible.map((item) => {
      const card = document.createElement('div');
      card.className = 'catalog-asset';
      card.dataset.key = item.key;
      const asset = button(item.name);
      asset.dataset.role = 'open';
      asset.tabIndex = item.key === (focusedKey ?? (visible.some(({ key }) => key === selection) ? selection : visible[0]?.key)) ? 0 : -1;
      asset.setAttribute('aria-pressed', String(item.key === selection));
      asset.addEventListener('click', () => actions.open(item.key));
      const preview = thumbs.get(item.key);
      if (preview) {
        const picture = document.createElement('img');
        picture.src = preview;
        picture.alt = '';
        picture.width = 76;
        picture.height = 43;
        picture.dataset.matte = get('catalog-matte').value;
        asset.prepend(picture);
      }
      const detail = document.createElement('small');
      detail.textContent = [kinds[item.kind], ...item.tags, item.license].filter(Boolean).join(' · ');
      if (item.origin) asset.title = item.origin;
      asset.append(detail);
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.role = 'check';
      checkbox.checked = checks.has(item.name);
      checkbox.setAttribute('aria-label', item.name + ' 일괄 편집에 선택');
      checkbox.addEventListener('input', () => {
        if (checkbox.checked) checks.add(item.name);
        else checks.delete(item.name);
        get('catalog-status').value = checks.size + '개 선택';
      });
      card.append(asset, checkbox);
      return card;
    }));
    if (!visible.length) results.textContent = '일치하는 애셋이 없습니다.';
    if (focusedKey) [...results.children].find((cell) => cell.dataset.key === focusedKey)
      ?.querySelector('[data-role="' + focusedSlot + '"]')?.focus({ preventScroll: true });
    const selected = items.find((item) => item.key === selection);
    get('catalog-favorite').disabled = !selected;
    get('catalog-favorite').setAttribute('aria-pressed', String(favorite.includes(selection)));
    get('catalog-source').disabled = !selected?.line;
    const related = get('catalog-related');
    const source = selected ? referencedBy(items, selected.name) : [];
    related.replaceChildren(...source.map((entry) => {
      const jump = button(entry.name);
      jump.title = (selected?.name ?? '') + ' 사용처 · ' + kinds[entry.kind];
      jump.addEventListener('click', () => actions.open(entry.key));
      return jump;
    }));
  }

  function selectSwatch() {
    const input = pack?.inputs[get('catalog-palette-name').value];
    const name = get('catalog-palette-name').value;
    const slots = paletteInputs[name] ?? input?.default;
    selectOptions(get('catalog-swatch'), Object.keys(slots ?? {}).map((value) => [value, value]));
    get('catalog-color').value = slots?.[get('catalog-swatch').value] ?? '#000000';
    get('catalog-palette-apply').disabled = !input || !paletteInputs[name] || !writablePalette(pack.assets.get(name));
  }

  get('catalog-palette-name').addEventListener('change', selectSwatch);
  get('catalog-swatch').addEventListener('change', selectSwatch);
  get('catalog-color').addEventListener('change', () => {
    const name = get('catalog-palette-name').value;
    const input = pack?.inputs[name];
    const slot = get('catalog-swatch').value;
    if (!input?.default || !slot) return;
    paletteInputs[name] = { ...input.default, ...paletteInputs[name], [slot]: get('catalog-color').value.toUpperCase() };
    get('catalog-usage').value = name;
    get('catalog-list').value = '';
    get('catalog-kind').value = '';
    get('catalog-tag').value = '';
    get('search').value = '';
    get('catalog-palette-apply').disabled = !writablePalette(pack.assets.get(name));
    get('catalog-palette-status').value = referencedBy(items, name).length + '개 사용처에 적용';
    thumbs.clear();
    render();
    actions.refresh();
  });
  get('catalog-palette-reset').addEventListener('click', () => {
    paletteInputs = {};
    selectSwatch();
    thumbs.clear();
    get('catalog-palette-status').value = '';
    render();
    actions.refresh();
  });
  get('catalog-palette-apply').addEventListener('click', () => {
    const name = get('catalog-palette-name').value;
    const input = pack.assets.get(name);
    if (!input || !paletteInputs[name]) return;
    try {
      actions.palette(input, paletteInputs[name]);
      delete paletteInputs[name];
      get('catalog-palette-status').value = '팔레트 변경을 코드에 반영했습니다.';
      selectSwatch();
    } catch (error) { get('catalog-palette-status').value = error.message; }
  });
  get('catalog-favorite').addEventListener('click', () => {
    if (!selection) return;
    const stored = preferences();
    const list = stored.favorites ?? [];
    const favorites = list.includes(selection) ? list.filter((key) => key !== selection) : [...list, selection];
    preferences({ favorites: favorites.slice(-96) });
    render();
  });
  get('catalog-source').addEventListener('click', () => {
    const location = items.find(({ key }) => key === selection)?.line;
    if (location) actions.source(location);
  });
  get('catalog-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!checks.size) {
      get('catalog-status').value = '먼저 애셋을 선택하세요.';
      return;
    }
    const payload = Object.fromEntries([...new FormData(event.currentTarget)].flatMap(([name, raw]) => {
      const value = raw.trim();
      if (!value) return [];
      return [[name, value === '~' ? null : (name === 'width' || name === 'height') ? value + 'px' : value]];
    }));
    if (!Object.keys(payload).length) return;
    try {
      actions.batch([...checks], payload);
      get('catalog-status').value = checks.size + '개 애셋에 적용했습니다.';
    } catch (error) { get('catalog-status').value = error.message; }
  });
  scope.addEventListener('toggle', () => { render(); if (scope.open) actions.thumbnail(); });
  get('catalog-assets').addEventListener('keydown', (event) => {
    if (!event.target.matches('button[data-role="open"]') || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const entries = [...get('catalog-assets').querySelectorAll('button[data-role="open"]')];
    const current = entries.indexOf(event.target);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1
      : Math.max(0, Math.min(entries.length - 1, current + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1)));
    event.preventDefault();
    event.target.tabIndex = -1;
    entries[next].tabIndex = 0;
    entries[next].focus();
  });
  for (const key of ['kind', 'tag', 'usage', 'list', 'matte']) get('catalog-' + key).addEventListener('change', render);
  get('search').addEventListener('input', render);

  return {
    render, inputs: () => paletteInputs,
    bind(document, newScope, reset) {
      pack = document;
      const available = catalogItems(pack);
      if (canonical !== newScope || reset) {
        canonical = newScope;
        checks.clear();
        thumbs.clear();
        paletteInputs = {};
        for (const filter of ['kind', 'tag', 'usage', 'list']) get('catalog-' + filter).value = '';
      } else {
        for (const key of [...checks]) if (!available.some(({ name }) => name === key)) checks.delete(key);
        for (const [name, values] of Object.entries(paletteInputs))
          if (!pack.inputs[name] || Object.keys(values).some((key) => !Object.hasOwn(pack.inputs[name].default, key))) delete paletteInputs[name];
        thumbs.clear();
      }
      items = available;
      const labels = [...new Set(items.map(({ kind }) => kind))].map((kind) => [kind, kinds[kind]]);
      selectOptions(get('catalog-kind'), labels, '모든 유형');
      selectOptions(get('catalog-tag'), [...new Set(items.flatMap(({ tags }) => tags))].sort().map((tag) => [tag, tag]), '모든 태그');
      const references = new Set(items.flatMap(({ refs }) => refs));
      selectOptions(get('catalog-usage'), [...references].filter((name) => items.some((entry) => entry.name === name)).sort().map((name) => [name, name]), '전체 제품');
      const palettes = Object.values(pack.inputs).filter(({ type }) => type === 'palette');
      get('catalog-palette').hidden = !palettes.length;
      selectOptions(get('catalog-palette-name'), palettes.map(({ name }) => [name, name]));
      selectOptions(get('catalog-form').elements.preset, [['~', '기본 프리셋 제거'], ...[...pack.presets.keys()].map((name) => [name, name])], '유지');
      selectSwatch();
      render();
    },
    opened(key) {
      selection = key;
      const history = preferences().recent ?? [];
      if (history[0] !== key) preferences({ recent: [key, ...history.filter((item) => item !== key)].slice(0, 24) });
      render();
    },
    thumbnail(key, renderThumbnail) {
      if (!scope.open || thumbs.has(key) || key !== selection) return;
      thumbs.set(key, renderThumbnail());
      render();
    },
  };
}
