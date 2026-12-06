import { environmentPreview, measureLayerSeams, compareLayerStorage, paintEnvironment, paintEnvironmentProp } from './environment-preview.mjs';
import { rgbaPNG } from './export-assets.mjs';

const encode = new TextEncoder();

async function png(surface) {
  return new Uint8Array(await (await surface.convertToBlob({ type: 'image/png' })).arrayBuffer());
}

export async function environmentFiles(environment, images, settings, imageFiles, assetFolder) {
  const preview = environmentPreview(environment, images);
  const prefix = environment.name + '/';
  const files = [];
  const layers = [];
  for (const { art, ...layer } of preview.layers) {
    const base = prefix + 'layers/' + layer.name;
    const full = base + '.png';
    files.push({ name: full, bytes: await png(art) });
    const seams = layer.repeat === 'tile' ? measureLayerSeams(art) : undefined;
    let compression;
    if (layer.repeat === 'tile') {
      const { webp, ...summary } = await compareLayerStorage({ art }, Math.max(environment.width * 3, layer.size * 3));
      if (webp) {
        const compact = base + '.webp';
        files.push({ name: compact, bytes: webp });
        compression = { ...summary, compact };
      }
    }
    layers.push({ ...layer, image: full, seams, compression });
  }
  const props = [];
  for (const prop of environment.props) {
    const frameSize = Math.ceil(prop.size * 1.4);
    const frames = 12, columns = 4;
    const art = new OffscreenCanvas(frameSize * columns, frameSize * Math.ceil(frames / columns));
    for (let i = 0; i < frames; i++) paintEnvironmentProp(art.getContext('2d'), prop, preview.images,
      i * prop.loop / frames, (i % columns + .5) * frameSize, (Math.floor(i / columns) + .5) * frameSize);
    const path = prefix + 'props/' + prop.name + '.png';
    files.push({ name: path, bytes: await png(art) });
    props.push({ ...prop, sheet: { image: path, frames, columns, size: frameSize, durationMs: prop.loop, pivot: [.5, .5] },
      socketWorld: [prop.at[0] + prop.socket[0], prop.at[1] + prop.socket[1]],
      ...(prop.visual && { visualFile: assetFolder(prop.visual) + prop.visual + '.frames.json' }),
      ...(prop.sound && { soundFile: assetFolder(prop.sound) + prop.sound + '.wav' }) });
  }
  const lights = [];
  for (const { maps, art, mask, ...light } of Object.values(preview.lights)) {
    const cookie = prefix + 'lights/' + light.name + '.cookie.png';
    const shadow = prefix + 'lights/' + light.name + '.shadow.png';
    files.push({ name: cookie, bytes: await rgbaPNG(maps.width, maps.height, maps.cookie) },
      { name: shadow, bytes: await rgbaPNG(maps.width, maps.height, maps.shadow) });
    lights.push({ ...light, cookie, shadow, ...(light.blocker && { blockerFile: imageFiles.get(light.blocker) }) });
  }
  const time = settings.environmentTimeMs ?? 0;
  const pan = settings.environmentPan ?? 0;
  const fixedPhase = settings.environmentPhase;
  const lighting = settings.environmentLighting ?? true;
  if (!Number.isFinite(time) || time < 0 || time > environment.duration || !Number.isFinite(pan) || Math.abs(pan) > 8192 ||
    fixedPhase !== undefined && !environment.phases.some(({ at }) => at === fixedPhase) || typeof lighting !== 'boolean') {
    throw new RangeError('Environment export needs a valid time, camera position, phase, and lighting switch.');
  }
  const picture = new OffscreenCanvas(environment.width, environment.height);
  paintEnvironment(picture, preview, time, { pan, fixedPhase, lighting });
  const baked = prefix + 'scene.png';
  files.push({ name: baked, bytes: await png(picture) });
  const name = environment.name + '.environment.json';
  files.push({ name, bytes: encode.encode(JSON.stringify({ version: 1, kind: 'gspec-environment', ...environment, layers, props, lights,
    bake: { image: baked, timeMs: time, pan, fixedPhase, lighting } }, null, 2)) });
  return { name, files };
}
