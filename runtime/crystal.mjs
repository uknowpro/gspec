import { seededRandom } from './random.mjs';

const radians = Math.PI / 180;

export function crystalFacets(event, progress) {
  const { seed = 0, size, thickness, crystalBranches = 0, crystalFacet = 26, crystalShine = -45 } = event;
  const random = seededRandom(seed);
  const growth = Math.max(0, Math.min(1, progress * 2.6));
  const primary = size * growth;
  const pieces = [];
  const shard = (x, y, length, width, angle) => {
    if (length < 0.01) return;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const point = (along, side) => [x + along * dx - side * dy, y + along * dy + side * dx];
    const tip = point(length, 0), foot = point(0, 0), spine = point(length * 0.64, -width * 0.10);
    const front = point(length * 0.58, -width / 2), back = point(length * 0.63, width / 2);
    const brightness = (1 + Math.cos(angle + Math.PI / 2 - crystalShine * radians)) / 2;
    pieces.push({ outline: [foot, front, tip, back], face: [foot, front, tip, spine], edge: [foot, spine, tip], brightness });
  };
  shard(0, 0, primary, thickness ?? size * 0.22, 0);
  for (let index = 0; index < crystalBranches; index++) {
    const offset = size * (0.17 + 0.62 * (index + 1) / (crystalBranches + 1));
    const span = (0.3 + random() * 0.42) * size;
    const branch = (index % 2 ? -1 : 1) * crystalFacet * (0.77 + random() * 0.46) * radians;
    shard(offset, 0, Math.min(span, Math.max(0, (primary - offset) * 1.45)), (thickness ?? size * 0.22) * 0.56, branch);
  }
  return pieces;
}
