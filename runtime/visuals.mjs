import { impactAt, seededRandom, valueAt, visibilityAt } from './timeline.mjs';
import { spriteFrameAt } from './sprites.mjs';
import { spritePicture } from './sprite-paint.mjs';
import { motionContactsAt, motionFacingAt, motionFrameAt, motionPoint, motionPoseAt, motionZonesAt, worldMotionPose } from './motion.mjs';
import { clockElapsed } from './clocks.mjs';
import { activeMotionTime } from './motion-state.mjs';
import { particleStates } from './particles.mjs';
import { mixColor } from './color.mjs';
import { canvasBlur, renderBlurCap } from './render-profile.mjs';
import { afterimagesAt, customAfterimage } from './afterimages.mjs';
import { beamAt, beamObstaclesAt } from './fields.mjs';
import { beamProfile, beamThickness, breathAxis, breathBands } from './beam-path.mjs';
import { opticFields } from './optics.mjs';
import { paintWeather, weatherFrame } from './weather.mjs';
import { focusBackdrop, hitEnvelope, paintDecal, paintScreenFeedback, screenFilter } from './hit-feedback.mjs';
import { cameraAt, screenFlowAngle } from './camera.mjs';
import { ribbonMesh } from './ribbon.mjs';
import { attachmentAt, beamDuelEnvelope, beamDuelPressure, placementScale } from './anchor-track.mjs';
import { boundarySegments, domainBounds, domainCenter, domainShapesAt } from './domains.mjs';
import { crystalFacets } from './crystal.mjs';
import { spatialBeam, spatialOccluders, spatialPlacement, spatialRibbonPoints } from './spatial-stage.mjs';

export { particleStates } from './particles.mjs';

const fullCircle = Math.PI * 2;
const white = '#f7f4ff';
const radians = Math.PI / 180;
const blendModes = { normal: 'source-over', add: 'lighter', screen: 'screen', multiply: 'multiply' };

function stroke(context, color, width, points) {
  context.strokeStyle = color;
  context.lineWidth = width;
  context.beginPath();
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.stroke();
}

function light(context, color, radius, strength) {
  if (radius <= 0) return;
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, `${color}00`);
  context.globalAlpha *= strength;
  context.fillStyle = gradient;
  context.fillRect(-radius, -radius, radius * 2, radius * 2);
}

function ring(context, { size, color, bloom, thickness, ringMode, ringAspect, direction }, t, _plan, _points, blurCap) {
  const radius = ringMode === 'fixed' ? size : size * (0.24 + t * 1.55);
  const aspect = ringAspect == null ? 0.54 : ringAspect / 100;
  if (ringAspect != null) context.rotate((direction ?? 0) * radians);
  context.shadowBlur = canvasBlur(context, bloom ?? 7, blurCap);
  context.shadowColor = color;
  context.strokeStyle = color;
  context.lineWidth = thickness ?? 0.6 + (1 - t) * 2.2;
  context.beginPath();
  context.ellipse(0, 0, radius, radius * aspect, 0, 0, fullCircle);
  context.stroke();
  if (ringMode === 'fixed') return;
  context.strokeStyle = white;
  context.lineWidth = 0.55;
  context.beginPath();
  context.ellipse(0, 0, radius * 0.9, radius * aspect * (0.45 / 0.54), 0, 0, fullCircle);
  context.stroke();
}

function flash(context, { size, color, flashShape, direction }, t) {
  light(context, color, size * (0.65 + t * 0.85), (1 - t) ** 1.8);
  const ray = size * (0.45 + t * 0.95);
  if (flashShape === 'directional') {
    if (direction) context.rotate(direction * radians);
    stroke(context, white, 1.1, [[-ray * 0.18, 0], [ray * 1.4, 0]]);
    stroke(context, color, 0.9, [[0, -ray * 0.08], [ray * 1.02, -ray * 0.45]]);
    stroke(context, color, 0.9, [[0, ray * 0.08], [ray * 0.84, ray * 0.42]]);
    return;
  }
  stroke(context, white, 0.75, [[-ray, 0], [ray, 0]]);
  stroke(context, color, 0.8, [[0, -ray * 0.62], [0, ray * 0.62]]);
}

function glow(context, { size, color }, t) {
  light(context, color, size * (0.8 + t * 0.7), Math.sin(Math.PI * t) ** 0.65);
}

function particles(context, event, t, _plan, points, blurCap) {
  const { size, color, bloom, shape, thickness, pixelSnap, edgeLight = 0 } = event;
  context.shadowBlur = canvasBlur(context, bloom ?? Math.min(9, size / 4), blurCap);
  context.shadowColor = color;
  const opacity = context.globalAlpha;
  for (const { x: particleX, y: particleY, length, angle, index, alpha = 1, scale = 1, color: particleColor } of points ?? particleStates(event, t)) {
    const x = pixelSnap ? Math.round(particleX) : particleX;
    const y = pixelSnap ? Math.round(particleY) : particleY;
    context.globalAlpha = opacity * alpha;
    const lineWidth = (thickness ?? (index % 6 ? 0.8 : 1.5)) * scale;
    if (lineWidth <= 0) continue;
    const tint = particleColor ?? (index % 4 ? color : white);
    if (shape === 'ring') {
      context.beginPath();
      context.ellipse(x, y, lineWidth * 1.9, lineWidth * 2.15, angle, 0, fullCircle);
      context.strokeStyle = tint;
      context.lineWidth = Math.max(0.4, lineWidth * 0.45);
      context.stroke();
      continue;
    }
    if (shape === 'dot' || shape === 'square') {
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      context.fillStyle = tint;
      if (shape === 'square') {
        context.fillRect(-lineWidth, -lineWidth, lineWidth * 2, lineWidth * 2);
        if (edgeLight) {
          context.fillStyle = mixColor(tint, event.coreColor ?? white, edgeLight / 100);
          context.fillRect(-lineWidth, -lineWidth, lineWidth * 2, Math.max(0.5, lineWidth * 0.38));
        }
      }
      else {
        context.beginPath();
        context.ellipse(0, 0, lineWidth, lineWidth, 0, 0, fullCircle);
        context.fill();
      }
      context.restore();
      continue;
    }
    stroke(context, tint, lineWidth,
      [[x, y], [x - Math.cos(angle) * length, y - Math.sin(angle) * length]]);
    if (edgeLight) stroke(context, mixColor(tint, event.coreColor ?? white, edgeLight / 100), lineWidth * 0.45,
      [[x, y - lineWidth * 0.55], [x - Math.cos(angle) * length, y - Math.sin(angle) * length - lineWidth * 0.55]]);
  }
}

function trail(context, { size, color, seed, trailLength, thickness, direction }, t) {
  const random = seededRandom(seed);
  const strength = context.globalAlpha;
  if (direction) context.rotate(direction * radians);
  for (let index = 0; index < 7; index++) {
    const height = (random() - 0.5) * size * (0.5 + t);
    const distance = (trailLength ?? size) * (0.5 + random() * 1.5) * (0.3 + t);
    context.globalAlpha = strength * (0.44 + random() * 0.56);
    stroke(context, index % 3 ? color : white, thickness ?? 0.65 + (1 - t) * 0.5,
      [[-distance, height], [-distance * 0.2, height + t * size * 0.35]]);
  }
}

function tracer(context, { color, size, thickness, trailLength, bloom, fromX, fromY, x, y }, t, _plan, _points, blurCap) {
  const dx = fromX - x;
  const dy = fromY - y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return;
  const tail = Math.min(1, 1 - t + (trailLength ?? size) / distance);
  const head = 1 - t;
  context.shadowBlur = canvasBlur(context, bloom ?? 9, blurCap);
  context.shadowColor = color;
  context.lineCap = 'round';
  stroke(context, color, thickness ?? 3, [[dx * tail, dy * tail], [dx * head, dy * head]]);
  context.shadowBlur = 0;
  stroke(context, white, 0.75, [[dx * (tail + head) / 2, dy * (tail + head) / 2], [dx * head, dy * head]]);
}

function arc(context, { size, color, direction, trailLength, thickness, bloom, arcMode, arcCoreThickness = 0.8, coreColor }, t, _plan, _points, blurCap) {
  const fixed = arcMode === 'fixed';
  const spread = (trailLength ?? size) * (fixed ? 1 : 0.65 + t * 0.65);
  context.rotate((fixed ? 0 : -0.42 + t * 0.7) + (direction ?? 0) * radians);
  context.shadowBlur = canvasBlur(context, bloom ?? 10, blurCap);
  context.shadowColor = color;
  context.strokeStyle = color;
  context.lineWidth = thickness ?? Math.max(0.5, size * 0.14 * (1 - t));
  context.beginPath();
  context.moveTo(-spread, -spread * 0.55);
  context.quadraticCurveTo(spread * 1.9, -spread, spread * 0.55, spread * 0.2);
  context.stroke();
  context.shadowBlur = 0;
  if (arcCoreThickness > 0) {
    context.strokeStyle = coreColor ?? white;
    context.lineWidth = arcCoreThickness;
    context.stroke();
  }
}

function shapedBolt(context, event, t, blurCap) {
  const { x, y, fromX, fromY, size, boltJitter, color, seed } = event;
  const local = fromX === x && fromY === y;
  const dx = fromX - x, dy = local ? -(event.trailLength ?? size * 2.5) : fromY - y;
  const length = Math.hypot(dx, dy);
  if (!length) return;
  const random = seededRandom(seed + Math.floor(t * 6));
  const points = Array.from({ length: 9 }, (_, index) => {
    const u = index / 8;
    const jitter = index === 0 || index === 8 ? 0 : (random() - 0.5) * boltJitter * Math.sin(u * Math.PI);
    return [dx * (1 - u) - dy / length * jitter, dy * (1 - u) + dx / length * jitter];
  });
  const width = event.thickness ?? 2.2;
  context.shadowBlur = canvasBlur(context, event.bloom ?? 9, blurCap);
  context.shadowColor = color;
  stroke(context, color, width, points);
  context.shadowBlur = 0;
  if (width > 0.9) stroke(context, event.coreColor ?? white, width * 0.33, points);
}

function bolt(context, event, t, _plan, _points, blurCap) {
  if (event.boltJitter != null) return shapedBolt(context, event, t, blurCap);
  const { size, color, seed, fromX, fromY, x, y } = event;
  const random = seededRandom(seed + Math.floor(t * 6));
  const local = fromX === x && fromY === y;
  const points = [local ? [0, -size * 2.5] : [fromX - x, fromY - y]];
  for (let index = 1; index < 8; index++) {
    const remaining = 1 - index / 8;
    points.push([(fromX - x) * remaining + (random() - 0.5) * size * remaining, points[0][1] * remaining]);
  }
  points.push([0, 0]);
  context.shadowBlur = canvasBlur(context, 9, blurCap);
  context.shadowColor = color;
  stroke(context, color, 1.2 + 2.9 * (1 - t), points);
  context.shadowBlur = 0;
  stroke(context, white, 0.7, points);
  for (let index = 2; index < points.length - 1; index += 2) {
    const [x, y] = points[index];
    const direction = index % 4 ? 1 : -1;
    stroke(context, color, 0.55, [[x, y], [x + direction * size * 0.36, y + size * 0.42],
      [x + direction * size * (0.5 + random()), y + size * 0.61]]);
  }
}

function rain(context, { color, size, seed }, t, plan) {
  const random = seededRandom(seed);
  context.lineCap = 'round';
  const strength = context.globalAlpha;
  for (let index = 0; index < 115; index++) {
    const drift = 40 + random() * 170;
    const x = (random() * (plan.width + 34) + drift * (1 - t)) % (plan.width + 12) - plan.width / 2;
    const y = (random() * (plan.height + 18) + t * drift * 3) % (plan.height + 18) - plan.height / 2;
    const length = size * (0.22 + random() * 0.65);
    context.globalAlpha = strength * (0.12 + random() * 0.8);
    stroke(context, color, index % 7 ? 0.55 : 0.85, [[x, y], [x - length * 0.24, y + length]]);
  }
}

function veil(context, { color, x, y }, _time, plan) {
  context.fillStyle = color;
  context.fillRect(-x, -y, plan.width, plan.height);
}

function flame(context, event, t, plan) {
  if (event.breathProfile || event.breathCollision || event.breathCone || event.breathTipWidth !== undefined ||
    event.breathDensity !== undefined || event.sweepMode === 'pulse' || event.flameCoreLife || event.flameCoreProfile ||
    event.flameRimProfile || event.flameBackOpacity != null || event.breathDeflection) {
    const axis = breathAxis(event, t, { x: event.x, y: event.y },
      beamObstaclesAt(plan.beamScene?.beamObstacles, event.time + t * event.lifetime));
    if (axis.end > 0.002) paintBreath(context, event, t, axis);
    for (const points of axis.branches ?? []) {
      const path = points.map(({ x, y }) => [x - event.x, y - event.y]);
      context.lineJoin = 'round';
      context.lineCap = 'round';
      stroke(context, event.color, Math.max(1, axis.width * 0.45), path);
      stroke(context, event.coreColor ?? '#FFF0AA', Math.max(0.8, axis.width * 0.12), path);
    }
    if (axis.contact) contactLight(context, axis.contact, event, Math.max(3, axis.width * 0.18));
    return;
  }
  const { size, color, direction, flameLength = size * 3.8, flameWidth = size * 0.65,
    coreWidth = 38, coreColor = '#FFF0AA', flameBend = 0, seed } = event;
  const sweep = event.sweepMode === 'return' ? Math.sin(t * Math.PI) : t;
  context.rotate(((direction ?? 0) + (event.breathSweep ?? 0) * sweep) * radians);
  const phase = t * 42 + (seed % 31);
  const advance = Math.min(1, 0.14 + t * 9);
  function tongue(length, width, tint, outer) {
    const edges = [[], []];
    for (let i = 0; i <= 28; i++) {
      const u = i / 28;
      const wave = Math.sin(u * 30 - phase) * 0.7 + Math.sin(u * 55 - phase * 1.7) * 0.3;
      const envelope = Math.sin(Math.PI * u) ** 0.7;
      const axis = (flameBend + wave * width * 0.52) * u * u;
      const radius = width * envelope * (0.75 + wave * 0.25) + Math.min(width, 3) * (1 - u) ** 6;
      const x = u * length * advance;
      edges[0].push([x, axis - radius]);
      edges[1].push([x, axis + radius * (outer ? 1.16 : 0.95)]);
    }
    const gradient = context.createLinearGradient(0, 0, length * advance, 0);
    gradient.addColorStop(0, tint);
    gradient.addColorStop(0.56, tint);
    gradient.addColorStop(1, tint + '00');
    context.fillStyle = gradient;
    quad(context, edges[0].concat(edges[1].reverse()));
  }
  tongue(flameLength, flameWidth, color, true);
  tongue(flameLength * 0.77, flameWidth * coreWidth / 100, coreColor, false);
}

function paintBreath(context, event, t, axis) {
  const profile = event.breathProfile ?? 'flame';
  const cloud = profile === 'poison' || profile === 'steam';
  const frost = profile === 'frost';
  const { angle, length, width, tipWidth, end, at, contact } = axis;
  const layered = event.flameCoreLife || event.flameCoreProfile || event.flameRimProfile || event.flameBackOpacity != null;
  const bands = layered ? breathBands(event, t) : undefined;
  const shade = event.coreColor ?? '#FFF0AA';
  const pass = seededRandom(event.seed ^ 0x3c6ef372);
  const phase = t * (cloud ? 11 : 34) + pass() * 5;
  context.save();
  context.rotate(angle);
  if (contact) {
    const limit = length + width * 3 + (tipWidth ?? 0) + Math.abs(event.flameBend ?? 0) + 64;
    context.beginPath();
    context.rect(-limit, -limit, limit + length * end, limit * 2);
    context.clip();
  }
  const matte = context.createLinearGradient(0, 0, length * end, 0);
  matte.addColorStop(0, layered ? event.color : shade);
  matte.addColorStop(cloud ? 0.2 : 0.46, event.color);
  matte.addColorStop(1, event.color + '00');
  context.fillStyle = matte;
  const edges = [[], []];
  const middle = [], innerEdges = [[], []];
  for (let i = 0; i <= 36; i++) {
    const u = end * i / 36;
    const point = at(u);
    const silhouette = cloud ? Math.sin(Math.PI * u * 0.77) ** 0.7 : Math.sin(Math.PI * u) ** (frost ? 0.42 : 0.65);
    const taper = Math.sin(Math.PI * i / 36) ** 0.35;
    const perturbation = 0.8 + 0.2 * Math.sin(28 * u - phase) + 0.13 * Math.sin(56 * u - phase * 0.65);
    const profileRadius = Math.max(0, width * silhouette * perturbation * taper) + 2 * (1 - u);
    const tipWeight = tipWidth === undefined ? 0 : Math.max(0, (u - 0.65) / 0.35) ** 2;
    const radius = (profileRadius * (1 - tipWeight) + (tipWidth ?? 0) * tipWeight / 2) * (bands?.rimWidth(u) ?? 1);
    edges[0].push([point.x, point.y - radius]);
    edges[1].push([point.x, point.y + radius * (cloud ? 0.84 : 1.05)]);
    if (layered) {
      const core = profileRadius * bands.coreWidth(u);
      middle.push([point.x, point.y]);
      innerEdges[0].push([point.x, point.y - core]);
      innerEdges[1].push([point.x, point.y + core]);
    }
  }
  const opacity = context.globalAlpha;
  if (layered) {
    context.globalAlpha = opacity * bands.backOpacity;
    quad(context, middle.concat(edges[1].reverse()));
    context.globalAlpha = opacity;
    quad(context, edges[0].concat([...middle].reverse()));
    if (bands.coreOpacity) {
      const core = context.createLinearGradient(0, 0, length * end, 0);
      core.addColorStop(0, shade);
      core.addColorStop(0.45, shade);
      core.addColorStop(1, shade + '00');
      context.globalAlpha = opacity * bands.coreOpacity;
      context.fillStyle = core;
      quad(context, innerEdges[0].concat(innerEdges[1].reverse()));
    }
  } else quad(context, edges[0].concat(edges[1].reverse()));
  const count = Math.round((cloud ? 22 : frost ? 28 : 20) * (event.breathDensity ?? 100) / 100);
  for (let i = 0; i < count; i++) {
    const u = (pass() + t * (cloud ? 0.82 : 2.4)) % 1;
    const spread = pass() - 0.5, variant = pass();
    if (u > end || u < 0.03) continue;
    const point = at(u);
    const distance = width * u * spread * (cloud ? 2.8 : 1.6);
    context.globalAlpha = opacity * (1 - u * 0.81) * (cloud ? 0.30 : 0.68);
    if (cloud) {
      context.fillStyle = i % 3 ? event.color : shade;
      const radius = 1.8 + u * (width * 0.22 + 14 * variant);
      context.beginPath();
      context.ellipse(point.x, point.y + distance, radius * (profile === 'steam' ? 1.8 : 1.15), radius, 0, 0, fullCircle);
      context.fill();
    } else {
      const tail = 2 + (frost ? 19 : 8) * variant;
      stroke(context, i % 3 ? shade : event.color, 0.6 + variant, [[point.x, point.y + distance], [Math.max(0, point.x - tail), point.y + distance * 0.84]]);
    }
  }
  context.restore();
}

function contactLight(context, contact, event, radius) {
  const x = contact.point.x - event.x, y = contact.point.y - event.y;
  context.fillStyle = contact.material === 'metal' ? '#DAF5FF' : contact.material === 'stone' ? '#FFDAB5' : event.coreColor ?? white;
  context.beginPath();
  context.arc(x, y, radius, 0, fullCircle);
  context.fill();
}

function beam(context, event, t, _plan, _points, blurCap) {
  const { from, to, blocked } = event.beam;
  const ends = [[from.x - event.x, from.y - event.y], [to.x - event.x, to.y - event.y]];
  const width = beamThickness(event, t);
  context.lineCap = 'round';
  const paintSegment = (from, to, thickness, start = 0, end = 1, core = thickness, minimumCore = 0.6) => {
    const path = [from, to].map(({ x, y }) => [x - event.x, y - event.y]);
    context.shadowColor = event.color;
    context.shadowBlur = canvasBlur(context, event.bloom ?? width * 2, blurCap);
    if (event.beamWidthCurve || event.beamTurbulence) {
      const profile = beamProfile(from, to, event, t, thickness, start, end);
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (!profile.length || !length) return;
      const nx = -(to.y - from.y) / length, ny = (to.x - from.x) / length;
      const edge = (direction) => profile.map(({ x, y, radius }) =>
        [x - event.x + nx * radius * direction, y - event.y + ny * radius * direction]);
      context.fillStyle = event.color;
      quad(context, edge(1).concat(edge(-1).reverse()));
    } else {
      stroke(context, event.color, Math.max(0.1, thickness), path);
    }
    context.shadowBlur = 0;
    stroke(context, event.coreColor ?? white, Math.max(minimumCore, core * 0.28), path);
  };
  if (event.beam.segments) {
    const lengthOf = ({ from, to }) => Math.hypot(to.x - from.x, to.y - from.y);
    const total = event.beam.segments.reduce((length, segment) => length + (segment.branch ? 0 : lengthOf(segment)), 0);
    let traveled = 0;
    for (const segment of event.beam.segments) {
      if (segment.branch) paintSegment(segment.from, segment.to, width * 0.52);
      else {
        const next = traveled + lengthOf(segment);
        paintSegment(segment.from, segment.to, width, total ? traveled / total : 0, total ? next / total : 1);
        traveled = next;
      }
    }
    for (const contact of event.beam.contacts) contactLight(context, contact, event, Math.max(1.3, width * 0.55));
    return;
  }
  paintSegment(from, to, width * (1 - t * 0.25), 0, 1, width, 0.7);
  if (blocked) {
    context.fillStyle = event.coreColor ?? white;
    context.beginPath();
    context.arc(ends[1][0], ends[1][1], Math.max(1.3, width * 0.55), 0, fullCircle);
    context.fill();
  }
}

function quad(context, points) {
  context.beginPath();
  points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
  context.closePath();
  context.fill();
}

function crystal(context, event, progress) {
  context.rotate((event.direction ?? 0) * radians);
  for (const { outline, face, edge, brightness } of crystalFacets(event, progress)) {
    const shine = event.coreColor ?? white;
    context.fillStyle = event.color;
    quad(context, outline);
    context.fillStyle = mixColor(event.color, shine, 0.12 + 0.68 * brightness);
    quad(context, face);
    stroke(context, shine, 0.7, edge);
  }
}

export function ribbonPoints(plan, event, time, anchors) {
  const spatial = spatialRibbonPoints(plan, event, time);
  if (spatial) return spatial;
  const joint = plan.joints?.get(event.anchor);
  const motion = joint && plan.motionByName.get(joint.motion);
  if (!motion && !event.trackedAttachment) return [];
  const edgeJoint = event.ribbonEdge && plan.joints?.get(event.ribbonEdge);
  const edgeMotion = edgeJoint && plan.motionByName.get(edgeJoint.motion);
  if (event.ribbonEdge && !edgeMotion) return [];
  const start = Math.max(event.time, time - (event.ribbonTime ?? 230), motion?.flightSpan?.start ?? 0, edgeMotion?.flightSpan?.start ?? 0);
  const end = Math.min(time, motion?.flightSpan?.end ?? time, edgeMotion?.flightSpan?.end ?? time);
  if (end <= start) return [];
  const count = event.ribbonSamples ?? 22;
  const resample = Boolean(event.ribbonResample || edgeMotion);
  const sampleCount = event.ribbonSpacing && resample ? Math.min(256, count * 4) : count;
  const samples = Array.from({ length: sampleCount }, (_, index) => {
    const sample = start + (end - start) * index / (sampleCount - 1);
    const point = event.trackedAttachment ? attachmentAt(plan, event.anchor, event.anchorTo, sample, anchors)
      : motionPoint(motion, sample, joint, anchors);
    if (!point) return undefined;
    if (edgeMotion) point.edge = motionPoint(edgeMotion, sample, edgeJoint, anchors);
    if (event.ribbonScroll != null) point.sampleTime = sample;
    return point;
  }).filter(Boolean);
  const points = samples.filter((point, index) => {
    const previous = samples[index - 1];
    return !previous || point.x !== previous.x || point.y !== previous.y ||
      point.edge?.x !== previous.edge?.x || point.edge?.y !== previous.edge?.y;
  });
  if (event.ribbonBreak) {
    for (let index = points.length - 2; index > 0; index--) {
      const [before, at, after] = points.slice(index - 1, index + 2);
      const ax = at.x - before.x, ay = at.y - before.y, bx = after.x - at.x, by = after.y - at.y;
      const denom = Math.hypot(ax, ay) * Math.hypot(bx, by);
      if (denom && (ax * bx + ay * by) / denom < Math.cos(event.ribbonBreak * radians)) {
        points.splice(0, index);
        break;
      }
    }
  }
  if (!event.ribbonSpacing || points.length < 2) return points;
  const distance = (a, b) => Math.max(Math.hypot(a.x - b.x, a.y - b.y),
    a.edge ? Math.hypot(a.edge.x - b.edge.x, a.edge.y - b.edge.y) : 0);
  const interpolate = (a, b, ratio) => ({ x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio,
    ...(a.sampleTime != null && { sampleTime: a.sampleTime + (b.sampleTime - a.sampleTime) * ratio }),
    ...(a.edge && { edge: { x: a.edge.x + (b.edge.x - a.edge.x) * ratio, y: a.edge.y + (b.edge.y - a.edge.y) * ratio } }) });
  const lengths = points.slice(1).map((point, index) => distance(point, points[index]));
  const spacing = resample ? Math.max(event.ribbonSpacing, lengths.reduce((sum, length) => sum + length, 0) / (count - 1))
    : event.ribbonSpacing;
  const sampled = [points.at(-1)];
  let until = spacing;
  for (let index = points.length - 1; index > 0 && sampled.length < count; index--) {
    const from = points[index], to = points[index - 1];
    const length = lengths[index - 1];
    while (until <= length && sampled.length < count && length > 0) {
      sampled.push(interpolate(from, to, until / length));
      until += spacing;
    }
    until -= length;
  }
  if (resample && sampled.length < count && distance(sampled.at(-1), points[0]) > 1e-6) sampled.push(points[0]);
  return sampled.reverse();
}

export function ribbonTextureOffset(plan, event, start, age, anchors) {
  if (event.ribbonScroll == null || start == null) return undefined;
  const joint = plan.joints?.get(event.anchor);
  const edge = plan.joints?.get(event.ribbonEdge);
  const pointAt = (time) => event.trackedAttachment ? attachmentAt(plan, event.anchor, event.anchorTo, time, anchors)
    : motionPoint(plan.motionByName.get(joint.motion), time, joint, anchors);
  const edgeAt = (time) => edge && motionPoint(plan.motionByName.get(edge.motion), time, edge, anchors);
  const base = event.time;
  const steps = Math.min(256, Math.max(1, Math.ceil((start - base) / 8)));
  const length = (a, b) => a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  let distance = 0, previous = pointAt(base), previousEdge = edgeAt(base);
  for (let index = 1; index <= steps; index++) {
    const time = base + (start - base) * index / steps;
    const next = pointAt(time), nextEdge = edgeAt(time);
    distance += Math.max(length(previous, next), length(previousEdge, nextEdge));
    previous = next;
    previousEdge = nextEdge;
  }
  return distance - (event.ribbonScroll ?? 0) * age / 1000;
}

function ribbon(context, event, plan, time, age, anchors, limited, blurCap, viewport) {
  const points = limited?.points ?? ribbonPoints(plan, event, time, anchors);
  const scale = placementScale(points.at(-1)?.span ?? event.startSpan, event.anchorSpan);
  const tail = (event.tailWidth ?? 0) * scale;
  const head = (event.trailWidth ?? event.thickness ?? event.size) * scale;
  const opacity = valueAt(event, 'opacity', age, event.opacity) * (limited?.scale ?? 1);
  if (event.ribbonStyle === 'thin') {
    context.globalAlpha = opacity;
    if (points.length > 1) stroke(context, event.color, Math.max(0.8, head * 0.18), points.map(({ x, y }) => [x, y]));
    return;
  }
  if (event.ribbonStyle === 'echo') {
    for (const [index, point] of points.entries()) {
      const ratio = (index + 1) / points.length;
      context.globalAlpha = opacity * ratio ** 2 * 0.65;
      context.fillStyle = mixColor(event.tailColor ?? event.color, event.color, ratio);
      const radius = Math.max(0.6, (tail + (head - tail) * ratio) * 0.5);
      context.beginPath();
      context.ellipse(point.x, point.y, radius, radius * 0.68, 0, 0, fullCircle);
      context.fill();
    }
    return;
  }
  const repeat = event.ribbonRepeat;
  const faces = ribbonMesh(points, tail, head, {
    join: event.ribbonJoin, repeat, headCap: event.ribbonHeadCap, tailCap: event.ribbonTailCap,
    widthCurve: event.ribbonWidthCurve, roll: event.ribbonRoll,
    offset: repeat && (points[0]?.textureDistance != null ? -(event.ribbonScroll ?? 0) * age / 1000
      : ribbonTextureOffset(plan, event, points[0]?.sampleTime, age, anchors)),
  });
  if (event.ribbonStyle === 'energy') {
    context.shadowColor = event.color;
    context.shadowBlur = canvasBlur(context, event.bloom ?? 10, blurCap);
  }
  for (const face of faces) {
    const { t, uv } = face;
    const base = mixColor(event.tailColor ?? event.color, event.color, t);
    const u = (uv[0][0] + uv[1][0]) / 2;
    const highlight = repeat && u - Math.floor(u) < 1 / 3;
    context.fillStyle = highlight ? mixColor(base, event.coreColor ?? white, .43) : base;
    context.globalAlpha = opacity * (0.07 + 0.93 * t);
    if (face.depth != null) {
      context.save();
      clipDepthActors(context, plan, { source: { depth: face.depth } }, viewport);
    }
    quad(context, face.points);
    if (face.depth != null) context.restore();
  }
}

export function ribbonLightBudget(drawables, plan, time, anchors) {
  const groups = new Map();
  const result = new Map();
  for (const { event, age } of drawables) {
    if (event?.visual !== 'ribbon' || !event.ribbonGroup) continue;
    const points = ribbonPoints(plan, event, time, anchors);
    if (points.length < 2) continue;
    const pad = Math.max(event.trailWidth ?? event.thickness ?? event.size, event.tailWidth ?? 0) / 2;
    const vertices = points.flatMap((point) => point.edge ? [point, point.edge] : [point]);
    const x = vertices.map((point) => point.x), y = vertices.map((point) => point.y);
    const bounds = [Math.min(...x) - pad, Math.min(...y) - pad, Math.max(...x) + pad, Math.max(...y) + pad];
    const members = groups.get(event.ribbonGroup) ?? [];
    members.push({ event, points, bounds, opacity: valueAt(event, 'opacity', age, event.opacity) });
    groups.set(event.ribbonGroup, members);
  }
  for (const members of groups.values()) {
    const limit = Math.min(...members.map(({ event }) => (event.ribbonLightLimit ?? 100) / 100));
    for (const { event, points, bounds: [left, top, right, bottom] } of members) {
      const total = members.reduce((level, { bounds, opacity }) => left <= bounds[2] && top <= bounds[3] &&
        right >= bounds[0] && bottom >= bounds[1] ? level + opacity : level, 0);
      result.set(event, { points, scale: total > limit ? limit / total : 1 });
    }
  }
  return result;
}

const painters = { ring, flash, glow, particles, trail, tracer, arc, bolt, beam, rain, veil, flame, crystal, decal: paintDecal, light: paintLight };

function paintBillboard(context, event, board) {
  const { size, color, coreColor } = event;
  const faceColor = (index) => mixColor(color, coreColor ?? white, 0.16 + (index * 7 % 11) / 20);
  const extent = Math.max(0.34, 1 - board.blend * 0.6) * size * 0.82;
  if (event.billboardSides === 3) {
    context.fillStyle = faceColor(board.face);
    quad(context, [[-extent, size * 0.6], [size * 0.1, -size], [extent, size * 0.57]]);
    context.fillStyle = faceColor(board.next);
    quad(context, [[0, size * 0.2], [size * 0.1, -size], [extent, size * 0.57]]);
    return;
  }
  context.fillStyle = faceColor(board.face);
  quad(context, [[-extent, -size * 0.63], [extent * 0.8, -size * 0.38], [extent * 0.77, size * 0.57], [-extent, size * 0.44]]);
  context.fillStyle = faceColor(board.next);
  quad(context, [[extent * 0.8, -size * 0.38], [size, -size * 0.55], [size, size * 0.41], [extent * 0.77, size * 0.57]]);
  stroke(context, coreColor ?? white, 0.9, [[extent * 0.8, -size * 0.38], [extent * 0.77, size * 0.57]]);
}

function traceDepthActor(context, { x, y, width, height, hull }) {
  if (!hull) return context.rect(x, y, width, height);
  hull.forEach(([u, v], index) => index ? context.lineTo(x + u * width, y + v * height) : context.moveTo(x + u * width, y + v * height));
  context.closePath();
}

function clipDepthActors(context, plan, placement, viewport) {
  for (const actor of spatialOccluders(plan, placement)) {
    if (actor.silhouette) continue;
    context.beginPath();
    context.rect(viewport.x, viewport.y, viewport.width, viewport.height);
    traceDepthActor(context, actor);
    context.clip('evenodd');
  }
}

function paintDepthFog(context, plan, event, placement, age) {
  const radius = event.size * placement.scale;
  const opacity = valueAt(event, 'opacity', age, event.opacity);
  context.save();
  context.translate(placement.x, placement.y);
  context.scale(1, 0.48);
  light(context, event.color, radius, opacity);
  context.restore();
  context.save();
  context.globalAlpha = opacity;
  context.lineWidth = 1.1;
  for (const actor of spatialOccluders(plan)) {
    const center = actor.x + actor.width / 2;
    if (!actor.silhouette || actor.depth <= placement.source.depth || Math.abs(center - placement.x) > radius) continue;
    context.strokeStyle = actor.outline;
    context.beginPath();
    traceDepthActor(context, actor);
    context.stroke();
  }
  context.restore();
}

function paintLight(context, { size, color, bloom, lightIntensity, lightAngle, direction }) {
  const amount = (lightIntensity ?? bloom ?? 90) / 100;
  if (lightAngle && amount) {
    const angle = (direction ?? 0) * radians, half = lightAngle / 2 * radians;
    context.beginPath();
    context.moveTo(0, 0);
    context.arc(0, 0, size, angle - half, angle + half);
    context.closePath();
    context.clip();
  }
  context.save();
  light(context, color, size, Math.min(1, amount));
  context.restore();
  if (amount > 1) light(context, color, size, amount - 1);
}

function visibleCel(asset, event, age, poseFrame, duration = event.activeFor ?? event.lifetime) {
  if (!asset) return undefined;
  const clip = event.playback && event.playback !== 'inherit' ? { ...asset.clip, playback: event.playback } : asset.clip;
  return poseFrame ? clip.frames[poseFrame - 1] : spriteFrameAt(clip, age, duration);
}

const tintSurfaces = new WeakMap();

function tintSprite(context, image, frame, tint, wash, padding) {
  let surface = tintSurfaces.get(context);
  if (!surface) {
    surface = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
    tintSurfaces.set(context, surface);
  }
  const { x, y, width, height } = frame;
  const fullWidth = width + 2 * padding, fullHeight = height + 2 * padding;
  if (surface.width !== fullWidth) surface.width = fullWidth;
  if (surface.height !== fullHeight) surface.height = fullHeight;
  const paint = surface.getContext('2d');
  paint.globalCompositeOperation = 'source-over';
  paint.clearRect(0, 0, fullWidth, fullHeight);
  if (padding) {
    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * fullCircle;
      paint.drawImage(image, x, y, width, height, padding + Math.round(Math.cos(angle) * padding),
        padding + Math.round(Math.sin(angle) * padding), width, height);
    }
  } else paint.drawImage(image, x, y, width, height, 0, 0, width, height);
  paint.globalCompositeOperation = 'source-in';
  paint.fillStyle = tint;
  if (wash?.kind === 'sweep') {
    const [px, py] = frame.pivot;
    const gradient = paint.createRadialGradient(px, py, 0, px, py, Math.hypot(width, height) * (0.12 + wash.progress * 0.82));
    gradient.addColorStop(0, tint);
    gradient.addColorStop(0.72, tint);
    gradient.addColorStop(1, tint + '00');
    paint.fillStyle = gradient;
  }
  paint.fillRect(0, 0, fullWidth, fullHeight);
  if (padding) {
    paint.globalCompositeOperation = 'destination-out';
    paint.drawImage(image, x, y, width, height, padding, padding, width, height);
  }
  return surface;
}

function drawSprite(context, asset, event, frame, tint, wash) {
  if (!frame) return;
  const { page, width, height, pivot } = frame;
  const scale = event.size / asset.extent;
  if (event.direction) context.rotate(event.direction * radians);
  if (frame.flipX) context.scale(-1, 1);
  context.imageSmoothingEnabled = false;
  const padding = wash?.kind === 'rim' ? Math.min(24, Math.max(1, Math.round(wash.width / scale))) : 0;
  const picture = tint ? { image: tintSprite(context, asset.images[page], frame, tint, wash, padding), x: 0, y: 0 }
    : spritePicture(asset.images[page], frame);
  const span = width + padding * 2, depth = height + padding * 2;
  context.drawImage(picture.image, picture.x, picture.y, span, depth,
    -(pivot[0] + padding) * scale, -(pivot[1] + padding) * scale, span * scale, depth * scale);
}

function drawLetters(context, event, age, atlas) {
  const symbols = Array.from(event.text);
  const order = Array.from(event.glyphOrder ?? '');
  const gap = event.glyphSpacing ?? event.size * .7;
  const random = seededRandom(event.seed);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = 'bold ' + event.size + 'px monospace';
  context.fillStyle = event.color;
  context.strokeStyle = event.coreColor ?? '#161729';
  context.lineWidth = Math.max(1, event.thickness ?? event.size / 12);
  for (const [index, symbol] of symbols.entries()) {
    const t = Math.min(1, Math.max(0, age / event.lifetime - index * .018));
    const x = (index - (symbols.length - 1) / 2) * gap;
    const seed = random() - .5;
    if (symbol === ' ') continue;
    const direction = event.glyphMotion ?? 'rise';
    const dy = direction === 'bounce' ? -Math.abs(Math.sin(t * Math.PI * 2.5)) * (1 - t) * event.size : -t * event.size;
    context.save();
    context.translate(x + (direction === 'scatter' ? seed * t * event.size * 3 : 0), dy);
    if (direction === 'scatter') context.rotate(t * seed * 1.5);
    if (atlas) drawSprite(context, atlas, event, atlas.clip.frames[order.indexOf(symbol)], event.color);
    else {
      context.strokeText(symbol, 0, 0);
      context.fillText(symbol, 0, 0);
    }
    context.restore();
  }
}

function motionDrawable(motion, time, sprites) {
  if (motion.hidden || motion.visible === false) return undefined;
  const local = activeMotionTime(motion, time);
  if (local === undefined) return undefined;
  const pose = motionPoseAt(motion, time, local);
  const sprite = motion.sprite && sprites?.get(motion.sprite);
  const age = sprite && Math.max(0, clockElapsed(motion.clock, motion.poses[0].time, local));
  const frame = sprite && (motion.clip ? motionFrameAt(motion, local, pose) : visibleCel(sprite, motion, age, pose.frame));
  return { motion, pose, sprite, frame, time, local, layer: (motion.layer ?? 0) + (pose.layer ?? 0) + (frame?.layer ?? 0) };
}

function drawMotion(context, { motion, pose, sprite, frame, time, local }, anchors, { tint, smear, wash, scaleFactor = 1 } = {}) {
  const world = worldMotionPose(motion, time, local, anchors, pose);
  context.save();
  context.translate(world.x, world.y);
  if (smear) {
    context.rotate(smear.angle);
    context.scale(smear.scale, 1);
    context.rotate(-smear.angle);
  }
  context.rotate(world.angle * radians);
  const scale = world.scale * scaleFactor;
  context.scale((world.flip !== Boolean(motion.preMirrored) ? -1 : 1) * scale, scale);
  if (motion.sprite) {
    drawSprite(context, sprite, motion, frame, tint ?? motion.tint, wash);
  } else if (motion.upperArm || motion.reachTo) {
    context.strokeStyle = tint ?? motion.color;
    context.lineCap = 'round';
    context.lineWidth = motion.size;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(motion.upperArm ?? motion.boneLength ?? motion.size, 0);
    context.stroke();
  } else {
    const length = motion.size;
    if (wash?.kind === 'sweep') {
      context.beginPath();
      context.arc(0, 0, length * (0.10 + wash.progress * 0.70), 0, fullCircle);
      context.clip();
    }
    context.strokeStyle = tint ?? '#102326';
    context.lineWidth = length * 0.13;
    context.fillStyle = tint ?? motion.color;
    context.beginPath();
    context.moveTo(-length * 0.52, -length * 0.16);
    context.lineTo(-length * 0.24, -length * 0.46);
    context.lineTo(length * 0.35, -length * 0.42);
    context.lineTo(length * 0.56, -length * 0.05);
    context.lineTo(length * 0.2, length * 0.34);
    context.lineTo(-length * 0.42, length * 0.31);
    context.closePath();
    if (wash?.kind !== 'rim') context.fill();
    else context.lineWidth = wash.width;
    context.stroke();
    if (wash?.kind === 'rim') { context.restore(); return; }
    context.fillStyle = tint ?? '#15353b';
    context.fillRect(-length * 0.21, -length * 0.12, length * 0.59, length * 0.21);
    context.fillStyle = tint ?? '#fff4c9';
    context.fillRect(length * 0.07, -length * 0.07, length * 0.23, length * 0.08);
  }
  context.restore();
}

export function smearAt(motion, time, event) {
  if (!motion) return undefined;
  const now = activeMotionTime(motion, time);
  const earlier = Math.max(0, time - (event.smearWindow ?? 25));
  const previous = activeMotionTime(motion, earlier);
  if (now === undefined || previous === undefined || previous >= now) return undefined;
  const start = motionPoseAt(motion, earlier, previous);
  const end = motionPoseAt(motion, time, now);
  const x = end.x - start.x;
  const y = end.y - start.y;
  const length = Math.hypot(x, y);
  if (length < 0.1 || length * 1000 / (time - earlier) < (event.smearMinSpeed ?? 0)) return undefined;
  return { angle: Math.atan2(y, x), scale: 1 + Math.min(1, length / motion.size) * ((event.smearStretch ?? 200) / 100 - 1) };
}

function parallaxOffset(plan, view, parallax) {
  const depth = parallax / 100;
  const scale = Math.max(0.05, 1 + (view.scale - 1) * depth) / view.scale;
  return { scale, x: plan.width / 2 * (1 - scale) + view.x * (1 - scale * depth),
    y: plan.height / 2 * (1 - scale) + view.y * (1 - scale * depth) };
}

export function projectWorldView(context, plan, view) {
  context.translate(plan.width / 2, plan.height / 2);
  if (view.angle) context.rotate(view.angle * radians);
  context.scale(view.scale, view.scale);
  context.translate(-plan.width / 2 - view.x, -plan.height / 2 - view.y);
}

function clipForeground(context, plan, layer, view, viewport) {
  for (const { x, y, width, height, layer: depth = 1, parallax = 100 } of plan.occluders ?? []) {
    if (depth <= layer) continue;
    const offset = view && parallax !== 100 ? parallaxOffset(plan, view, parallax) : { x: 0, y: 0, scale: 1 };
    // Clamp the hole to the enclosing viewport before taking the even-odd difference.
    const left = Math.max(viewport.x, offset.x + x * offset.scale);
    const top = Math.max(viewport.y, offset.y + y * offset.scale);
    const right = Math.min(viewport.x + viewport.width, offset.x + (x + width) * offset.scale);
    const bottom = Math.min(viewport.y + viewport.height, offset.y + (y + height) * offset.scale);
    if (left >= right || top >= bottom) continue;
    context.beginPath();
    context.rect(viewport.x, viewport.y, viewport.width, viewport.height);
    context.rect(left, top, right - left, bottom - top);
    context.clip('evenodd');
  }
}

function traceAreaShape(context, shape) {
  const { x, y, radius, innerRadius = 0, points } = shape;
  if (points) {
    for (const [index, point] of points.entries()) index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y);
    context.closePath();
  } else if (radius && shape.type === 'sector') {
    const left = (shape.direction - shape.angle / 2) * radians, right = (shape.direction + shape.angle / 2) * radians;
    context.moveTo(x + radius * Math.cos(left), y + radius * Math.sin(left));
    context.arc(x, y, radius, left, right);
    if (innerRadius) context.arc(x, y, innerRadius, right, left, true);
    else context.lineTo(x, y);
    context.closePath();
  } else if (radius) {
    context.moveTo(x + radius, y);
    context.arc(x, y, radius, 0, fullCircle);
    if (innerRadius) {
      context.moveTo(x + innerRadius, y);
      context.arc(x, y, innerRadius, 0, -fullCircle, true);
    }
  } else context.rect(x, y, shape.width, shape.height);
}

function clipCueAreas(context, plan, event, areas = plan.areaShapes) {
  if (!event.clipArea) return;
  const add = (shapes) => {
    context.beginPath();
    for (const shape of shapes) traceAreaShape(context, shape);
    context.clip();
  };
  if (event.domain) add(areas?.[event.domain] ?? []);
  if (event.fieldVisualArea) add(areas?.[event.fieldVisualArea] ?? []);
  if (event.areaInclude) add(event.areaInclude.flatMap((name) => areas?.[name] ?? []));
  const domain = event.domain && plan.domainTimeline?.domains[event.domain];
  const overrides = domain && Object.entries(plan.domainTimeline.domains)
    .filter(([, other]) => other.priority > domain.priority && other.blend === 'replace')
    .map(([name]) => name);
  for (const name of [...(event.areaExclude ?? []), ...(overrides || [])]) for (const shape of areas?.[name] ?? []) {
    context.beginPath();
    context.rect(-1e6, -1e6, 2e6, 2e6);
    traceAreaShape(context, shape);
    context.clip('evenodd');
  }
  const runs = plan.areaMasks?.[event.clipMask];
  if (!runs) return;
  const subtract = event.stencilMode === 'exclude';
  const center = plan.areaAnchors?.[event.anchor] ?? (event.anchor === 'impact' ? plan.areaImpact ?? plan.areaOrigin : plan.areaOrigin);
  const width = event.areaWidth ?? event.spread * 2, height = event.areaHeight ?? event.spread * 2;
  const angle = event.direction * radians;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  context.beginPath();
  if (subtract) context.rect(-1e6, -1e6, 2e6, 2e6);
  for (const run of runs) {
    const left = (run.x - 0.5) * width, top = (run.y - 0.5) * height;
    const right = left + run.width * width, bottom = top + run.height * height;
    context.moveTo(center.x + left * cos - top * sin, center.y + left * sin + top * cos);
    context.lineTo(center.x + right * cos - top * sin, center.y + right * sin + top * cos);
    context.lineTo(center.x + right * cos - bottom * sin, center.y + right * sin + bottom * cos);
    context.lineTo(center.x + left * cos - bottom * sin, center.y + left * sin + bottom * cos);
    context.closePath();
  }
  context.clip(subtract ? 'evenodd' : 'nonzero');
}

function drawAreaGuides(context, plan, milliseconds, areas = plan.areaShapes) {
  const active = (plan.areaPhases ?? []).filter(({ start, end }) => milliseconds >= start && milliseconds < end);
  context.save();
  context.lineWidth = 1;
  context.font = '8px system-ui';
  for (const [field, color, dashed] of [['visualArea', '#A8C6FF', [4, 3]], ['damageArea', '#FF997A', []]]) {
    const names = new Set(active.flatMap((phase) => phase[field] ? [phase[field]] : []));
    context.strokeStyle = context.fillStyle = color;
    context.setLineDash(dashed);
    for (const name of names) for (const shape of areas?.[name] ?? []) {
      const { x, y, radius, points } = shape;
      context.beginPath();
      traceAreaShape(context, shape);
      context.stroke();
      context.fillText(name, points?.[0]?.x ?? x - (radius ?? 0), (points?.[0]?.y ?? y) - 4);
    }
  }
  context.strokeStyle = context.fillStyle = '#A8C6FF';
  context.setLineDash([3, 3]);
  for (const name of Object.keys(plan.domainTimeline?.domains ?? {})) {
    context.beginPath();
    for (const shape of areas?.[name] ?? []) traceAreaShape(context, shape);
    context.stroke();
  }
  context.restore();
}

export function gradeFilters(drawables) {
  const groups = new Map();
  for (const { event, age } of drawables) {
    if (event.visual !== 'grade') continue;
    const scope = event.gradeScope ?? 'effect';
    if (!groups.has(scope)) groups.set(scope, []);
    const opacity = valueAt(event, 'opacity', age, event.opacity);
    const hue = (event.gradeHue ?? 0) * opacity;
    const saturation = 100 + ((event.gradeSaturation ?? 100) - 100) * opacity;
    const brightness = 100 + ((event.gradeBrightness ?? 100) - 100) * opacity;
    groups.get(scope).push(`hue-rotate(${hue}deg) saturate(${saturation}%) brightness(${brightness}%)`);
  }
  return Object.fromEntries([...groups].map(([scope, filters]) => [scope, filters.join(' ')]));
}

export function drawCueEffects(canvas, plan, milliseconds, {
  transparent = false, anchors, sprites, camera, shake = true, flashStrength = 1, showZones = false, showAreas = false,
  view, onlyVisual, projectView = false, profile, visibility,
  countParticles, bakeCamera = false, drawCast, drawHUD,
} = {}) {
  const context = canvas.getContext('2d');
  context.save();
  context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
  if (transparent) context.clearRect(0, 0, plan.width, plan.height);
  if (plan.interruption && milliseconds >= plan.interruption.at) {
    context.restore();
    return { active: 0, total: 0 };
  }
  const baked = bakeCamera ? cameraAt(plan, milliseconds, { aspect: canvas.width / canvas.height }) : undefined;
  if (baked) {
    view = { x: baked.x, y: baked.y, scale: baked.scale / 100, angle: baked.angle };
    projectView = true;
  }
  const viewport = { x: 0, y: 0, width: plan.width, height: plan.height };
  if (projectView && view) {
    projectWorldView(context, plan, view);
    viewport.width /= view.scale;
    viewport.height /= view.scale;
    viewport.x = view.x + (plan.width - viewport.width) / 2;
    viewport.y = view.y + (plan.height - viewport.height) / 2;
    if (view.angle) {
      const cosine = Math.abs(Math.cos(view.angle * radians)), sine = Math.abs(Math.sin(view.angle * radians));
      const width = viewport.width * cosine + viewport.height * sine;
      const height = viewport.width * sine + viewport.height * cosine;
      viewport.x -= (width - viewport.width) / 2;
      viewport.y -= (height - viewport.height) / 2;
      viewport.width = width;
      viewport.height = height;
    }
    camera ??= { x: view.x + plan.width / 2, y: view.y + plan.height / 2 };
  }
  const impact = impactAt(plan, milliseconds);
  const cullingViewport = profile && shake && !transparent
    ? { ...viewport, x: viewport.x - impact.offsetX * shake, y: viewport.y - impact.offsetY * shake } : viewport;
  const stats = visibility ?? visibilityAt(plan, impact.time, camera, milliseconds, onlyVisual,
    { profile, viewport: cullingViewport, countParticles });
  const grades = gradeFilters(stats.visible);
  if (!transparent && grades.background) {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'copy';
    context.filter = grades.background;
    context.drawImage(canvas, 0, 0);
    context.restore();
  }
  if (!transparent) focusBackdrop(context, canvas, plan, baked ?? view?.lens);
  if (plan.flashLimit !== undefined) {
    const total = stats.visible.reduce((sum, { event, age }) => !['flash', 'hitwash'].includes(event.visual) ? sum
      : sum + hitEnvelope(event, age) * (event.curves?.opacity || event.opacityCurve
        ? valueAt(event, 'opacity', age) : event.opacity * (1 - age / event.lifetime) ** 0.8), 0);
    if (total > plan.flashLimit) flashStrength = Math.min(flashStrength, plan.flashLimit / total);
  }
  const blurCap = renderBlurCap(profile);
  if (shake && (!transparent || bakeCamera) && (impact.offsetX || impact.offsetY)) context.translate(impact.offsetX * shake, impact.offsetY * shake);
  const motionTime = impact.motionTime ?? impact.time;
  const domains = plan.domainTimeline?.domains;
  const domainAreas = (view) => !domains ? plan.areaShapes : {
    ...plan.areaShapes, ...Object.fromEntries(Object.entries(domains)
      .map(([name, domain]) => [name, domainShapesAt(domain, motionTime, plan.domainScene, view)])),
  };
  const worldAreas = domainAreas(viewport);
  const screenAreas = domains ? domainAreas(undefined) : worldAreas;
  let precipitation = 0;
  const drawables = (plan.motions ?? []).map((motion) => motionDrawable(motion, motionTime, sprites)).filter(Boolean);
  for (const item of stats.visible) {
    const { event, age } = item;
    const sprite = event.visual === 'sprite' ? sprites?.get(event.sprite) : undefined;
    const frame = visibleCel(sprite, event, item.spriteAge ?? age, undefined, item.spriteDuration);
    const spatial = event.space !== 'screen' ? spatialPlacement(plan, event, age, motionTime) : undefined;
    drawables.push({ ...item, sprite, frame, spatial, layer: (event.layer ?? (event.lightRole === 'background' ? -8 : 0)) + (frame?.layer ?? 0) });
  }
  if (drawables.some(({ layer, spatial }) => layer !== 0 || spatial)) {
    drawables.sort((a, b) => a.layer - b.layer || (b.spatial?.source.depth ?? 0) - (a.spatial?.source.depth ?? 0));
  }
  const ribbonLimits = ribbonLightBudget(drawables, plan, motionTime, anchors);
  const screenLayers = [];
  const overlays = [];
  const hudFilters = [];
  let cast = drawCast;
  const compositeCast = () => {
    context.save();
    if (grades.character) context.filter = grades.character;
    clipForeground(context, plan, 0, view, viewport);
    cast(context);
    context.restore();
    cast = undefined;
  };
  for (const drawable of drawables) {
    const { motion, event, age, layer, particlePoints, sprite, frame, spatial } = drawable;
    if (cast && layer > 0) compositeCast();
    if (event?.visual === 'grade') continue;
    if (grades.effect || grades.character) context.filter = (motion ? grades.character : grades.effect) ?? 'none';
    if (event?.visual === 'depthFog' && spatial) {
      paintDepthFog(context, plan, event, spatial, age);
      continue;
    }
    if (motion) {
      context.save();
      clipForeground(context, plan, layer, view, viewport);
      drawMotion(context, drawable, anchors);
      context.restore();
      continue;
    }
    const domain = event.domain && domains?.[event.domain];
    const screenDomain = domain?.space === 'screen';
    const areas = screenDomain ? screenAreas : worldAreas;
    if (event.visual === 'boundary') {
      context.save();
      if (screenDomain) context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
      if (event.offsetX || event.offsetY) context.translate(event.x - event.anchorX, event.y - event.anchorY);
      context.strokeStyle = valueAt(event, 'color', age, event.color);
      context.lineWidth = event.thickness ?? 2;
      context.lineCap = 'round';
      const progress = age / event.lifetime;
      const coverage = event.boundaryBreak ? progress : Math.min(1, age / (event.boundaryDrawTime ?? event.lifetime));
      context.globalAlpha = valueAt(event, 'opacity', age, event.opacity) * (event.boundaryBreak ? 1 - progress : 1);
      for (const shape of areas?.[event.domain] ?? []) for (const segment of boundarySegments(shape, coverage, {
        reverse: event.boundaryDirection === 'counterclockwise', fracture: (event.boundaryBreak ?? 0) / 100, direction: event.direction,
      })) stroke(context, context.strokeStyle, context.lineWidth, segment.map(({ x, y }) => [x, y]));
      context.restore();
      continue;
    }
    if (event.visual === 'hitwash') {
      const track = plan.motionByName?.get(event.motion);
      const actor = track && motionDrawable(track, motionTime, sprites);
      if (!actor) continue;
      const kind = flashStrength === 0 && event.flashFallback === 'outline' ? 'rim' : event.washKind ?? 'solid';
      const strength = kind === 'rim' ? Math.max(0.25, flashStrength) : flashStrength;
      if (!strength) continue;
      const progress = age / event.lifetime;
      context.save();
      clipForeground(context, plan, layer, view, viewport);
      clipCueAreas(context, plan, event, areas);
      context.globalCompositeOperation = blendModes[event.blend] ?? 'source-over';
      context.globalAlpha = valueAt(event, 'opacity', age) * strength * hitEnvelope(event, age) * (1 - progress) ** 0.6;
      drawMotion(context, actor, anchors, { tint: valueAt(event, 'color', age),
        wash: { kind, width: event.washWidth ?? 2, progress } });
      context.restore();
      continue;
    }
    if (event.visual === 'screen') {
      const elapsed = age;
      if (elapsed >= event.lifetime) continue;
      const raw = valueAt(event, 'direction', elapsed) + (event.facingOffset ?? 0);
      const direction = event.screenKind === 'speedlines' ? screenFlowAngle(plan, milliseconds, raw, event.screenMotion) : raw;
      const flash = ['invert', 'monochrome'].includes(event.screenKind) ? flashStrength : 1;
      const opacity = valueAt(event, 'opacity', elapsed) * (event.screenWall ? 1 : 1 - elapsed / event.lifetime) * flash;
      const appearance = { ...event, direction, color: valueAt(event, 'color', elapsed), size: valueAt(event, 'size', elapsed) };
      if (event.screenScope === 'hud') {
        const filter = screenFilter(event.screenKind, opacity * (event.screenAmount ?? 65) / 100);
        if (filter) hudFilters.push(filter);
      } else if (event.screenScope === 'all') overlays.push({ appearance, elapsed, opacity });
      else if (event.screenScope === 'scene') screenLayers.push({ appearance, elapsed, opacity });
      else paintScreenFeedback(context, canvas, plan, appearance, elapsed, opacity);
      continue;
    }
    if (event.visual === 'afterimage') {
      const motion = plan.motionByName?.get(event.motion);
      if (!motion) continue;
      const opacity = valueAt(event, 'opacity', age, event.opacity);
      context.save();
      clipForeground(context, plan, layer, view, viewport);
      clipCueAreas(context, plan, event, areas);
      context.globalCompositeOperation = blendModes[event.blend] ?? 'source-over';
      if (event.echoSpace === 'screen' && view) {
        const { x, y, scale } = parallaxOffset(plan, view, 0);
        context.translate(x, y);
        context.scale(scale, scale);
      }
      if (customAfterimage(event)) {
        for (const { time, alpha, progress } of afterimagesAt(plan, event, motion, milliseconds)) {
          const echo = motionDrawable(motion, time, sprites);
          if (!echo) continue;
          context.globalAlpha = opacity * alpha;
          const tint = event.echoEndTint
            ? mixColor(event.echoTint ?? motion.tint ?? motion.color, event.echoEndTint, progress) : event.echoTint;
          const scaleFactor = 1 + ((event.echoEndScale ?? 100) / 100 - 1) * progress;
          drawMotion(context, echo, anchors, { tint, scaleFactor });
        }
      } else {
        for (let i = event.echoCount; i > 0; i--) {
          const time = motionTime - event.echoGap * i;
          const echo = time >= 0 && motionDrawable(motion, time, sprites);
          if (!echo) continue;
          context.globalAlpha = opacity * (1 - age / event.lifetime) * (1 - i / (event.echoCount + 1));
          drawMotion(context, echo, anchors);
        }
      }
      context.restore();
      continue;
    }
    if (event.visual === 'smear') {
      const motion = plan.motionByName?.get(event.motion);
      const actor = motion && motionDrawable(motion, motionTime, sprites);
      if (!actor) continue;
      const smear = smearAt(motion, motionTime, event);
      if (!smear) continue;
      context.save();
      clipForeground(context, plan, layer, view, viewport);
      clipCueAreas(context, plan, event, areas);
      context.globalCompositeOperation = blendModes[event.blend] ?? 'source-over';
      context.globalAlpha = valueAt(event, 'opacity', age, event.opacity) * (1 - age / event.lifetime);
      drawMotion(context, actor, anchors, { smear });
      context.restore();
      continue;
    }
    if (event.visual === 'ribbon') {
      context.save();
      clipForeground(context, plan, layer, view, viewport);
      clipCueAreas(context, plan, event, areas);
      context.globalCompositeOperation = blendModes[event.blend] ?? 'source-over';
      ribbon(context, event, plan, motionTime, age, anchors, ribbonLimits.get(event), blurCap, viewport);
      context.restore();
      continue;
    }
    const paint = painters[event.visual];
    if (!paint && !frame && !['weather', 'letters', 'billboard'].includes(event.visual)) continue;
    if (event.visual === 'flash' && !flashStrength && event.flashFallback !== 'outline') continue;
    const t = age / event.lifetime;
    context.save();
    if (event.space === 'screen' || screenDomain) context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
    else clipForeground(context, plan, layer, view, viewport);
    if (spatial) clipDepthActors(context, plan, spatial, viewport);
    clipCueAreas(context, plan, event, areas);
    if (view && event.parallax != null && event.parallax !== 100) {
      const { x, y, scale } = parallaxOffset(plan, view, event.parallax);
      context.translate(x, y);
      context.scale(scale, scale);
    }
    const joint = event.follows && plan.joints?.get(event.entity);
    const anchor = event.follows && event.trackedAttachment ? attachmentAt(plan, event.anchor, event.anchorTo, motionTime, anchors)
      : joint ? motionPoint(plan.motionByName.get(joint.motion), motionTime, joint, anchors)
      : event.follows && event.entity != null && anchors?.[event.entity];
    const offsetX = anchor ? anchor.x - event.anchorX : 0;
    const offsetY = anchor ? anchor.y - event.anchorY : 0;
    const reference = event.domainOrigin && domainCenter(domainBounds(areas?.[event.domain] ?? []));
    const x = (spatial?.x ?? event.x) + offsetX + (reference ? reference.x - event.domainOrigin.x : 0);
    const y = (spatial?.y ?? event.y) + offsetY + (reference ? reference.y - event.domainOrigin.y : 0);
    if (spatial && event.depthShadow) {
      context.save();
      context.globalAlpha = spatial.shadow.opacity * valueAt(event, 'opacity', age, event.opacity);
      context.fillStyle = '#09131C';
      context.beginPath();
      context.ellipse(x, spatial.shadow.y + offsetY, Math.max(2, event.size * spatial.scale * 0.6),
        Math.max(1, event.size * spatial.scale * 0.18), 0, 0, fullCircle);
      context.fill();
      context.restore();
    }
    if (event.pixelSnap) context.imageSmoothingEnabled = false;
    context.translate(event.pixelSnap ? Math.round(x) : x, event.pixelSnap ? Math.round(y) : y);
    if (spatial?.scale && event.visual !== 'beam') context.scale(spatial.scale, spatial.scale);
    if (spatial?.blur) context.filter = ((grades.effect ?? '') + ' blur(' + canvasBlur(context, spatial.blur) + 'px)').trim();
    if (spatial?.source.angle && ['billboard','sprite'].includes(event.visual)) context.rotate(spatial.source.angle * radians);
    context.globalCompositeOperation = blendModes[event.blend] ?? (domain && blendModes[domain.blend]) ??
      blendModes[sprite?.clip.blend] ?? (transparent ? 'source-over' : 'screen');
    const paired = placementScale(anchor?.span ?? event.startSpan, event.anchorSpan);
    const duelTime = impact.time;
    const pressure = event.duringDuel ? 0.45 + 0.7 * beamDuelPressure(plan.beamDuel, duelTime) : 1;
    const heading = (event.facing === 'socket' && joint ? motionFacingAt(plan.motionByName.get(joint.motion), motionTime, anchors) : undefined)
      ?? event.facingOffset ?? 0;
    const adjusted = event.curves || event.sizeCurve || heading || paired !== 1 || pressure !== 1 || spatial
      ? { ...event, size: valueAt(event, 'size', age) * paired * pressure,
      direction: valueAt(event, 'direction', age, event.direction ?? 0) + heading,
      bloom: valueAt(event, 'bloom', age), color: valueAt(event, 'color', age), coreColor: valueAt(event, 'coreColor', age) } : event;
    if (event.curves && (event.visual === 'beam' || event.visual === 'flame')) {
      Object.assign(adjusted, opticFields(event, age));
    }
    if (event.visual === 'light' && event.curves?.lightIntensity) adjusted.lightIntensity = valueAt(event, 'lightIntensity', age);
    if (spatial?.ring) {
      adjusted.ringAspect = spatial.ring.aspect * 100;
      adjusted.direction += spatial.ring.angle;
    }
    if (spatial?.surface) {
      adjusted.direction += spatial.surface.angle;
      adjusted.decalDepth = (event.decalDepth ?? event.size) * spatial.surface.aspect;
    }
    context.globalAlpha = event.curves?.opacity || event.opacityCurve ? valueAt(event, 'opacity', age)
      : sprite || event.visual === 'weather' || (event.visual === 'particles' && (event.endOpacity !== undefined || event.particleOpacityCurve))
        ? event.opacity : event.opacity * (1 - t) ** 0.8;
    if (event.duringDuel) context.globalAlpha *= beamDuelEnvelope(plan.beamDuel, duelTime);
    if (event.visual === 'flash') {
      const strength = context.globalAlpha * hitEnvelope(event, age);
      if (event.flashFallback === 'outline' && flashStrength < 1) {
        context.save();
        context.globalAlpha = strength * (1 - flashStrength) * 0.55 * Math.min(1, t * 6);
        ring(context, { ...adjusted, bloom: 0 }, t, plan, undefined, 0);
        context.restore();
      }
      context.globalAlpha = strength * flashStrength;
    }
    if (event.visual === 'decal') {
      const fade = (event.decalFade ?? 68) / 100;
      context.globalAlpha = event.opacity * (t < fade ? 1 : Math.max(0, (1 - t) / Math.max(0.001, 1 - fade)));
    }
    if (event.visual === 'letters') {
      const atlas = event.sprite && sprites?.get(event.sprite);
      if (!event.sprite || atlas) drawLetters(context, adjusted, age, atlas);
    }
    else if (sprite) drawSprite(context, sprite, adjusted, frame, event.curves?.color && adjusted.color);
    else if (event.visual === 'weather') {
      const weather = { ...adjusted, x, y };
      const output = weatherFrame(weather, plan, t, milliseconds, view, profile);
      precipitation += output.points.length;
      paintWeather(context, weather, output);
    }
    else if (spatial?.billboard) paintBillboard(context, adjusted, spatial.billboard);
    else if (paint && (event.visual !== 'flash' || flashStrength)) paint(context, event.visual === 'beam' || event.visual === 'flame'
      ? { ...adjusted, x: event.pixelSnap ? Math.round(x) : x, y: event.pixelSnap ? Math.round(y) : y,
        ...(event.visual === 'beam' && { beam: spatialBeam(plan, beamAt(plan, adjusted, motionTime, anchors), spatial) }) }
      : adjusted, t, plan, particlePoints, profile === 'balanced' && event.visual === 'particles' ? 0 : blurCap);
    context.restore();
  }
  if (cast) compositeCast();
  if (grades.effect || grades.character) context.filter = 'none';
  for (const { appearance, elapsed, opacity } of screenLayers) paintScreenFeedback(context, canvas, plan, appearance, elapsed, opacity);
  if (drawHUD) {
    context.save();
    context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
    if (hudFilters.length) context.filter = hudFilters.join(' ');
    drawHUD(context);
    context.restore();
  }
  for (const { appearance, elapsed, opacity } of overlays) paintScreenFeedback(context, canvas, plan, appearance, elapsed, opacity);
  if (showZones) for (const { role, x, y, radius } of motionZonesAt(plan, motionTime, anchors)) {
    context.strokeStyle = { contact: '#ffbc8d', receiver: '#86ded1', sensor: '#c4abff' }[role];
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, radius, 0, fullCircle);
    context.stroke();
  }
  if (showZones) for (const { point, normal } of motionContactsAt(plan, motionTime, anchors)) {
    const { x, y } = point;
    stroke(context, '#fff3b7', 1.5, [[x, y], [x + normal.x * 14, y + normal.y * 14]]);
    context.fillStyle = '#fff3b7';
    context.fillRect(x - 2, y - 2, 4, 4);
  }
  if (showAreas) drawAreaGuides(context, plan, impact.time, worldAreas);
  context.restore();
  if (baked?.opacity) {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = baked.opacity / 100;
    context.globalCompositeOperation = 'source-atop';
    context.fillStyle = baked.color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.restore();
  }
  return { active: stats.visible.length, total: stats.total, particles: stats.particles, omittedParticles: stats.omittedParticles, culled: stats.culled,
    ...(plan.weatherScene && { precipitation }) };
}
