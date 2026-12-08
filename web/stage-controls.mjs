import { attachmentAt } from '../runtime/anchor-track.mjs';
import { domainBounds, domainCenter, domainShapesAt } from '../runtime/domains.mjs';
import { motionPoint, worldMotionPose } from '../runtime/motion.mjs';
import { activeMotionTime } from '../runtime/motion-state.mjs';
import { impactAt } from '../runtime/timeline.mjs';

export function sceneHandles(cues, plan, time, activeCue, sourceJoints = []) {
  const handles = [];
  const used = new Set();
  const motionTime = impactAt(plan, time).motionTime ?? time;
  for (const event of plan.events.filter(({ time: start, lifetime }) => start <= time && time < start + lifetime)
    .sort((a, b) => Number(b.id.startsWith(activeCue + ':')) - Number(a.id.startsWith(activeCue + ':')))) {
    const cueIndex = Number(event.id.split(':')[0]);
    const cue = cues[cueIndex];
    if (!cue || handles.length > 16) continue;
    const feature = ['beam', 'ribbon', 'boundary'].includes(cue.visual);
    const linked = feature ? [['beamFrom', event.beamFrom], ['beamTo', event.beamTo], ['anchor', event.anchor], ['anchorTo', event.anchorTo],
      ['ribbonEdge', event.ribbonEdge]].filter(([, name]) => name) : [];
    for (const [field, name] of linked) {
      if (used.has(name)) continue;
      const joint = plan.joints?.get(name);
      const motion = joint && plan.motionByName?.get(joint.motion);
      const active = motion ? activeMotionTime(motion, motionTime) : undefined;
      const point = active != null ? motionPoint(motion, motionTime, joint) : !joint && attachmentAt(plan, name, undefined, motionTime);
      if (!point) continue;
      used.add(name);
      const basis = active != null ? worldMotionPose(motion, motionTime, active) : undefined;
      const raw = sourceJoints.find((candidate) => candidate.name === name) ?? joint;
      handles.push({ name, field, point, line: joint?.line ?? cue.line, row: raw, resolved: joint, readonly: !joint || cue.component,
        basis, delta: ['x', 'y'], cueIndex });
    }
    if (cue.visual !== 'boundary' || used.has(event.name)) continue;
    const domain = plan.domainTimeline?.domains[event.domain];
    const center = domainCenter(domainBounds(domainShapesAt(domain, motionTime, plan.domainScene)));
    if (!center) continue;
    used.add(event.name);
    const point = { x: center.x + (event.x - event.anchorX), y: center.y + (event.y - event.anchorY) };
    handles.push({ name: event.domain, field: 'domain', point, line: cue.line, row: cue, resolved: event, screen: domain.space === 'screen',
      readonly: cue.component || cue.lineage, basis: { angle: event.placementFacing ?? event.facingOffset ?? 0, flip: false, scale: 1 },
      delta: ['offsetX', 'offsetY'], cueIndex });
  }
  return handles;
}

export function handleDelta(handle, start, end, resolved) {
  const basis = handle.basis;
  const angle = -(basis?.angle ?? 0) * Math.PI / 180;
  const x = (end.x - start.x) / (basis?.scale || 1), y = (end.y - start.y) / (basis?.scale || 1);
  const [horizontal, vertical] = handle.delta;
  const dx = (x * Math.cos(angle) - y * Math.sin(angle)) * (basis?.flip ? -1 : 1);
  const dy = x * Math.sin(angle) + y * Math.cos(angle);
  return { [horizontal]: (resolved[horizontal] ?? 0) + dx, [vertical]: (resolved[vertical] ?? 0) + dy };
}
