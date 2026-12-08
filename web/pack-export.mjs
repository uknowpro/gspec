import { encodeWav } from '../runtime/effect.mjs';
import { serializeRuntimePack } from '../runtime/pack-payload.mjs';
import { serializeRuntime } from '../runtime/runtime.mjs';
import { buildFingerprint, effectFiles, layoutFrames, motionExport, renderBufferBytes, rgbaPNG, zipBuildFiles } from './export-assets.mjs';
import { buildPackPreview, packMedia, paintPackPreview } from './pack-preview.mjs';
import { loadPackImages, packBrowserImages } from './generated-pack-images.mjs';
import { generatedSpriteName } from '../runtime/pack-images.mjs';
import { buildSpriteAtlas, spriteAtlasFiles } from './pack-atlas.mjs';
import { directorExport } from '../runtime/director.mjs';
import { progressMask, skinResources } from '../runtime/ui-skin.mjs';
import { materialImageSlots, materialResources, materialSupport, paintSpriteMaterial } from '../runtime/sprite-material.mjs';
import { terrainAtlas, tileResources } from '../runtime/tileset.mjs';
import { environmentResources } from '../runtime/environment.mjs';
import { environmentFiles } from './environment-export.mjs';
import { kitResources } from '../runtime/game-kit.mjs';
import { exportGameKit } from './game-kit-export.mjs';
import { catalogItems } from '../runtime/pack-catalog.mjs';
import { buildGuide, outputNameInFolder } from './build-provenance.mjs';
import { resolvePackAsset } from '../runtime/pack.mjs';
import { genreFixture } from './genre-scenes.mjs';

const encoder = new TextEncoder();
const rate = 44100;

function base64Bytes(data) {
  return Uint8Array.from(atob(data), (value) => value.charCodeAt(0));
}

async function mediaIndex(assets, { sprites, audio, masks }, sceneForAsset, imageFiles) {
  const files = new Map();
  async function intern(bytes, ext) {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const name = 'media/' + hash + '.' + ext;
    files.set(name, { name, bytes });
    return name;
  }
  const { sprites: spritePaths, audio: samplePaths } = packMedia(assets);
  const spritePathsToFiles = new Map();
  const audioPathsToFiles = new Map();
  for (const path of spritePaths) {
    const sprite = sprites.get(path);
    if (!sprite?.raw && !sprite?.bytes) throw new Error('Missing pack sprite: ' + path);
    const pages = [];
    if (sprite.bytes) pages.push(imageFiles.get(generatedSpriteName(path)) ?? await intern(await sprite.bytes(), 'png'));
    else for (const data of sprite.raw) pages.push(await intern(base64Bytes(data), 'png'));
    spritePathsToFiles.set(path, pages);
  }
  for (const path of samplePaths) {
    const source = audio.get(path);
    if (!source) throw new Error('Missing pack sample: ' + path);
    audioPathsToFiles.set(path, await intern(new Uint8Array(source.bytes), 'wav'));
  }
  return {
    files: [...files.values()],
    payload(asset) {
      const links = packMedia([asset]);
      const spriteFiles = Object.fromEntries([...links.sprites].map((path) => [path, spritePathsToFiles.get(path)]));
      const audioFiles = Object.fromEntries([...links.audio].map((path) => [path, audioPathsToFiles.get(path)]));
      const spriteClips = Object.fromEntries([...links.sprites].map((path) => [path, sprites.get(path).clip]));
      return serializeRuntime(asset.effect, {
        scene: sceneForAsset(asset), spriteFiles, spriteClips, spriteMasks: masks(asset.effect, sprites), audioFiles,
        channels: asset.kind === 'sound' ? 'audio' : 'both',
      });
    },
  };
}

export async function preparePackExport(pack, selection, settings, resources, options = {}) {
  const { width = 360, height = 200, fps = 30, wavFormat = 'pcm16', stems = false, incremental = false, texture, bakeCamera = false,
    textureFormat = 'png', textureQuality = .85, outputDir, provenance, includeSources = false, readSourceMedia } = options;
  if (!['png', 'webp'].includes(textureFormat) || !Number.isFinite(textureQuality) || textureQuality < 0 || textureQuality > 1)
    throw new RangeError('Use PNG or WebP with a texture quality from 0 to 1.');
  const name = pack.name + (selection.type === 'bundle' ? '--pack' : '--' + selection.name);
  const metrics = options.measure ? { drawCalls: 0, maxFrameMs: 0, estimatedBytes: 0, maxVoices: 0 } : undefined;
  const measureFrame = metrics && ((milliseconds) => {
    metrics.drawCalls++;
    metrics.maxFrameMs = Math.max(metrics.maxFrameMs, milliseconds);
  });
  const { scene } = settings;
  const skin = selection.type === 'skin' ? pack.skins.get(selection.name) : undefined;
  if (selection.type === 'skin' && !skin) throw new RangeError('Unknown UI skin: ' + selection.name);
  const skins = skin ? [skin] : selection.type === 'bundle' ? [...(pack.skins?.values() ?? [])] : [];
  const selected = skin && skinResources(skin);
  const material = selection.type === 'material' ? pack.materials.get(selection.name) : undefined;
  if (selection.type === 'material' && !material) throw new RangeError('Unknown material: ' + selection.name);
  const materials = material ? [material] : selection.type === 'bundle' ? [...(pack.materials?.values() ?? [])] : [];
  const tileset = selection.type === 'tileset' ? pack.tilesets.get(selection.name) : undefined;
  if (selection.type === 'tileset' && !tileset) throw new RangeError('Unknown tileset: ' + selection.name);
  const tilesets = tileset ? [tileset] : selection.type === 'bundle' ? [...pack.tilesets.values()] : [];
  const environment = selection.type === 'environment' ? pack.environments.get(selection.name) : undefined;
  if (selection.type === 'environment' && !environment) throw new RangeError('Unknown environment: ' + selection.name);
  const environments = environment ? [environment] : selection.type === 'bundle' ? [...pack.environments.values()] : [];
  const environmentScope = environment && environmentResources(environment);
  const gameKit = selection.type === 'gamekit' ? pack.gameKits.get(selection.name) : undefined;
  if (selection.type === 'gamekit' && !gameKit) throw new RangeError('Unknown game kit: ' + selection.name);
  const gameKits = gameKit ? [gameKit] : selection.type === 'bundle' ? [...pack.gameKits.values()] : [];
  const items = catalogItems(pack);
  const sequenceItem = selection.type === 'sequence' ? items.find(({ name, type }) => name === selection.name && type === 'sequence') : undefined;
  if (selection.type === 'sequence' && !sequenceItem) throw new RangeError('Unknown sequence: ' + selection.name);
  const group = selection.type === 'asset' ? [pack.assets.get(selection.name)] : selection.type === 'atlas' ? []
    : selected ? [...selected.images, ...selected.timed].map((name) => pack.assets.get(name))
      : material ? [...materialResources(material)].map((name) => pack.assets.get(name))
        : tileset ? [...tileResources(tileset).images].map((name) => pack.assets.get(name))
          : environmentScope ? [...environmentScope.static, ...environmentScope.timed].map((name) => pack.assets.get(name))
            : gameKit ? [...kitResources(gameKit)].map((name) => pack.assets.get(name))
              : sequenceItem ? sequenceItem.refs.map((name) => pack.assets.get(name)) : [...pack.assets.values()];
  if (group.some((asset) => !asset)) throw new RangeError('Unknown asset: ' + selection.name);
  const timed = group.filter(({ effect }) => effect?.timeline);
  const staticAssets = selection.type === 'sequence' ? [] : group.filter(({ image }) => image);
  const atlases = selection.type === 'atlas' ? [pack.atlases.get(selection.name)] : selection.type === 'bundle' ? [...pack.atlases.values()] : [];
  if (atlases.some((atlas) => !atlas)) throw new RangeError('Unknown sprite atlas: ' + selection.name);
  if (!timed.length && !staticAssets.length && !atlases.length && !tilesets.length && !environments.length && !gameKits.length)
    throw new RangeError('Choose an exportable pack asset.');
  const images = packBrowserImages(pack, { ...settings, texture }, await loadPackImages(pack));
  const imageFiles = new Map();
  const staticFiles = [];
  const staticInventory = [];
  const descriptors = {};
  for (const asset of staticAssets) {
    const image = images.image(asset.name);
    if (metrics) metrics.estimatedBytes = Math.max(metrics.estimatedBytes, image.pixels.byteLength);
    const prefix = selection.type === 'bundle' ? 'images/' : '';
    const file = asset.name + '.png';
    const descriptor = prefix + asset.name + '.image.json';
    const png = prefix + file;
    imageFiles.set(asset.name, png);
    const files = [png, descriptor];
    const profile = pack.assetMetadata.get(asset.name) ?? {};
    const metadata = { ...image.metadata, file, pixelsPerUnit: profile.pixelsPerUnit, filter: profile.filter, compression: profile.compression };
    if (textureFormat === 'webp') {
      const compact = await new Promise((resolve) => image.canvas.toBlob(resolve, 'image/webp', textureQuality));
      if (compact?.type !== 'image/webp') throw new Error('The renderer could not encode WebP.');
      const alternative = asset.name + '.webp';
      metadata.alternatives = { webp: alternative };
      files.push(prefix + alternative);
      staticFiles.push({ name: prefix + alternative, bytes: new Uint8Array(await compact.arrayBuffer()) });
    }
    for (const [role, pixels] of Object.entries(image.auxiliary)) {
      const relative = asset.name + '/' + role + '.png';
      (metadata.auxiliary ??= {})[role] = relative;
      files.push(prefix + relative);
      staticFiles.push({ name: prefix + relative, bytes: await rgbaPNG(metadata.width, metadata.height, pixels) });
    }
    if (metadata.animation) {
      const { fps, durationMs } = metadata.animation;
      const { width, height } = metadata;
      const layout = layoutFrames({ name: asset.name, width, height, fps, duration: durationMs / 1000, mode: 'atlas', texture: true, padding: 1 });
      layout.playback = 'loop';
      const folder = prefix + asset.name + '/';
      const entries = await effectFiles(layout, (canvas, time) => {
        const context = canvas.getContext('2d');
        context.clearRect(0, 0, width, height);
        context.drawImage(images.image(asset.name, time * 1000).canvas, 0, 0);
      }, { channels: 'visual', measureFrame });
      for (const entry of entries) {
        const name = folder + entry.name;
        files.push(name);
        staticFiles.push({ ...entry, name });
      }
      metadata.animation = { ...metadata.animation, frames: asset.name + '/' + asset.name + '.frames.json' };
    }
    staticFiles.push({ name: png, bytes: await image.bytes() },
      { name: descriptor, bytes: encoder.encode(JSON.stringify(metadata, null, 2)) });
    staticInventory.push({ type: 'asset', name: asset.name, files });
    descriptors[asset.name] = { ...metadata, file: png, descriptor,
      ...(metadata.alternatives && { alternatives: { webp: prefix + metadata.alternatives.webp } }) };
  }
  for (const spec of atlases) {
    const atlas = await buildSpriteAtlas(spec, images);
    const prefix = selection.type === 'atlas' ? '' : 'atlases/' + spec.name + '/';
    const entries = (await spriteAtlasFiles(atlas)).map((file) => ({ ...file, name: prefix + file.name }));
    staticFiles.push(...entries);
    staticInventory.push({ type: 'atlas', name: spec.name, files: entries.map(({ name }) => name) });
  }
  const uiFiles = {};
  for (const skin of skins) {
    const resources = skinResources(skin);
    const images = [...resources.images].map((name) => ({ name, ...descriptors[name] }));
    const motionOrSound = (name, extension) => name ? (selection.type === 'bundle' ? `assets/${name}/` : '') + name + extension : undefined;
    const widgets = [];
    const files = [];
    for (const widget of Object.values(skin.widgets)) {
      const masks = [];
      if (widget.kind === 'gauge') {
        const { width, height } = descriptors[widget.fill];
        for (const step of widget.steps) {
          const file = `ui/${skin.name}-${widget.name}-${step}.png`;
          masks.push({ value: step, file });
          files.push(file);
          staticFiles.push({ name: file, bytes: await rgbaPNG(width, height, progressMask(width, height, widget.shape, step, widget.thickness)) });
        }
      }
      widgets.push({ ...widget, ...(masks.length && { masks }), ...(widget.motion && { animationFile: motionOrSound(widget.motion, '.frames.json') }),
        ...(widget.sound && { audioFile: motionOrSound(widget.sound, '.wav') }) });
    }
    const file = `${skin.name}.ui.json`;
    uiFiles[skin.name] = file;
    staticFiles.push({ name: file, bytes: encoder.encode(JSON.stringify({ version: 1, kind: 'gspec-ui', name: skin.name, images, widgets }, null, 2)) });
    staticInventory.push({ type: 'skin', name: skin.name, files: [file, ...files] });
  }
  const materialFiles = {};
  for (const item of materials) {
    const { materialTimeMs = 0, materialDissolve = item.dissolve, materialBackground = Boolean(item.backdrop) } = settings;
    if (!Number.isFinite(materialTimeMs) || materialTimeMs < 0 || materialTimeMs > 120000 || !Number.isFinite(materialDissolve) || materialDissolve < 0 || materialDissolve > 100)
      throw new RangeError('Material bake needs a time from 0 to 120000ms and a dissolve from 0 to 100.');
    const picture = paintSpriteMaterial(item, images.raster, { time: materialTimeMs, dissolve: materialDissolve, background: materialBackground });
    const baked = item.name + '.material.png', file = item.name + '.material.json';
    const fallback = materialBackground && item.refraction && item.backdrop ? item.name + '.fallback.png' : baked;
    const textures = materialImageSlots.flatMap((slot) => {
      const ref = item[slot] && descriptors[item[slot]];
      return ref ? [{ slot, file: ref.file, descriptor: ref.descriptor }] : [];
    });
    if (fallback !== baked) {
      const transparent = paintSpriteMaterial(item, images.raster, { time: materialTimeMs, dissolve: materialDissolve, background: false });
      staticFiles.push({ name: fallback, bytes: await rgbaPNG(transparent.width, transparent.height, transparent.pixels) });
    }
    const data = { version: 1, kind: 'gspec-sprite-material', ...item, textures, support: materialSupport(item),
      bake: { file: baked, fallback, blend: 'normal', timeMs: materialTimeMs, dissolve: materialDissolve, background: materialBackground } };
    staticFiles.push({ name: baked, bytes: await rgbaPNG(picture.width, picture.height, picture.pixels) },
      { name: file, bytes: encoder.encode(JSON.stringify(data, null, 2)) });
    staticInventory.push({ type: 'material', name: item.name, files: [file, baked, ...(fallback !== baked ? [fallback] : [])] });
    materialFiles[item.name] = file;
  }
  const tilesetFiles = {};
  for (const tileset of tilesets) {
    const layouts = settings.terrainLayouts && Object.hasOwn(settings.terrainLayouts, tileset.name) ? settings.terrainLayouts[tileset.name] : tileset.layouts;
    const spec = { ...tileset, layouts };
    const { width, height, pixels, metadata } = terrainAtlas(spec, (name, png) => png ? images.png(name) : images.raster(name));
    const file = spec.name + '.tileset.json';
    staticFiles.push({ name: metadata.image, bytes: await rgbaPNG(width, height, pixels) },
      { name: file, bytes: encoder.encode(JSON.stringify(metadata, null, 2)) });
    staticInventory.push({ type: 'tileset', name: spec.name, files: [file, metadata.image] });
    tilesetFiles[spec.name] = file;
  }
  const environmentIndex = {};
  for (const item of environments) {
    const values = !settings.environmentTarget || settings.environmentTarget === item.name ? settings : {};
    const { name, files } = await environmentFiles(item, images, values, imageFiles,
      (assetName) => selection.type === 'bundle' ? 'assets/' + assetName + '/' : '');
    staticFiles.push(...files);
    staticInventory.push({ type: 'environment', name: item.name, files: files.map(({ name }) => name) });
    environmentIndex[item.name] = name;
  }
  const gameKitIndex = {};
  for (const item of gameKits) {
    const { name, files } = exportGameKit(item, images, pack.assets, settings, imageFiles,
      (assetName) => selection.type === 'bundle' ? 'assets/' + assetName + '/' : '');
    staticFiles.push(...files);
    staticInventory.push({ type: 'gamekit', name: item.name, files: files.map(({ name }) => name) });
    gameKitIndex[item.name] = name;
  }
  resources = { ...resources, images, sprites: images.sprites(packMedia(timed).sprites, resources.sprites) };
  const media = await mediaIndex(timed, resources, (asset) => pack.name === 'genre_field_guide'
    ? genreFixture(pack.name, asset.name, resolvePackAsset(pack, asset.name, settings).inputs, settings) ?? scene : scene, imageFiles);
  const scopedNames = new Set([selection.name, ...group.map(({ name }) => name)]);
  const declare = (name) => {
    const item = items.find((entry) => entry.name === name);
    for (const reference of item?.refs ?? []) {
      if (scopedNames.has(reference)) continue;
      scopedNames.add(reference);
      declare(reference);
    }
  };
  for (const asset of scopedNames) declare(asset);
  const usedInputs = (inputs) => Object.fromEntries(Object.entries(inputs ?? {}).filter(([name]) =>
    selection.type === 'bundle' || pack.inputs[name]?.type !== 'palette' || scopedNames.has(name)));
  const payloads = new Map(timed.map((asset) => [asset.name, media.payload(asset)]));
  const scope = selection.type !== 'bundle'
    ? { ...pack, inputs: usedInputs(pack.inputs), assets: new Map(group.map((asset) => [asset.name, asset])),
      sequences: new Map(sequenceItem ? [[sequenceItem.name, pack.sequences.get(sequenceItem.name)]] : []),
      pools: new Map(sequenceItem ? [...pack.pools].filter(([name]) =>
        pack.sequences.get(sequenceItem.name).plays.some(({ pool }) => pool === name)) : []),
      assetMetadata: new Map([...pack.assetMetadata].filter(([name]) => scopedNames.has(name))),
      presets: new Map([...pack.presets].map(([name, preset]) => [name, { ...preset, inputs: usedInputs(preset.inputs),
        overrides: new Map([...preset.overrides].filter(([assetName]) => scopedNames.has(assetName))) }])) } : pack;
  const manifest = { ...serializeRuntimePack(scope, ({ name }) => {
    const payload = payloads.get(name);
    return { ...payload, inputs: usedInputs(payload.inputs) };
  }), ...(staticAssets.length && { images: descriptors }),
    ...(skins.length && { skins: uiFiles }), ...(materials.length && { materials: materialFiles }),
    ...(tilesets.length && { tilesets: tilesetFiles }), ...(environments.length && { environments: environmentIndex }),
    ...(gameKits.length && { gameKits: gameKitIndex }) };
  const traceFiles = await buildGuide(provenance, includeSources, readSourceMedia);
  const fingerprint = incremental || texture !== undefined ? await buildFingerprint({ manifest, selection, settings, width, height, fps, wavFormat, stems, texture, bakeCamera,
    overrides: { width: options.width, height: options.height, fps: options.fps, stems: options.stems, bakeCamera: options.bakeCamera },
    profile: provenance?.profile, source: provenance?.source, renderer: options.renderer, applicationVersion: options.applicationVersion },
  [...media.files, ...staticFiles, ...(includeSources ? traceFiles : [])]) : undefined;
  const filename = outputNameInFolder(name + (fingerprint ? '--' + fingerprint.slice(0, 20) : '') + '.zip', outputDir, pack.name);
  async function render() {
    const files = [...media.files, ...staticFiles];
    const inventory = [...staticInventory];
    const layer = document.createElement('canvas');
    const selections = selection.type === 'bundle' ? [
      ...timed.map(({ name }) => ({ type: 'asset', name })),
      ...[...pack.sequences.keys()].map((name) => ({ type: 'sequence', name })),
    ] : ['skin', 'environment', 'gamekit'].includes(selection.type) ? timed.map(({ name }) => ({ type: 'asset', name }))
      : staticAssets.length || atlases.length || tilesets.length ? [] : [selection];
    for (const item of selections) {
      const preview = buildPackPreview(pack, item, settings, { ...resources, scene, preparePayload: ({ name }) => payloads.get(name) });
      const asset = item.type === 'asset' ? pack.assets.get(item.name) : undefined;
      const profile = pack.assetMetadata.get(item.name);
      const dimensions = preview.sequence?.world || scene;
      const camera = options.bakeCamera ?? profile?.bakeCamera ?? bakeCamera;
      const channels = asset?.kind === 'sound' ? 'audio' : 'both';
      const clip = motionExport(preview.plan);
      const layout = layoutFrames({
        name: item.name, width: options.width ?? profile?.width ?? width, height: options.height ?? profile?.height ?? height,
        fps: options.fps ?? profile?.fps ?? fps, duration: preview.duration / 1000, mode: 'atlas',
        frameTimesMs: clip.frameTimesMs,
        padding: 2, pivot: { x: Math.round((dimensions?.origin?.x ?? 180) / (dimensions?.width ?? 360) * (options.width ?? profile?.width ?? width)),
          y: Math.round((dimensions?.origin?.y ?? 122) / (dimensions?.height ?? 200) * (options.height ?? profile?.height ?? height)) },
      });
      if (clip.motionClip) Object.assign(layout, { motionClip: clip.motionClip, loop: clip.loop });
      layout.markers = preview.markers.map((marker) => marker.step ? { ...marker, name: marker.step + '.' + marker.name } : marker);
      const plans = preview.plan ? [preview.plan] : preview.sequence.instances.map(({ plan }) => plan);
      layout.director = directorExport(plans, camera);
      const mix = preview.mix(rate, { includeStems: options.stems ?? profile?.stems ?? stems });
      if (metrics) metrics.maxVoices = Math.max(metrics.maxVoices, mix.voices ?? 0);
      const wav = mix.left.length ? encodeWav(mix.left, rate, mix.right, wavFormat) : undefined;
      if (!wav && channels === 'audio') throw new RangeError('No active sound layers in ' + item.name + '.');
      if (wav && channels !== 'audio') layout.audio = item.name + '.wav';
      const tracks = [...(mix.stems ?? [])].map(([key, track]) => ({
        name: 'audio/stems/' + key + '.wav', bytes: new Uint8Array(encodeWav(track.left, rate, track.right, wavFormat)),
      }));
      if (preview.plan?.actor) {
        layout.actor = item.name + '.actor.json';
        tracks.push({ name: layout.actor, bytes: encoder.encode(JSON.stringify({ version: 1, ...preview.plan.actor }, null, 2)) });
      }
      const entries = await effectFiles(layout, (canvas, time) => paintPackPreview(canvas, preview, time * 1000, resources.sprites, layer, { camera }),
        { channels, audio: wav, timeline: preview.plan, files: tracks, measureFrame });
      if (metrics) metrics.estimatedBytes = Math.max(metrics.estimatedBytes,
        renderBufferBytes(layout, channels) + mix.left.byteLength + (mix.right?.byteLength ?? 0));
      const prefix = selection.type === 'bundle' ? (item.type === 'asset' ? 'assets/' : 'sequences/') + item.name + '/' : '';
      const names = entries.map(({ name }) => prefix + name);
      files.push(...entries.map((entry) => ({ ...entry, name: prefix + entry.name })));
      inventory.push({ type: item.type, name: item.name, files: names });
    }
    files.push({ name: name + '.pack.json', bytes: encoder.encode(JSON.stringify({ ...manifest, selection, inventory }, null, 2)) });
    files.push(...traceFiles);
    if (fingerprint) files.push({ name: 'gspec-build.json', bytes: encoder.encode(JSON.stringify({ version: 1, fingerprint })) });
    const size = files.reduce((sum, file) => sum + file.bytes.length + file.name.length * 2 + 76, 22);
    if (size > 128 * 1024 * 1024) throw new RangeError('Pack output is over 128 MiB. Export a smaller selection.');
    const archive = await zipBuildFiles(files, { renderer: options.renderer, applicationVersion: options.applicationVersion });
    if (metrics) metrics.outputBytes = archive.size;
    return archive;
  }
  return { filename, fingerprint, render, metrics };
}
