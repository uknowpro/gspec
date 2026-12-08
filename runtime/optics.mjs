import { beamThickness, breathAxis } from './beam-path.mjs';
import { beamAt, beamObstaclesAt } from './fields.mjs';
import { attachmentAt, beamDuelEnvelope } from './anchor-track.mjs';
import { motionFacingAt, motionPoint } from './motion.mjs';
import { impactAt, valueAt, visibilityAt } from './timeline.mjs';
import { spatialBeam, spatialPlacement } from './spatial-stage.mjs';

export function opticFields(event, age) {
  const keys = event.visual === 'beam' ? ['thickness', 'beamRange', 'beamPulse']
    : ['flameLength', 'flameWidth', 'flameBend', 'breathCone', 'breathTipWidth', 'breathSweep', 'breathDensity'];
  const values = {};
  for (const key of keys) if (event.curves?.[key]) values[key] = valueAt(event, key, age);
  return values;
}

export function opticsAt(plan, time) {
  const impact = impactAt(plan, time);
  const motionTime = impact.motionTime ?? impact.time;
  const stats = visibilityAt(plan, impact.time, plan.camera, time);
  return stats.visible.filter(({ event }) => event.visual === 'flame' || event.visual === 'beam').map(({ event, age }) => {
    const joint = event.follows && plan.joints?.get(event.entity);
    const motion = joint && plan.motionByName.get(joint.motion);
    const heading = (event.facing === 'socket' && motion ? motionFacingAt(motion, motionTime) : undefined) ?? event.facingOffset ?? 0;
    const adjusted = { ...event, ...opticFields(event, age), size: valueAt(event, 'size', age),
      direction: valueAt(event, 'direction', age, event.direction ?? 0) + heading,
      color: valueAt(event, 'color', age), coreColor: valueAt(event, 'coreColor', age) };
    const progress = age / event.lifetime;
    const appearance = { name: event.name, color: adjusted.color, coreColor: adjusted.coreColor,
      opacity: valueAt(event, 'opacity', age) * (event.duringDuel ? beamDuelEnvelope(plan.beamDuel, impact.time) : 1) };
    if (event.visual === 'beam') return { ...appearance, visual: 'beam', thickness: beamThickness(adjusted, progress),
      ...(event.beamWidthCurve && { widthProfile: event.beamWidthCurve }),
      ...(event.beamTurbulence && { turbulence: event.beamTurbulence }),
      ...spatialBeam(plan, beamAt(plan, adjusted, motionTime), spatialPlacement(plan, adjusted, age, motionTime)) };
    const attachment = event.follows && event.trackedAttachment ? attachmentAt(plan, event.anchor, event.anchorTo, motionTime)
      : motion ? motionPoint(motion, motionTime, joint) : null;
    const origin = attachment ? { x: event.x + attachment.x - event.anchorX, y: event.y + attachment.y - event.anchorY } : { x: event.x, y: event.y };
    const { angle, end, width, tipWidth, length, at, contact, branches } = breathAxis(adjusted, progress, origin,
      beamObstaclesAt(plan.beamScene?.beamObstacles, motionTime));
    const points = Array.from({ length: 21 }, (_, index) => {
      const point = at(end * index / 20);
      return { x: origin.x + point.x * Math.cos(angle) - point.y * Math.sin(angle),
        y: origin.y + point.x * Math.sin(angle) + point.y * Math.cos(angle) };
    });
    return { ...appearance, visual: 'flame', profile: adjusted.breathProfile ?? 'flame', angle, length: length * end, width, points,
      density: adjusted.breathDensity ?? 100,
      ...(tipWidth !== undefined && { tipWidth }), ...(contact && { contact }), ...(branches?.length && { branches }) };
  });
}
