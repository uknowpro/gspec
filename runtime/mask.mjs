function validMask(mask) {
  return mask && Number.isInteger(mask.width) && Number.isInteger(mask.height) && mask.width > 0 && mask.height > 0 &&
    mask.width * mask.height <= 4096 && mask.alpha?.length === mask.width * mask.height;
}

function channelAt(mask, x, y, channel) {
  if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) return 0;
  const index = y * mask.width + x;
  const alpha = mask.alpha[index];
  const value = channel === 'alpha' ? alpha : (mask[channel]?.[index] ?? 0) * alpha / 255;
  return Number.isFinite(value) ? Math.max(0, Math.min(255, value)) : 0;
}

export function maskContains(mask, point, center, width, height, facing, channel = 'alpha', threshold = 50) {
  if (!validMask(mask) || !width || !height) return false;
  const angle = facing * Math.PI / 180;
  const dx = point.x - center.x, dy = point.y - center.y;
  const x = Math.floor(((dx * Math.cos(angle) + dy * Math.sin(angle)) / width + 0.5) * mask.width);
  const y = Math.floor(((dy * Math.cos(angle) - dx * Math.sin(angle)) / height + 0.5) * mask.height);
  const value = channelAt(mask, x, y, channel);
  return value > 0 && value >= threshold * 2.55;
}

export function maskRuns(mask, channel = 'alpha', threshold = 50) {
  if (!validMask(mask)) return [];
  const rows = [];
  for (let y = 0; y < mask.height; y++) {
    let start = -1;
    for (let x = 0; x <= mask.width; x++) {
      const value = channelAt(mask, x, y, channel);
      if (value > 0 && value >= threshold * 2.55) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        rows.push({ x: start / mask.width, y: y / mask.height, width: (x - start) / mask.width, height: 1 / mask.height });
        start = -1;
      }
    }
  }
  return rows;
}

export function sampleMask(mask, count, center, width, height, facing, random,
  { channel = 'alpha', mode = 'fill', threshold = 0, other, operation = 'intersect', normals = false } = {}) {
  if (!validMask(mask)) return [];
  if (other !== undefined && !validMask(other)) return [];
  function valueAt(x, y) {
    if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) return 0;
    const a = channelAt(mask, x, y, channel);
    if (!other) return a;
    const b = channelAt(other, Math.floor((x + 0.5) * other.width / mask.width), Math.floor((y + 0.5) * other.height / mask.height), channel);
    if (operation === 'union') return Math.max(a, b);
    if (operation === 'subtract') return a * (1 - b / 255);
    return Math.min(a, b);
  }
  const weights = [];
  let total = 0;
  for (let i = 0; i < mask.alpha.length; i++) {
    const x = i % mask.width;
    const y = Math.floor(i / mask.width);
    let value = valueAt(x, y);
    if (mode === 'invert') value = 255 - value;
    if (mode === 'edge') value = Math.max(0, value - Math.min(valueAt(x - 1, y), valueAt(x + 1, y),
      valueAt(x, y - 1), valueAt(x, y + 1)));
    if (value >= threshold * 2.55) total += value;
    weights.push(total);
  }
  if (!total) return [];
  const angle = facing * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return Array.from({ length: count }, () => {
    const choice = random() * total;
    let lo = 0;
    let hi = weights.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (weights[mid] <= choice) lo = mid + 1;
      else hi = mid;
    }
    const column = lo % mask.width;
    const row = Math.floor(lo / mask.width);
    const x = ((column + random()) / mask.width - 0.5) * width;
    const y = ((row + random()) / mask.height - 0.5) * height;
    const point = { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
    if (normals && width > 0 && height > 0) {
      const sign = mode === 'invert' ? -1 : 1;
      let dx = sign * (valueAt(column - 1, row) - valueAt(column + 1, row)) * mask.width / width;
      let dy = sign * (valueAt(column, row - 1) - valueAt(column, row + 1)) * mask.height / height;
      if (!dx && !dy) {
        dx = x;
        dy = y;
      }
      const length = Math.hypot(dx, dy);
      if (length) point.normal = { x: (dx * cos - dy * sin) / length, y: (dx * sin + dy * cos) / length };
    }
    return point;
  });
}
