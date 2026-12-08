import { readPng, spritePath, validateSpritePackage } from './sprite-project.mjs';

const endpoint = '/api/project/unity';
const packageEndpoint = '/api/unity-package';

export function spriteFromUnity(asset, inventory, name) {
  const assets = new Map(inventory.filter(({ kind }) => kind === 'sprite').map((item) => [item.guid, item]));
  const usesAnimation = asset.kind === 'clip';
  const keys = asset.animation ?? [];
  const guids = [...new Set(keys.map(({ guid }) => guid))];
  const missing = usesAnimation && guids.find((guid) => !assets.has(guid));
  if (missing) throw new RangeError(`클립의 Unity 텍스처 GUID를 찾을 수 없습니다: ${missing}.`);
  const textures = usesAnimation ? guids.map((guid) => assets.get(guid)) : [asset];
  if (!textures.length || textures.some((texture) => !texture.width || !texture.height) || textures.length > 64) {
    throw new RangeError('Unity 클립에 로컬 PNG 텍스처가 필요합니다.');
  }
  const pages = textures.map(({ width, height }) => ({ width, height }));
  const frames = textures.flatMap((texture, page) => {
    const units = texture.sprites ?? [{ id: '21300000', name: texture.path, rect: [0, 0, texture.width, texture.height], pivot: [.5, .5] }];
    return units.map(({ id, rect: [x, y, width, height], pivot: [px, py] }, index) => ({
      page, x, y, width, height, pivot: [px * width, py * height], duration: 1,
      id: texture.guid && id ? `unity-${texture.guid}-${id}-${index}` : 'texture-' + page + '-sprite-' + index,
      unityID: id,
    }));
  });
  let ordered = frames.map((frame) => ({ ...frame, duration: 1000 / 24 }));
  const markers = [];
  if (usesAnimation) {
    const finalStep = 1000 / (asset.sampleRate > 0 ? asset.sampleRate : 60);
    ordered = keys.map((current, index) => {
      const page = textures.findIndex(({ guid }) => guid === current.guid);
      const found = frames.find((frame) => frame.page === page && frame.unityID === current.id);
      if (!found) throw new RangeError(`클립에서 Unity 스프라이트 파일 ID ${current.id}를 찾을 수 없습니다: ${textures[page].path}.`);
      const end = keys[index + 1]?.atMs ?? (asset.lengthMs > current.atMs ? asset.lengthMs : current.atMs + finalStep);
      const duration = end - (index ? current.atMs : 0);
      if (duration < 1) throw new RangeError('클립 키 시간이 겹치거나 GSpec의 최소 표시 시간보다 짧습니다.');
      return { ...found, id: `unity-${current.guid}-${current.id}-key-${index}`, duration: Number(duration.toFixed(6)) };
    });
    const starts = [];
    let length = 0;
    for (const frame of ordered) { starts.push(length); length += frame.duration; }
    for (const { name, atMs } of asset.events ?? []) {
      if (!/^[a-z][\w-]{0,63}$/i.test(name) || !Number.isFinite(atMs) || atMs < 0 || atMs >= length) continue;
      const frame = starts.findLastIndex((start) => start <= atMs);
      markers.push({ name, frame, offset: atMs - starts[frame] });
    }
  }
  return { clip: { version: 1, name, pages, frames: ordered, ...(markers.length && { markers }),
    ...(usesAnimation && { playback: asset.loop ? 'loop' : 'hold' }) }, textures };
}

export function unityInspector(element, { canInspect, saveSprite, downloadDraft, downloadPackage, openSprite, assignPreview }) {
  const get = (name) => element.querySelector('[data-unity-' + name + ']');
  const listing = get('list');
  const filter = get('filter');
  const status = get('status');
  const details = get('details');
  const convert = get('convert');
  const preview = get('preview');
  const scan = get('scan');
  const packageField = get('package');
  const nameField = get('name');
  let assets = [];
  let request = 0;
  let selection;
  let workspace;
  let archive;
  let reading;
  function fill() {
    const query = filter.value.toLowerCase().trim();
    const matches = assets.filter(({ path, kind }) => (path + ' ' + kind).toLowerCase().includes(query));
    listing.replaceChildren(new Option('파일 선택', ''), ...matches.slice(0, 180).map(({ path, kind }) => new Option(kind + ' · ' + path, path)));
    listing.value = '';
    selection = undefined;
    details.value = matches.length + '개 파일' + (matches.length > 180 ? ' · 검색어로 범위를 좁히세요.' : '');
    convert.disabled = true;
    preview.disabled = true;
  }
  async function inventoryFrom(file) {
    const current = ++request;
    const target = workspace;
    reading?.abort();
    const controller = new AbortController();
    reading = controller;
    archive = undefined;
    assets = [];
    fill();
    status.value = file ? `${file.name} 확인 중` : 'Unity Assets 검색 중';
    try {
      const response = await fetch(file ? packageEndpoint : endpoint, file ? {
        method: 'POST', body: file, signal: controller.signal, headers: { 'Content-Type': 'application/octet-stream' },
      } : { signal: controller.signal });
      if (!response.ok) throw new Error((await response.text()).trim());
      const inventory = await response.json();
      if (current !== request || target !== workspace) return;
      archive = file;
      assets = inventory.assets;
      fill();
      status.value = [file?.name, inventory.truncated && '처음 20,000개 파일 표시'].filter(Boolean).join(' · ');
    } catch (error) { if (current === request) status.value = error.message; }
    finally { if (reading === controller) reading = undefined; }
  }

  scan.addEventListener('click', () => {
    if (!canInspect()) return;
    packageField.value = '';
    void inventoryFrom();
  });
  packageField.addEventListener('change', () => {
    const file = packageField.files[0];
    if (!file) return;
    if (!/\.unitypackage$/i.test(file.name)) { status.value = '.unitypackage 파일을 선택하세요.'; return; }
    void inventoryFrom(file);
  });
  filter.addEventListener('input', fill);
  listing.addEventListener('change', () => {
    selection = assets.find(({ path }) => path === listing.value);
    if (!selection) { convert.disabled = preview.disabled = true; return; }
    const suggested = selection.path.split('/').at(-1).replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
    nameField.value = (/^[a-z]/.test(suggested) ? suggested : 'unity_' + suggested).slice(0, 64);
    details.value = [...selection.supported ?? [], ...selection.notes ?? [],
      ...(selection.sprites?.length ? [selection.sprites.length + '개 영역'] : []),
      ...(selection.animation?.length ? [selection.animation.length + '개 프레임 키'] : []),
      ...(archive ? [archive.name] : []),
      ...(selection.references ?? []).map((guid) => selection.referencePaths?.[guid] ?? guid)].join('\n');
    convert.disabled = !(selection.draft || selection.width || selection.animation?.length);
    preview.disabled = !assignPreview || !(selection.width || selection.animation?.length);
    convert.textContent = selection.draft ? '.gspec 초안 받기' : 'GSpec 스프라이트 생성';
  });
  async function convertSelection(toPreview) {
    const asset = selection;
    if (!asset) return;
    if (asset.draft) {
      downloadDraft(asset.draft, nameField.value + '.gspec');
      return;
    }
    convert.disabled = true;
    preview.disabled = true;
    const target = workspace;
    const current = request;
    const file = archive;
    const isCurrent = () => target === workspace && current === request;
    try {
      const name = nameField.value;
      const path = spritePath(name);
      const { clip, textures } = spriteFromUnity(asset, assets, name);
      let images;
      if (file) {
        const query = new URLSearchParams();
        for (const item of textures) query.append('image', item.path);
        const response = await fetch(packageEndpoint + '?' + query, { method: 'POST', body: file,
          headers: { 'Content-Type': 'application/octet-stream' } });
        if (!response.ok) throw new Error((await response.text()).trim());
        const pixels = await response.json();
        images = textures.map(({ path }) => pixels[path]);
      } else {
        images = await Promise.all(textures.map(async ({ path }) => {
          const response = await fetch('/api/project/image?path=' + encodeURIComponent(path));
          if (!response.ok) throw new Error((await response.text()).trim());
          return readPng(await response.blob());
        }));
      }
      if (!isCurrent()) return;
      const origin = { format: 'Unity', file: file ? `${file.name} / ${asset.path}` : asset.path };
      const data = validateSpritePackage({ version: 1, clip, images, origin });
      await saveSprite(path, data);
      if (!isCurrent()) return;
      if (!canInspect()) downloadPackage(data, path.split('/').at(-1));
      status.value = `${asset.path} → ${path}`;
      await openSprite(path);
      if (toPreview && isCurrent()) await assignPreview(path);
    } catch (error) { if (isCurrent()) status.value = error.message; }
    finally {
      if (selection === asset && isCurrent()) {
        convert.disabled = false;
        preview.disabled = !assignPreview;
      }
    }
  }
  convert.addEventListener('click', () => void convertSelection(false));
  preview.addEventListener('click', () => void convertSelection(true));
  return {
    update(key) {
      element.hidden = false;
      scan.hidden = !canInspect();
      if (key === workspace) return;
      workspace = key;
      request++;
      reading?.abort();
      archive = undefined;
      packageField.value = '';
      assets = [];
      fill();
      status.value = '';
    },
  };
}
