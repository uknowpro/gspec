import { afterimagesAt, customAfterimage } from '../runtime/afterimages.mjs';
import { motionPoint } from '../runtime/motion.mjs';
import { impactAt, visibilityAt } from '../runtime/timeline.mjs';

export function unprojectPreviewPoint(point, { width, height }, camera) {
  if (!camera?.key) return point;
  const { scale, strength, key } = camera;
  const angle = -(key.angle ?? 0) * strength * Math.PI / 180;
  const x = point.x - width / 2;
  const y = point.y - height / 2;
  return { x: (x * Math.cos(angle) - y * Math.sin(angle)) / scale + width / 2 + key.x * strength,
    y: (x * Math.sin(angle) + y * Math.cos(angle)) / scale + height / 2 + key.y * strength };
}

export function projectPreviewPoint(point, { width, height }, camera) {
  if (!camera?.key) return point;
  const { scale, strength, key } = camera;
  const angle = (key.angle ?? 0) * strength * Math.PI / 180;
  const x = (point.x - width / 2 - key.x * strength) * scale;
  const y = (point.y - height / 2 - key.y * strength) * scale;
  return { x: x * Math.cos(angle) - y * Math.sin(angle) + width / 2,
    y: x * Math.sin(angle) + y * Math.cos(angle) + height / 2 };
}

export function placementSettings(point, event, mode) {
  const round = (value) => Math.round(value * 100) / 100;
  if (mode === 'direction') {
    const x = point.x - event.x;
    const y = point.y - event.y;
    if (Math.hypot(x, y) < 0.01) return;
    const degrees = Math.atan2(y, x) * 180 / Math.PI - event.facingOffset;
    return { direction: round(((degrees % 360) + 540) % 360 - 180) + 'deg' };
  }
  const x = point.x - event.anchorX;
  const y = point.y - event.anchorY;
  const angle = -(event.placementFacing ?? event.facingOffset) * Math.PI / 180;
  return { offsetX: round(x * Math.cos(angle) - y * Math.sin(angle)) + 'px',
    offsetY: round(x * Math.sin(angle) + y * Math.cos(angle)) + 'px' };
}

export function markerDependencies(effect) {
  const groups = [
    ['cues', 'cue'], ['markers', 'marker'], ['poses', 'pose'], ['roots', 'root'], ['fields', 'field'],
    ['cameraKeys', 'camera'], ['impacts', 'impact'], ['zones', 'zone'],
  ];
  const byName = new Map();
  for (const [key, label] of groups) for (const [index, row] of (effect[key] ?? []).entries()) {
    if (!row.sync) continue;
    const marker = row.sync.replace(/^@/, '');
    if (!byName.has(marker)) byName.set(marker, []);
    byName.get(marker).push(`${label} ${row.name ?? row.motion ?? index + 1}`);
  }
  if (effect.flight) for (const [key, label] of [['launch', 'launches'], ['land', 'sets landing']]) {
    const marker = effect.flight[key].slice(1);
    if (!byName.has(marker)) byName.set(marker, []);
    byName.get(marker).push(`flight ${effect.flight.motion} ${label}`);
  }
  return byName;
}

export function comparePixels(current, reference, output, tolerance = 0) {
  if (current.length !== reference.length || current.length !== output.length || current.length % 4) {
    throw new TypeError('Reference and current image dimensions must match.');
  }
  let changed = 0;
  let total = 0;
  for (let index = 0; index < current.length; index += 4) {
    const currentAlpha = current[index + 3] / 255;
    const expectedAlpha = reference[index + 3] / 255;
    const delta = Math.max(Math.abs(current[index + 3] - reference[index + 3]),
      ...[0, 1, 2].map((channel) => Math.abs(current[index + channel] * currentAlpha - reference[index + channel] * expectedAlpha)));
    changed += Number(delta > tolerance);
    total += delta;
    output[index] = delta > tolerance ? 255 : Math.round(current[index] / 5);
    output[index + 1] = delta > tolerance ? Math.round(240 - delta * 0.7) : Math.round(current[index + 1] / 5);
    output[index + 2] = delta > tolerance ? 37 : Math.round(current[index + 2] / 5);
    output[index + 3] = 255;
  }
  return { changed, count: current.length / 4, average: total / Math.max(1, current.length / 4) };
}

export function motionReadout(plan, name, time, pivot) {
  const motion = plan.motionByName?.get(name);
  if (!motion) return undefined;
  const hit = impactAt(plan, time);
  const motionTime = hit.motionTime ?? hit.time;
  const point = motionPoint(motion, motionTime, { x: 0, y: 0 });
  const foot = motionPoint(motion, motionTime, { x: 0, y: 0, anchor: 'foot' });
  const trails = visibilityAt(plan, hit.time, plan.camera, time, 'afterimage').visible.flatMap(({ event }) => {
    if (event.motion !== name) return [];
    const echoes = customAfterimage(event) ? afterimagesAt(plan, event, motion, time).map(({ time }) => time)
      : Array.from({ length: event.echoCount }, (_, index) => motionTime - event.echoGap * (event.echoCount - index)).filter((at) => at >= 0);
    const poses = echoes.map((at) => motionPoint(motion, at, { x: 0, y: 0 }));
    const spacing = poses.slice(1).map((pose, index) => Math.hypot(pose.x - poses[index].x, pose.y - poses[index].y));
    return [{ name: event.name, count: poses.length, gap: spacing.reduce((sum, value) => sum + value, 0) / Math.max(1, spacing.length) }];
  });
  return { x: point.x, y: point.y, offset: { x: point.x - pivot.x, y: point.y - pivot.y },
    foot, root: { x: point.x - motion.origin.x, y: point.y - motion.origin.y }, trails };
}

export function pathEditor(canvas, commit) {
  const context = canvas.getContext('2d');
  const margin = 16;
  let rows = [];
  let knots = [];
  let target;
  let transform;
  let dragged;
  function render() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#7eaad6';
    context.beginPath();
    knots.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.stroke();
    for (const [index, { x, y }] of knots.entries()) {
      context.fillStyle = target === index ? '#ffcf91' : '#b3e5fa';
      context.fillRect(x - 4, y - 4, 8, 8);
    }
  }
  function location(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / Math.max(rect.width, 1),
      y: (event.clientY - rect.top) * canvas.height / Math.max(rect.height, 1) };
  }
  canvas.addEventListener('pointerdown', (event) => {
    const point = location(event);
    target = knots.findIndex(({ x, y }) => Math.hypot(point.x - x, point.y - y) < 13);
    if (target < 0) return;
    dragged = false;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!(target >= 0) || !canvas.hasPointerCapture(event.pointerId)) return;
    knots[target] = location(event);
    dragged = true;
    render();
  });
  canvas.addEventListener('pointerup', () => {
    const row = rows[target];
    const point = knots[target];
    target = undefined;
    if (row && dragged) commit(row, transform(point));
    else render();
  });
  canvas.addEventListener('pointercancel', () => {
    target = undefined;
    update(rows);
  });
  function update(values) {
    if (target >= 0) return;
    rows = values;
    const x0 = Math.min(-30, ...rows.map(({ x }) => x));
    const x1 = Math.max(30, ...rows.map(({ x }) => x));
    const y0 = Math.min(-30, ...rows.map(({ y }) => y));
    const y1 = Math.max(30, ...rows.map(({ y }) => y));
    const scale = Math.min((canvas.width - margin * 2) / (x1 - x0), (canvas.height - margin * 2) / (y1 - y0));
    const left = (canvas.width - (x1 - x0) * scale) / 2;
    const top = (canvas.height - (y1 - y0) * scale) / 2;
    knots = rows.map(({ x, y }) => ({ x: left + (x - x0) * scale, y: top + (y - y0) * scale }));
    transform = ({ x, y }) => ({ x: x0 + (x - left) / scale, y: y0 + (y - top) / scale });
    render();
  }
  return { update };
}
