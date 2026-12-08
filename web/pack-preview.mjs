import { mixTimelineChannels } from '../runtime/audio.mjs';
import { mixPackSequence } from '../runtime/pack-audio.mjs';
import { planPackSequence, sequenceVisibility } from '../runtime/pack-runtime.mjs';
import { resolvePackAsset } from '../runtime/pack.mjs';
import { planRuntime, runtimeMarkers, serializeRuntime } from '../runtime/runtime.mjs';
import { drawCueEffects } from '../runtime/visuals.mjs';
import { motionSpriteDefinitions } from '../runtime/actor-rig.mjs';
import { paintUISkin } from './ui-skin-preview.mjs';
import { materialSupport, paintSpriteMaterial } from '../runtime/sprite-material.mjs';
import { paintTerrainPreview, prepareTerrainPreview } from './tileset-preview.mjs';
import { environmentPreview, paintEnvironment } from './environment-preview.mjs';
import { paintGameKit, prepareGameKitPreview } from './game-kit-preview.mjs';
import { kitAudioWindows } from '../runtime/game-kit.mjs';
import { genreFixture } from './genre-scenes.mjs';
import { drawSampleScene } from './samples.mjs';

export function buildPackPreview(pack, selection, settings, { scene, sprites, audio, masks, preparePayload, images }) {
  if (selection.type === 'gamekit') {
    const kit = pack.gameKits.get(selection.name);
    if (!kit) throw new RangeError('Unknown game kit.');
    const cache = new Map();
    const timed = (name, at, material, occlusion) => {
      const key = [name, ...at, material, occlusion].join('/');
      if (!cache.has(key)) {
        const origin = { x: at[0], y: at[1] };
        const unobstructed = occlusion === 'ignore' ? { occluders: [] } : {};
        const context = { ...settings, scene: { ...scene, origin, impact: origin, width: kit.width, height: kit.height,
          ...(material && { material }), ...unobstructed }, ...(settings.event && { event: { ...settings.event, origin,
          impact: origin, ...(material && { material }), ...unobstructed } }) };
        cache.set(key, buildPackPreview(pack, { type: 'asset', name }, context, { scene: context.scene, sprites, audio, masks, images }));
      }
      return cache.get(key);
    };
    return { ...prepareGameKitPreview(kit, images, timed, pack.assets),
      mix(rate) {
        const instances = kitAudioWindows(kit, pack.assets).map((item) => ({ ...item,
          plan: timed(item.asset, item.position, item.material, item.occlusion).plan, gain: 100, tune: 0 }));
        return mixPackSequence({ instances, duration: kit.duration, buses: pack.buses }, rate, audio);
      } };
  }
  if (selection.type === 'environment') {
    const environment = pack.environments.get(selection.name);
    if (!environment) throw new RangeError('Unknown environment.');
    return environmentPreview(environment, images);
  }
  if (selection.type === 'tileset') {
    const tileset = pack.tilesets.get(selection.name);
    if (!tileset) throw new RangeError('Unknown terrain tileset.');
    return prepareTerrainPreview(tileset, images);
  }
  if (selection.type === 'material') {
    const material = pack.materials.get(selection.name);
    if (!material) throw new RangeError('Unknown sprite material.');
    return { material, support: materialSupport(material), images, duration: 1800, markers: [] };
  }
  if (selection.type === 'skin') {
    const skin = pack.skins.get(selection.name);
    if (!skin) throw new RangeError('Unknown UI skin.');
    const resources = { scene, sprites, audio, masks, preparePayload, images };
    return { skin, images, markers: [], duration: 0, widgetAsset(name) {
      return name ? buildPackPreview(pack, { type: 'asset', name }, settings, resources) : undefined;
    } };
  }
  const makePayload = preparePayload ?? (({ effect, kind }) => {
    return serializeRuntime(effect, { scene, spriteClips: Object.fromEntries([...sprites].map(([name, item]) => [name, item.clip])),
      spriteMasks: masks(effect, sprites), channels: kind === 'sound' ? 'audio' : 'both' });
  });
  if (selection.type === 'sequence') {
    const sequence = planPackSequence(pack, selection.name, { scene, ...settings, makePayload });
    const room = sequence.room;
    return { sequence, duration: sequence.duration, markers: sequence.markers,
      ...(room && { room: prepareTerrainPreview(pack.tilesets.get(room.tileset), images, room.ramp) }),
      mix: (rate, options) => mixPackSequence(sequence, rate, audio, options) };
  }
  const { asset, inputs, variant, overridesApplied } = resolvePackAsset(pack, selection.name, settings);
  if (asset.image) {
    const image = images.image(asset.name);
    const animation = image.metadata.animation;
    return { image, markers: [], duration: animation?.durationMs ?? 0, overridesApplied,
      ...(animation && { frame(time) {
        const frame = Math.floor((time % animation.durationMs) * animation.fps / 1000);
        return images.image(asset.name, frame * 1000 / animation.fps);
      } }) };
  }
  if (!asset.effect.timeline) throw new RangeError('Open this legacy effect in the standalone preview.');
  const payload = makePayload(asset);
  const guide = genreFixture(pack.name, asset.name, inputs, settings);
  const plan = planRuntime(payload, { scene: guide ?? scene, inputs, variant, event: guide ? undefined : settings.event });
  return { plan, payload, duration: plan.duration, markers: runtimeMarkers(plan, payload.spriteClips), overridesApplied,
    ...(guide && { guide, guideName: asset.name }),
    mix: (rate, options) => mixTimelineChannels(plan, rate, audio, options) };
}

export function paintPackPreview(canvas, preview, time, sprites, layer, view = {}) {
  if (preview.kit) {
    paintGameKit(canvas, preview, time, sprites, view.kit);
    return;
  }
  if (preview.environment) {
    const ratio = view.environment?.ratio;
    if (ratio) {
      const width = Math.min(canvas.width, Math.round(canvas.height * ratio));
      const height = Math.min(canvas.height, Math.round(canvas.width / ratio));
      layer.width = width;
      layer.height = height;
      paintEnvironment(layer, preview, time, view.environment);
      const context = canvas.getContext('2d');
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(layer, Math.round((canvas.width - width) / 2), Math.round((canvas.height - height) / 2));
    } else paintEnvironment(canvas, preview, time, view.environment);
    return;
  }
  if (preview.tileset) {
    paintTerrainPreview(canvas, preview, time, view);
    return;
  }
  if (preview.material) {
    const product = paintSpriteMaterial(preview.material, preview.images.raster, { time, dissolve: view.dissolve, background: view.background });
    layer.width = product.width;
    layer.height = product.height;
    layer.getContext('2d').putImageData(new ImageData(product.pixels, product.width, product.height), 0, 0);
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    const scale = Math.min(canvas.width / product.width, canvas.height / product.height) * 0.83;
    const width = Math.round(scale * product.width), height = Math.round(scale * product.height);
    context.drawImage(layer, Math.round((canvas.width - width) / 2), Math.round((canvas.height - height) / 2), width, height);
    return;
  }
  if (preview.skin) {
    const widget = preview.skin.widgets[view.uiWidget] ?? Object.values(preview.skin.widgets)[0];
    paintUISkin(canvas, widget, preview.images, layer, view);
    if (preview.uiMotion?.plan && time > 0 && time < preview.uiMotion.duration) {
      layer.width = canvas.width;
      layer.height = canvas.height;
      drawCueEffects(layer, preview.uiMotion.plan, time, { transparent: true, sprites });
      const size = Math.min(canvas.height, canvas.width) * 0.60;
      canvas.getContext('2d').drawImage(layer, (canvas.width - size) / 2, (canvas.height - size) / 2, size, size);
    }
    return;
  }
  if (preview.image) {
    const context = canvas.getContext('2d');
    const { canvas: imageCanvas, pixels, metadata } = preview.frame?.(time) ?? preview.image;
    let source = imageCanvas;
    if (view.channel != null && view.channel !== '') {
      source = layer;
      source.width = imageCanvas.width;
      source.height = imageCanvas.height;
      const isolated = new ImageData(source.width, source.height);
      for (let i = 0; i < pixels.length; i += 4) {
        const value = pixels[i + Number(view.channel)];
        isolated.data.set([value, value, value, 255], i);
      }
      source.getContext('2d').putImageData(isolated, 0, 0);
    }
    const columns = view.tile && metadata.repeatX ? 2 : 1;
    const rows = view.tile && metadata.repeatY ? 2 : 1;
    const compare = view.matte === 'compare';
    const panelWidth = compare ? Math.floor(canvas.width / 2) : canvas.width;
    const scale = Math.min(panelWidth / (source.width * columns), canvas.height / (source.height * rows));
    const width = Math.max(1, Math.floor(source.width * scale)), height = Math.max(1, Math.floor(source.height * scale));
    const left = Math.floor((panelWidth - width * columns) / 2), top = Math.floor((canvas.height - height * rows) / 2);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    const backgrounds = compare ? ['#F4F5F8', '#101724'] : [view.matte];
    for (const [panel, background] of backgrounds.entries()) {
      const offset = panel * panelWidth;
      if (background) {
        context.fillStyle = background;
        context.fillRect(offset, 0, panelWidth + (panel ? canvas.width % 2 : 0), canvas.height);
      }
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        context.drawImage(source, offset + left + column * width, top + row * height, width, height);
      }
    }
    return;
  }
  if (preview.plan) {
    const camera = view.camera ?? Boolean(preview.plan.cameraTrack);
    const guide = view.guide && preview.guide;
    if (guide) drawSampleScene(canvas, guide, Math.floor(guide.origin.x / 12), time / 1000);
    return drawCueEffects(canvas, preview.plan, time, { transparent: !guide, sprites, shake: camera, bakeCamera: camera,
      countParticles: view.measure, showZones: Boolean(guide && preview.guideName === 'fighter') });
  }
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  const sequence = preview.sequence;
  if (preview.room) {
    paintTerrainPreview(canvas, preview.room, time, { terrainView: sequence.room.layout, terrainCollision: view.roomCollision, room: true });
    if (sequence.room.ambient < 1) {
      context.fillStyle = 'rgba(9, 12, 22, ' + (1 - sequence.room.ambient) + ')';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  if (layer.width !== canvas.width) layer.width = canvas.width;
  if (layer.height !== canvas.height) layer.height = canvas.height;
  const budget = view.measure || sequence.particleLimit || sequence.visualLimit ? sequenceVisibility(sequence, time) : undefined;
  const groups = budget?.groups ?? sequence.instances.map((instance) => ({ instance }));
  for (const { instance: { plan, at, end }, visibility } of groups) {
    if (time < at || time >= end) continue;
    const camera = view.camera ?? Boolean(plan.cameraTrack);
    drawCueEffects(layer, plan, time - at, { transparent: true, sprites, shake: camera, bakeCamera: camera, visibility });
    context.drawImage(layer, 0, 0);
  }
  if (budget) return { active: budget.active, total: budget.total, particles: budget.particles, omittedParticles: budget.omittedParticles };
}

export function packMedia(assets) {
  const sprites = new Set();
  const audio = new Set();
  for (const { effect } of assets) {
    if (!effect) continue;
    const fields = [...(effect.cues ?? []), ...motionSpriteDefinitions(effect), ...(effect.variants ?? []).map(({ overrides }) => overrides)];
    for (const { sprite, maskWith, areaStencil, sample, sampleSet, farSample, textureSample } of fields) {
      for (const path of [sprite, maskWith, areaStencil].filter(Boolean)) sprites.add(path);
      for (const path of [sample, ...sampleSet ?? [], farSample, textureSample].filter(Boolean)) audio.add(path);
    }
  }
  return { sprites, audio };
}
