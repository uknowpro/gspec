import { impactAt, valueAt, visibilityAt } from './timeline.mjs';
import { motionPoint } from './motion.mjs';

export function lightsAt(plan, milliseconds) {
  const impact = impactAt(plan, milliseconds);
  return visibilityAt(plan, impact.time, plan.camera, milliseconds, 'light').visible.map(({ event, age }) => {
    const joint = event.follows && plan.joints?.get(event.entity);
    const from = joint && motionPoint(plan.motionByName.get(joint.motion), impact.motionTime ?? impact.time, joint);
    return { name: event.name, role: event.lightRole ?? 'foreground', color: valueAt(event, 'color', age),
      radius: valueAt(event, 'size', age), intensity: valueAt(event, 'lightIntensity', age, event.lightIntensity ?? event.bloom ?? 90),
      opacity: valueAt(event, 'opacity', age), angle: event.lightAngle,
      direction: valueAt(event, 'direction', age) + (event.facingOffset ?? 0),
      x: from ? event.x + from.x - event.anchorX : event.x, y: from ? event.y + from.y - event.anchorY : event.y };
  });
}
