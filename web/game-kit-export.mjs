import { contourCollider, convexPolygon, motionCelStart } from '../runtime/game-kit.mjs';
import { buildGameMesh, meshOBJ } from '../runtime/game-mesh.mjs';

const encode = new TextEncoder();

export function exportGameKit(kit, images, assets, settings, imageFiles, assetFolder) {
  const patch = settings.gameKitTarget === kit.name ? settings.gameKitEdits : undefined;
  const files = [];
  const colliders = kit.colliders.map(({ line, name, sprite, points, alpha, limit }) => {
    const image = images.image(sprite);
    const local = patch?.contours?.[name] ?? points ?? contourCollider(images.raster(sprite), alpha, limit);
    if (!local.length || local.length > limit || !convexPolygon(local)) {
      throw new RangeError('Collider needs a convex contour: ' + name + ' (line ' + line + ').');
    }
    return { name, sprite, image: imageFiles.get(sprite), points: local, pivot: image.metadata.pivot, alpha };
  });
  const hitboxes = kit.hitboxes.map(({ line, ...item }) => {
    const box = patch?.boxes?.[item.name] ?? item.box;
    if (!Object.values(box).every(Number.isFinite) || box.width <= 0 || box.height <= 0)
      throw new RangeError('Hitbox needs positive dimensions: ' + item.name + ' (line ' + line + ').');
    const { effect } = assets.get(item.motion);
    return { ...item, box, timeMs: motionCelStart(effect, item.cel), sourceFrame: effect.cels[item.cel - 1].frame,
      animation: assetFolder(item.motion) + item.motion + '.frames.json' };
  });
  const zones = kit.zones.map(({ line, ...item }) => item);
  const scenario = kit.scenario.map(({ line, ...item }) => item);
  const prefabs = kit.prefabs.map(({ line, ...item }) => ({
    ...item,
    parts: item.parts.map((part) => {
      if (!part.asset) return part;
      const { kind } = assets.get(part.asset);
      const file = ['sprite', 'texture'].includes(kind) ? imageFiles.get(part.asset)
        : assetFolder(part.asset) + part.asset + (kind === 'sound' ? '.wav' : '.frames.json');
      return { ...part, kind, file };
    }),
    sockets: item.sockets.map((socket) => {
      const part = item.parts.find(({ name }) => name === socket.part);
      const point = part?.at ?? [0, 0];
      const metadata = socket.anchor && images.image(part.asset).metadata;
      const anchor = metadata?.anchors?.[socket.anchor];
      return { ...socket, position: point.map((value, i) => value + socket.at[i] +
        (anchor ? anchor[i] - (i ? metadata.pivot.y : metadata.pivot.x) : 0)) };
    }),
  }));
  const meshes = kit.meshes.map(({ line, ...item }) => {
    const model = buildGameMesh(item);
    const prefix = kit.name + '/meshes/' + item.name;
    const geometry = prefix + '.obj', material = prefix + '.mtl';
    const image = imageFiles.get(item.texture);
    files.push({ name: geometry, bytes: encode.encode(meshOBJ(item, model)) },
      { name: material, bytes: encode.encode(['newmtl ' + item.name, 'Kd 1 1 1', 'd 1', 'map_Kd ../../' + image, ''].join('\n')) });
    return { ...item, geometry, material, image, vertices: model.vertices.length, triangles: model.faces.length,
      ...(item.kind === 'billboard' && { orientation: 'camera' }) };
  });
  const name = kit.name + '.gamekit.json';
  files.push({ name, bytes: encode.encode(JSON.stringify({ version: 1, kind: 'gspec-gamekit', name: kit.name, width: kit.width,
    height: kit.height, duration: kit.duration, colliders, hitboxes, zones, prefabs, scenario, meshes }, null, 2)) });
  return { name, files };
}
