export function sampleMask(mask, count, center, width, height, facing, random) {
  if (!mask || !Number.isInteger(mask.width) || !Number.isInteger(mask.height) || mask.width < 1 || mask.height < 1 ||
      mask.width * mask.height > 4096 || mask.alpha?.length !== mask.width * mask.height) return [];
  const weights = [];
  let total = 0;
  for (const value of mask.alpha) {
    total += Number.isFinite(value) ? Math.max(0, Math.min(255, value)) : 0;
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
    const x = ((lo % mask.width + random()) / mask.width - 0.5) * width;
    const y = ((Math.floor(lo / mask.width) + random()) / mask.height - 0.5) * height;
    return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos };
  });
}
