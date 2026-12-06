import { contourCollider, kitScenario, motionCelStart } from '../runtime/game-kit.mjs';
import { buildGameMesh } from '../runtime/game-mesh.mjs';
import { drawCueEffects } from '../runtime/visuals.mjs';

export function prepareGameKitPreview(kit, images, timedPreview, assets) {
  const contours = Object.fromEntries(kit.colliders.map(({ name, points, sprite, alpha, limit }) =>
    [name, points ?? contourCollider(images.raster(sprite), alpha, limit)]));
  const boxes = Object.fromEntries(kit.hitboxes.map(({ name, box }) => [name, { ...box }]));
  const models = new Map(kit.meshes.map((spec) => [spec.name, buildGameMesh(spec)]));
  return { kit, images, assets, contours, boxes, models, timedPreview, duration: kit.duration,
    markers: kit.scenario.map(({ name, at }) => ({ name, timeMs: at })) };
}

export function colliderView(preview, collider) {
  const { width, height } = preview.images.image(collider.sprite).metadata;
  const scale = Math.min((preview.kit.width - 24) / width, (preview.kit.height - 24) / height);
  return { x: (preview.kit.width - width * scale) / 2, y: (preview.kit.height - height * scale) / 2, scale, width, height };
}

function rect(context, box, color) {
  context.fillStyle = color + '28';
  context.strokeStyle = color;
  context.fillRect(box.x, box.y, box.width, box.height);
  context.strokeRect(box.x, box.y, box.width, box.height);
}

function guide(context, points, color) {
  if (points.length < 3) return;
  context.lineWidth = .8;
  context.fillStyle = color + '33';
  context.strokeStyle = color;
  context.beginPath();
  for (const [x, y] of points) context.lineTo(x, y);
  context.closePath();
  context.fill();
  context.stroke();
  for (const [x, y] of points) {
    context.beginPath();
    context.arc(x, y, 2.25, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
  }
}

function meshView(context, preview, name, time) {
  const model = preview.models.get(name);
  if (!model) return;
  const rotation = time / 1400 + .48, scaleY = .32;
  const projected = model.vertices.map(([x, y, z]) => [
    x * Math.cos(rotation) + z * Math.sin(rotation), y + (x * Math.sin(rotation) - z * Math.cos(rotation)) * scaleY,
  ]);
  const max = Math.max(...projected.flatMap((point) => point.map(Math.abs)), .001);
  const { width, height } = preview.kit;
  const scale = Math.min(width, height) * .39 / max;
  context.lineWidth = .7;
  context.strokeStyle = '#6CE5B9';
  context.fillStyle = '#5CD4AD20';
  for (const face of model.faces) {
    context.beginPath();
    for (const index of face) {
      const [x, y] = projected[index];
      context.lineTo(width * .5 + x * scale, height * .5 - y * scale);
    }
    context.closePath();
    context.fill();
    context.stroke();
  }
}

export function paintGameKit(canvas, preview, time, sprites, { section = 'scenario', name, zones = true } = {}) {
  const { kit, images, contours, boxes } = preview;
  const context = canvas.getContext('2d');
  context.save();
  context.setTransform(canvas.width / kit.width, 0, 0, canvas.height / kit.height, 0, 0);
  context.fillStyle = '#162332';
  context.fillRect(0, 0, kit.width, kit.height);
  context.imageSmoothingEnabled = false;
  if (section === 'scenario') {
    if (zones) for (const zone of kit.zones) {
      rect(context, zone.display, '#617ED2');
      rect(context, zone.trigger, '#7BDBA4');
    }
    for (const part of kitScenario(kit, time).parts) {
      const asset = preview.assets.get(part.name);
      if (part.occlusion === 'hidden' || asset.kind === 'sound') continue;
      if (asset.image) {
        const image = images.image(asset.name, part.age);
        const pivot = image.metadata.pivot ?? { x: image.canvas.width / 2, y: image.canvas.height / 2 };
        context.drawImage(image.canvas, part.at[0] - pivot.x, part.at[1] - pivot.y);
      } else {
        const { plan } = preview.timedPreview(asset.name, part.at, part.material, part.occlusion);
        if (part.age < plan.duration) drawCueEffects(canvas, plan, part.age, { sprites, shake: false });
      }
    }
  }
  if (section === 'collider') {
    const collider = kit.colliders.find((item) => item.name === name);
    if (collider) {
      const { x, y, scale, width, height } = colliderView(preview, collider);
      context.drawImage(images.image(collider.sprite).canvas, x, y, width * scale, height * scale);
      guide(context, contours[name].map(([px, py]) => [x + px * scale, y + py * scale]), '#5CE4AE');
    }
  }
  if (section === 'hitbox') {
    const hitbox = kit.hitboxes.find((item) => item.name === name);
    if (hitbox) {
      const origin = [kit.width / 2, kit.height / 2];
      const { plan } = preview.timedPreview(hitbox.motion, origin);
      const frameTime = motionCelStart(preview.assets.get(hitbox.motion).effect, hitbox.cel);
      drawCueEffects(canvas, plan, frameTime, { sprites, shake: false });
      const box = boxes[name];
      rect(context, { ...box, x: box.x + origin[0], y: box.y + origin[1] }, hitbox.kind === 'attack' ? '#FF9B91' : '#5CE4AE');
    }
  }
  if (section === 'mesh') meshView(context, preview, name, time);
  context.restore();
}
