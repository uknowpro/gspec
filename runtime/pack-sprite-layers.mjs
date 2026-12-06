import { SpecError } from './spec.mjs';
import { spriteBlends } from './sprites.mjs';

function bool(fields, key, line) {
  const value = fields[key] ?? 'false';
  if (!['true', 'false'].includes(value)) throw new SpecError(line, key + ' uses true or false.');
  return value === 'true';
}

export function readAtlasOptions(fields, line, number) {
  const padding = number(fields.padding ?? '2px', 'px', 0, 16, line);
  const limit = number(fields.limit ?? '2048px', 'px', 16, 4096, line);
  const alphaThreshold = number(fields.alphaThreshold ?? '0', '', 0, 254, line);
  if (![padding, limit, alphaThreshold].every(Number.isInteger)) throw new SpecError(line, 'Use whole numbers for atlas padding, limit, and alpha threshold.');
  return { padding, limit, alphaThreshold, trim: bool(fields, 'trim', line),
    deduplicate: fields.deduplicate === undefined || bool(fields, 'deduplicate', line) };
}

export function layerTransform(fields, line, number) {
  const x = number(fields.offsetX ?? '0px', 'px', -512, 512, line);
  const y = number(fields.offsetY ?? '0px', 'px', -512, 512, line);
  const rotation = number(fields.rotate ?? '0deg', 'deg', -360, 360, line);
  const opacity = number(fields.opacity ?? '100%', '%', 0, 100, line) / 100;
  const blend = fields.blend ?? 'normal';
  const flipX = bool(fields, 'flipX', line) ? -1 : 1;
  const flipY = bool(fields, 'flipY', line) ? -1 : 1;
  const snap = bool(fields, 'snap', line);
  const alignX = fields.alignX;
  const alignY = fields.alignY;
  if (!spriteBlends.includes(blend)) throw new SpecError(line, 'Choose normal, add, screen, or multiply.');
  if (alignX && !['left', 'center', 'right'].includes(alignX)) throw new SpecError(line, 'Horizontal alignment uses left, center, or right.');
  if (alignY && !['top', 'center', 'bottom'].includes(alignY)) throw new SpecError(line, 'Vertical alignment uses top, center, or bottom.');
  return { x, y, rotation, opacity, blend, alignX, alignY, flipX, flipY, snap };
}

export function transformLayer(bounds, canvas, transform) {
  const { width, height } = bounds;
  const { x, y, rotation, flipX, flipY, alignX, alignY, snap } = transform;
  const centerX = bounds.x + width / 2, centerY = bounds.y + height / 2;
  const radians = rotation * Math.PI / 180, cosine = Math.cos(radians), sine = Math.sin(radians);
  const halfWidth = (width * Math.abs(cosine) + height * Math.abs(sine)) / 2;
  const halfHeight = (width * Math.abs(sine) + height * Math.abs(cosine)) / 2;
  const align = { left: halfWidth, center: canvas.width / 2, right: canvas.width - halfWidth };
  const vertical = { top: halfHeight, center: canvas.height / 2, bottom: canvas.height - halfHeight };
  let targetX = (align[alignX] ?? centerX) + x, targetY = (vertical[alignY] ?? centerY) + y;
  if (snap) {
    targetX = Math.round(targetX - halfWidth) + halfWidth;
    targetY = Math.round(targetY - halfHeight) + halfHeight;
  }
  return {
    x: Math.max(0, Math.floor(targetX - halfWidth)), y: Math.max(0, Math.floor(targetY - halfHeight)),
    right: Math.min(canvas.width, Math.ceil(targetX + halfWidth)), bottom: Math.min(canvas.height, Math.ceil(targetY + halfHeight)),
    read(px, py) {
      const dx = px + 0.5 - targetX, dy = py + 0.5 - targetY;
      return [centerX + (dx * cosine + dy * sine) * flipX, centerY + (dy * cosine - dx * sine) * flipY];
    },
  };
}

export function strokeGeometry(shape, points, thickness, canvas) {
  let path = points;
  if (shape === 'curve') {
    const [start, control, end] = points;
    const length = Math.hypot(control[0] - start[0], control[1] - start[1]) + Math.hypot(end[0] - control[0], end[1] - control[1]);
    const count = Math.max(2, Math.min(32, Math.ceil(Math.sqrt(length) * 1.5)));
    path = Array.from({ length: count + 1 }, (_, index) => {
      const t = index / count;
      return [0, 1].map((axis) => (1 - t) ** 2 * start[axis] + 2 * t * (1 - t) * control[axis] + t ** 2 * end[axis]);
    });
  }
  const coordinates = [path.map(([x]) => x), path.map(([, y]) => y)];
  const padding = thickness / 2;
  const [x, y] = coordinates.map((values) => Math.max(0, Math.floor(Math.min(...values) - padding)));
  const [right, bottom] = coordinates.map((values, axis) => Math.min(axis ? canvas.height : canvas.width, Math.ceil(Math.max(...values) + padding)));
  const segments = path.slice(1).map(([x, y], index) => {
    const [ax, ay] = path[index];
    const dx = x - ax, dy = y - ay;
    return { ax, ay, dx, dy, length: dx ** 2 + dy ** 2 };
  });
  return { x, y, width: right - x, height: bottom - y, segments, thickness };
}

export function containsStroke(layer, x, y) {
  return layer.segments.some(({ ax, ay, dx, dy, length }) => {
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
    return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= (layer.thickness / 2) ** 2;
  });
}

export function compositePixel(pixels, index, source, alpha, blend) {
  const destinationAlpha = pixels[index + 3] / 255;
  const remaining = destinationAlpha * (1 - alpha);
  const sum = alpha + remaining;
  if (!sum) return;
  for (let channel = 0; channel < 3; channel++) {
    const input = source(channel), old = pixels[index + channel];
    let value = input;
    if (blend === 'add') value = Math.min(255, input + old);
    else if (blend === 'screen') value = 255 - (255 - input) * (255 - old) / 255;
    else if (blend === 'multiply') value = input * old / 255;
    pixels[index + channel] = (alpha * (input * (1 - destinationAlpha) + value * destinationAlpha) + old * remaining) / sum;
  }
  pixels[index + 3] = sum * 255;
}
