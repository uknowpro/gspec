import { actorDirections } from '../runtime/actor-rig.mjs';

export function actorPreview(element, apply) {
  const facing = element.querySelector('[data-actor-facing]');
  const slots = element.querySelector('[data-actor-slots]');
  const coverage = element.querySelector('[data-actor-coverage]');
  const status = element.querySelector('[data-actor-state]');
  let plan;

  facing.addEventListener('change', () => apply({ direction: actorDirections.indexOf(facing.value) * 45 }));

  function update(next, equipped) {
    plan = next;
    const actor = plan?.actor;
    element.hidden = !actor;
    if (!actor) return;
    const directions = actorDirections.filter((_, index) => actor.facings === 8 || index % 2 === 0);
    facing.replaceChildren(...directions.map((name) => new Option(name.toUpperCase(), name)));
    facing.value = actor.facing;
    const available = new Map();
    for (const { slot, name } of actor.equipment) {
      if (!available.has(slot)) available.set(slot, []);
      available.get(slot).push(name);
    }
    slots.replaceChildren(...[...available].map(([slot, names]) => {
      const label = document.createElement('label');
      const selector = document.createElement('select');
      selector.replaceChildren(new Option('기본', ''), ...names.map((name) => new Option(name)));
      selector.value = equipped?.[slot] ?? '';
      selector.addEventListener('change', () => apply({ equipment: { [slot]: selector.value || undefined } }));
      label.append(slot, selector);
      return label;
    }));
    const missing = Object.entries(actor.coverage).filter(([, view]) => view.missing.length)
      .map(([name, view]) => `${name} · ${view.missing.map((item) => item.toUpperCase()).join(', ')}`);
    coverage.value = missing.length ? `기본 스프라이트를 쓰는 방향 · ${missing.join(' / ')}` : `${actor.facings}방향 설정`;
  }

  return {
    update,
    paint(time) {
      if (!plan?.actor || !element.open) return;
      const phase = plan.states?.find(({ start, end }) => time >= start && time < end);
      const text = phase ? `${phase.state} · ${phase.motion}` : '';
      if (status.value !== text) status.value = text;
    },
  };
}
