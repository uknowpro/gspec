export const actorDirections = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];

export function motionSpriteDefinitions(effect) {
  return [...effect.motions ?? [], ...effect.equipment ?? [], ...effect.actorViews ?? []];
}

export function facingFor(angle = 0, count = 8) {
  const sector = 360 / count;
  const wrapped = ((angle % 360) + 360) % 360;
  return actorDirections[(Math.round(wrapped / sector) % count) * 8 / count];
}

export function actorSprite(motion, direction, equipment, views, choices) {
  const view = views?.find((entry) => entry.viewSet === motion.viewSet && entry.viewDirection === direction);
  const gear = choices?.find((entry) => entry.slot === motion.equipmentSlot && entry.name === equipment?.[entry.slot]);
  return { sprite: gear?.sprite ?? view?.sprite ?? motion.sprite, flip: view?.flip ?? motion.flip,
    ...(gear && { equipment: gear.name }) };
}

export function actorCoverage(directions, views = [], motions = []) {
  const requested = actorDirections.filter((_, index) => directions === 8 || index % 2 === 0);
  const sets = [...new Set([...views, ...motions].map(({ viewSet }) => viewSet).filter(Boolean))];
  return Object.fromEntries(sets.map((set) => [set, {
    directions: requested,
    missing: requested.filter((direction) => !views.some((view) => view.viewSet === set && view.viewDirection === direction)),
  }]));
}
