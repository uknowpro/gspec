const profiles = {
  balanced: { layers: 260, particles: 2400, near: 120, far: 760, maxBlur: 4 },
  economy: { layers: 96, particles: 680, near: 70, far: 360, maxBlur: 0 },
};

export function renderBudget(plan, profile) {
  const limits = Object.hasOwn(profiles, profile) && profiles[profile];
  if (!limits) return { layers: plan.visualLimit, particles: plan.particleLimit, near: plan.lodNear, far: plan.lodFar };
  const far = Math.min(plan.lodFar || Infinity, limits.far);
  return { layers: Math.min(plan.visualLimit ?? Infinity, limits.layers), particles: Math.min(plan.particleLimit ?? Infinity, limits.particles),
    near: Math.min(plan.lodNear || limits.near, far), far, cull: true };
}

export function renderBlurCap(profile) {
  return Object.hasOwn(profiles, profile) ? profiles[profile].maxBlur : Infinity;
}

export function canvasBlur(context, radius, cap = Infinity) {
  const matrix = context.getTransform?.();
  const scale = matrix ? Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c)) : 1;
  return Math.min(radius, cap) * scale;
}

export function outsideWorldViewport(event, viewport) {
  if (!viewport || !event.field && !['world-field', 'propagate'].includes(event.target) ||
      event.curves || event.sizeCurve || event.follows || event.particleWorld || (event.parallax ?? 100) !== 100) return false;
  let radius;
  switch (event.visual) {
    case 'glow':
      radius = event.size * 1.5 + 2;
      break;
    case 'ring':
      radius = event.size * 1.8 + (event.thickness ?? 3) + (event.bloom ?? 7) * 4 + 8;
      break;
    case 'particles': {
      const time = event.lifetime / 1000;
      const drift = (Math.abs(event.gravity ?? 0) + Math.hypot(event.windX ?? 0, event.windY ?? 0)) * time * time / 2 + Math.abs(event.swirl ?? 0) * 2;
      const speed = Math.max(event.speedMin ?? 0, event.speedMax ?? 0);
      const scale = Math.max(1, (event.endScale ?? 100) / 100) * (event.particleScaleCurve ? 4 : 1);
      radius = Math.max(speed * time, 4 * event.size) + drift + Math.abs(event.floor ?? 0) + 0.25 * event.size * scale
        + (event.bloom ?? 9) * 4 + (event.thickness ?? 2) * scale * 2 + 16;
      if (event.impactSparks) radius += 32;
      break;
    }
    default:
      return false;
  }
  return event.x + radius < viewport.x || event.x - radius > viewport.x + viewport.width
    || event.y + radius < viewport.y || event.y - radius > viewport.y + viewport.height;
}
