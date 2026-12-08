import { seededRandom } from './random.mjs';
import { curveAt } from './parameters.mjs';

export const fullCircle = Math.PI * 2;
const radians = Math.PI / 180;

export function hitEnvelope(event, age) {
  const repeats = event.flashRepeat ?? 1;
  const progress = age / event.lifetime;
  if (!event.flashRecovery && repeats === 1) return 1;
  const local = (progress * repeats) % 1;
  return event.flashRecovery ? Math.min(1, curveAt(event.flashRecovery, local)) : (1 - local) ** 1.8;
}

export function paintDecal(context, event, progress) {
  const random = seededRandom(event.seed);
  const { decalKind = 'scorch', size, color, coreColor = '#DDEEFF' } = event;
  const width = event.decalWidth ?? size;
  const height = event.decalDepth ?? size * (decalKind === 'frost' ? 0.42 : 0.27);
  const opacity = context.globalAlpha;
  context.rotate(((event.direction ?? 0) + (event.surfaceAligned ? 90 : 0)) * radians);
  if (decalKind === 'wet') {
    context.save();
    context.scale(width, height);
    const gradient = context.createRadialGradient(-0.13, -0.15, 0.08, 0, 0, 1);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.68, color);
    gradient.addColorStop(1, color + '00');
    context.fillStyle = gradient;
    context.beginPath();
    context.ellipse(0, 0, 1, 1, 0, 0, fullCircle);
    context.fill();
    context.strokeStyle = coreColor;
    context.globalAlpha = opacity * 0.44;
    context.lineWidth = 0.04;
    context.beginPath();
    context.ellipse(0.05, -0.14, 0.73, 0.62, 0, Math.PI * 1.05, Math.PI * 1.7);
    context.stroke();
    context.restore();
    return;
  }
  if (decalKind === 'scorch' || decalKind === 'frost') {
    context.save();
    context.scale(width, height);
    const fill = context.createRadialGradient(0, 0, 0.05, 0, 0, 1);
    fill.addColorStop(0, color);
    fill.addColorStop(0.6, color);
    fill.addColorStop(1, color + '00');
    context.fillStyle = fill;
    context.beginPath();
    for (let i = 0; i < 26; i++) {
      const angle = i / 26 * fullCircle;
      const radius = 0.72 + random() * 0.25;
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
      if (!i) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.fill();
    context.restore();
  }
  context.strokeStyle = decalKind === 'frost' ? coreColor : color;
  context.lineWidth = event.thickness ?? Math.max(0.65, size * 0.045);
  const veinCount = decalKind === 'scorch' ? 6 : 12;
  for (let i = 0; i < veinCount; i++) {
    const angle = random() * fullCircle;
    const end = 0.32 + random() * 0.66;
    const side = random() - 0.5;
    const x = Math.cos(angle) * width * end, y = Math.sin(angle) * height * end;
    context.globalAlpha = opacity * (0.24 + random() * 0.58) * (1 - progress * 0.45);
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(x * 0.47 + side * 4, y * 0.42);
    context.lineTo(x * 0.75, y * 0.7 + side * 6);
    context.lineTo(x, y);
    context.stroke();
  }
  context.globalAlpha = opacity;
}

const screenCopies = new WeakMap();
const focusCopies = new WeakMap();

function copyCanvas(copies, canvas) {
  let scratch = copies.get(canvas);
  if (!scratch) {
    scratch = globalThis.OffscreenCanvas ? new OffscreenCanvas(canvas.width, canvas.height) : canvas.ownerDocument?.createElement('canvas');
    if (!scratch) return undefined;
    copies.set(canvas, scratch);
  }
  if (scratch.width !== canvas.width) scratch.width = canvas.width;
  if (scratch.height !== canvas.height) scratch.height = canvas.height;
  const context = scratch.getContext('2d');
  context.clearRect(0, 0, scratch.width, scratch.height);
  context.drawImage(canvas, 0, 0);
  return scratch;
}

export function focusBackdrop(context, canvas, plan, key) {
  const blur = key?.focusBlur;
  const focus = key?.focusPoint;
  if (!blur || !focus) return;
  const background = copyCanvas(screenCopies, canvas);
  const sharp = copyCanvas(focusCopies, canvas);
  if (!background || !sharp) return;
  const radius = (key.focusAperture ?? 40) * canvas.width / plan.width;
  const x = focus.x * canvas.width / plan.width, y = focus.y * canvas.height / plan.height;
  const sharpContext = sharp.getContext('2d');
  const mask = sharpContext.createRadialGradient(x, y, radius * 0.45, x, y, radius);
  mask.addColorStop(0, '#FFFFFFFF');
  mask.addColorStop(1, '#FFFFFF00');
  sharpContext.save();
  sharpContext.globalCompositeOperation = 'destination-in';
  sharpContext.fillStyle = mask;
  sharpContext.fillRect(0, 0, sharp.width, sharp.height);
  sharpContext.restore();
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.filter = 'blur(' + (blur * canvas.width / plan.width) + 'px)';
  context.drawImage(background, 0, 0);
  context.filter = 'none';
  context.drawImage(sharp, 0, 0);
  context.restore();
}

export function screenFilter(kind, amount) {
  if (kind === 'invert') return 'invert(' + amount * 100 + '%)';
  if (kind === 'monochrome') return 'grayscale(' + amount * 100 + '%)';
  return undefined;
}

export function paintScreenFeedback(context, canvas, plan, event, age, opacity) {
  const kind = event.screenKind ?? 'border';
  const amount = (event.screenAmount ?? 65) / 100 * opacity;
  if (!amount) return;
  context.save();
  context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
  const filter = screenFilter(kind, amount);
  if (kind === 'blur' || filter) {
    const scratch = copyCanvas(screenCopies, canvas);
    if (!scratch) { context.restore(); return; }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = filter ? 1 : amount;
    context.filter = filter ?? 'blur(' + Math.max(0.5, event.size * amount * canvas.width / plan.width * 0.15) + 'px)';
    if (filter) context.globalCompositeOperation = 'source-atop';
    context.drawImage(scratch, 0, 0);
  } else if (kind === 'speedlines') {
    const angle = (event.direction ?? 0) * radians;
    const phase = age * 0.22;
    const span = Math.hypot(plan.width, plan.height);
    const centerX = plan.width / 2, centerY = plan.height / 2;
    context.translate(centerX, centerY);
    context.rotate(angle);
    context.strokeStyle = event.color;
    const random = seededRandom(event.seed);
    for (let index = 0; index < 32; index++) {
      const sign = index % 2 ? 1 : -1;
      const y = (0.22 + random() * 0.46) * plan.height * sign;
      const x = (random() * span + phase * (0.5 + random())) % span - span / 2;
      const length = 12 + random() * event.size;
      context.globalAlpha = amount * (0.31 + random() * 0.56);
      context.lineWidth = 0.5 + random() * 0.9;
      context.beginPath();
      context.moveTo(x - length, y + random() * sign * 3);
      context.lineTo(x, y);
      context.stroke();
    }
  } else if (kind === 'direction') {
    const angle = (event.direction ?? 0) * radians;
    const x = plan.width / 2, y = plan.height / 2;
    const pulse = 0.72 + 0.28 * Math.cos(age / 95);
    context.globalAlpha = amount * pulse;
    context.translate(x + Math.cos(angle) * x * 0.88, y + Math.sin(angle) * y * 0.82);
    context.rotate(angle);
    context.strokeStyle = event.color;
    context.lineWidth = event.thickness ?? 2;
    const size = event.size * 0.45;
    context.beginPath();
    context.moveTo(-size, -size * 0.6);
    context.lineTo(0, 0);
    context.lineTo(-size, size * 0.6);
    context.stroke();
  } else {
    const width = kind === 'vignette' ? Math.max(3, event.size) * 2 : Math.max(1, event.size);
    context.globalAlpha = amount;
    for (const [x, y, across, depth] of [[0, 0, plan.width, width], [0, plan.height, plan.width, -width]]) {
      const gradient = context.createLinearGradient(x, y, x, y + depth);
      gradient.addColorStop(0, event.color);
      gradient.addColorStop(1, event.color + '00');
      context.fillStyle = gradient;
      context.fillRect(x, Math.min(y, y + depth), across, Math.abs(depth));
    }
    for (const [x, depth] of [[0, width], [plan.width, -width]]) {
      const gradient = context.createLinearGradient(x, 0, x + depth, 0);
      gradient.addColorStop(0, event.color);
      gradient.addColorStop(1, event.color + '00');
      context.fillStyle = gradient;
      context.fillRect(Math.min(x, x + depth), 0, Math.abs(depth), plan.height);
    }
  }
  context.restore();
}
