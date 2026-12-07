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
  return { sprite: gear?.sprite ?? view?.sprite ?? motion.sprite, flip: view?.flip ?? motion.flip, layer: view?.layer ?? motion.layer,
    ...(view?.x != null && { viewX: view.x }), ...(view?.y != null && { viewY: view.y }),
    ...(gear && { equipment: gear.name }) };
}

export function actorWardrobe(effect, scene) {
  const outfit = effect.outfits?.find(({ name }) => name === scene.outfit);
  const requested = { ...outfit?.wear, ...scene.equipment };
  const selected = (effect.equipment ?? []).filter(({ slot, name }) => requested[slot] === name);
  const equipment = Object.assign(Object.create(null), requested);
  const blocked = new Set();
  const hidden = new Set();
  const blockers = new Map();
  const occluders = new Map();
  for (const item of selected) {
    if (blocked.has(item.slot)) continue;
    for (const slot of item.blocks ?? []) {
      blocked.add(slot);
      if (!blockers.has(slot)) blockers.set(slot, item.name);
    }
  }
  for (const slot of blocked) delete equipment[slot];
  for (const item of selected) if (!blocked.has(item.slot)) for (const slot of item.hides ?? []) {
    hidden.add(slot);
    if (!occluders.has(slot)) occluders.set(slot, item.name);
  }
  return { outfit: outfit?.name, equipment, hidden, blocked, blockers: Object.fromEntries(blockers), occluders: Object.fromEntries(occluders),
    swatches: { ...outfit?.swatches, ...scene.swatches } };
}

export function actorCoverage(directions, views = [], motions = []) {
  const requested = actorDirections.filter((_, index) => directions === 8 || index % 2 === 0);
  const sets = [...new Set([...views, ...motions].map(({ viewSet }) => viewSet).filter(Boolean))];
  return Object.fromEntries(sets.map((set) => [set, {
    directions: requested,
    missing: requested.filter((direction) => !views.some((view) => view.viewSet === set && view.viewDirection === direction)),
  }]));
}
