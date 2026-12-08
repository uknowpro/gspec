import { resolveDemoScenes, resolveFields, resolveMarkerTimes, resolveMotionFields, resolveTimelineKey, variantCues } from './spec.mjs';
import { cueEnabled } from './grouped-cues.mjs';
import { planAttack } from './attack.mjs';
import { attachmentAt, planBeamDuel } from './anchor-track.mjs';
import { domainBounds, domainCenter, domainShapesAt, planDomains } from './domains.mjs';
import { eventSeed } from './game-event.mjs';
import { curveAt, reference, resolveParameters } from './parameters.mjs';
import { indexTerrainTiles, propagationPoints } from './terrain-wave.mjs';
import { easings, motionPoint, planMotions, worldMotionPose } from './motion.mjs';
import { clockElapsed, planClocks, wallDuration } from './clocks.mjs';
import { activeMotionTime, planMotionStates, plannedTransitionWindows } from './motion-state.mjs';
import { addMotionMarkers, defineMotionBlends, planMotionPhases } from './motion-details.mjs';
import { planCamera } from './camera.mjs';
import { sampleOutline, triangulateOutline } from './area.mjs';
import { particleSignals, particleStates, preciseParticles } from './particles.mjs';
import { limitSecondaryEmissions, spacedEmissions } from './particle-scheduling.mjs';
import { planFlight } from './flight.mjs';
import { maskRuns, sampleMask } from './mask.mjs';
import { seededRandom } from './random.mjs';
import { chainPoints, insideEffectArea, mergeWaveEvents, planFields, sampleField } from './fields.mjs';
import { soundPath, soundPlacement } from './sound-space.mjs';
import { outsideWorldViewport, renderBudget } from './render-profile.mjs';
import { mixHexColor } from './color.mjs';
import { interruptionFor, matchesLocale, planCaptions } from './director.mjs';
import { planScore } from './score.mjs';
import { actorCoverage, actorWardrobe, facingFor } from './actor-rig.mjs';
import { spatialMaskAllows, spatialPlacement, usesSpatialPlacement } from './spatial-stage.mjs';

export { seededRandom } from './random.mjs';

const maxEvents = 10000;

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointsFor(cue, count, scene, random, facing, spriteMasks, terrainIndex) {
  const { origin, target, impact, terrain, entities, width, height } = scene;
  const center = scene.anchors?.[cue.anchor] ?? (cue.anchor === 'impact' ? impact ?? origin : origin);
  let radialWeights;
  if (cue.densityCurve) {
    radialWeights = [0];
    for (let i = 0; i < 48; i++) {
      const radius = (i + 0.5) / 48;
      radialWeights.push(radialWeights.at(-1) + radius * Math.max(0, curveAt(cue.densityCurve, radius)));
    }
    if (!radialWeights.at(-1)) return [];
  }
  const radiusFor = () => {
    const area = random();
    if (radialWeights) {
      const weight = area * radialWeights.at(-1);
      const index = radialWeights.findIndex((end) => end > weight) - 1;
      const fraction = (weight - radialWeights[index]) / (radialWeights[index + 1] - radialWeights[index]);
      return (index + fraction) * cue.spread / (radialWeights.length - 1);
    }
    const radius = cue.density === 'center' ? area ** 1.45 : cue.density === 'edge' ? area ** 0.18 : Math.sqrt(area);
    return radius * cue.spread;
  };
  switch (cue.target) {
    case 'annulus':
    case 'front':
      return sampleField(cue, count, scene, center, cue.direction + facing, random);
    case 'chain':
      return chainPoints(cue, scene, center, count);
    case 'mask':
      if (cue.maskWith && !spriteMasks?.[cue.maskWith]) return [];
      return sampleMask(spriteMasks?.[cue.sprite], count, center, cue.areaWidth ?? cue.spread * 2,
        cue.areaHeight ?? cue.spread * 2, cue.direction + facing, random, {
          channel: cue.maskChannel, mode: cue.maskMode, threshold: cue.maskThreshold,
          other: spriteMasks?.[cue.maskWith], operation: cue.maskOp, normals: cue.particleHeading === 'mask-normal',
        });
    case 'flight-branches':
      return (scene.flight?.branches ?? []).slice(0, count);
    case 'flight-contacts':
      return (scene.flight?.contacts ?? []).filter(({ kind }) => !cue.flightContact || cue.flightContact === 'any' || cue.flightContact === kind)
        .filter(({ outgoingAngle }) => cue.facing !== 'flight-out' || outgoingAngle !== undefined)
        .slice(0, count).map(({ at, point, normal, material, source, kind, branch, incomingAngle, outgoingAngle }) =>
          ({ ...point, at, normal, material, incomingAngle, outgoingAngle, contact: { source, kind, branch } }));
    case 'board-line':
      return (scene.boardLine ?? []).slice(0, count);
    case 'propagate':
      return count ? propagationPoints(undefined, impact ?? origin, { ...cue, count, terrainLevel: scene.terrainLevel }, terrainIndex()) : [];
    case 'nearest':
      return entities.filter((entity) => entity.active !== false && distance(origin, entity) <= cue.spread)
        .sort((left, right) => distance(origin, left) - distance(origin, right) || (left.id < right.id ? -1 : Number(left.id > right.id)))
        .slice(0, count);
    case 'terrain':
      return terrain.filter((point) => distance(origin, point) <= cue.spread)
        .sort((left, right) => distance(origin, left) - distance(origin, right)).slice(0, count);
    case 'world-field': {
      if (!count) return [];
      const bounds = scene.worldBounds ?? { x: 0, y: 0, width, height };
      const columns = Math.max(1, Math.min(count, Math.round(Math.sqrt(count * bounds.width / bounds.height))));
      const rows = Math.ceil(count / columns);
      return Array.from({ length: count }, (_, index) => {
        const row = Math.floor(index / columns);
        const cells = Math.min(columns, count - row * columns);
        return { x: bounds.x + (index % columns + .5) * bounds.width / cells,
          y: bounds.y + (row + .5) * bounds.height / rows };
      });
    }
    case 'area':
      return Array.from({ length: count }, () => {
        const angle = random() * Math.PI * 2;
        const radius = radiusFor();
        return { x: origin.x + Math.cos(angle) * radius, y: origin.y + Math.sin(angle) * radius };
      });
    case 'sector': {
      return Array.from({ length: count }, () => {
        const angle = (cue.direction + facing + (random() - 0.5) * cue.cone) * Math.PI / 180;
        const radius = radiusFor();
        return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
      });
    }
    case 'box': {
      const angle = (cue.direction + facing) * Math.PI / 180;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      return Array.from({ length: count }, () => {
        const x = (random() - 0.5) * (cue.areaWidth ?? 2 * cue.spread);
        const y = (random() - 0.5) * (cue.areaHeight ?? 2 * cue.spread);
        return { x: center.x + x * cosine - y * sine, y: center.y + x * sine + y * cosine };
      });
    }
    case 'polygon': {
      return sampleOutline(triangulateOutline(cue.outline), count, center, (cue.direction + facing) * Math.PI / 180, random);
    }
    case 'line':
      return Array.from({ length: count }, (_, index) => ({
        x: origin.x + (count === 1 ? 0 : (index / (count - 1) - 0.5) * cue.spread * 2), y: origin.y,
      }));
    case 'attached':
      if (cue.anchor && scene.anchors && Object.hasOwn(scene.anchors, cue.anchor)) {
        return Array(count).fill({ ...scene.anchors[cue.anchor], id: cue.anchor });
      }
      return Array(count).fill(target ?? origin);
    case 'impact': {
      const point = impact ?? target ?? origin;
      const tile = cue.tileResponse && count && propagationPoints(undefined, point,
        { count: 1, spread: cue.spread, terrainLevel: scene.terrainLevel }, terrainIndex())[0];
      return Array(count).fill(scene.flight || tile ? { ...point, material: scene.flight?.material ?? point.material ?? tile?.material,
        normal: scene.flight?.normal ?? point.normal } : point);
    }
    case 'screen':
      return Array(count).fill({ x: width / 2, y: height / 2 });
    default:
      return Array(count).fill(origin);
  }
}

export function bendGain(a, b, amount) {
  const denominator = a && b ? Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y) : 0;
  if (!denominator || !amount) return 1;
  const dot = Math.max(-1, Math.min(1, (a.x * b.x + a.y * b.y) / denominator));
  return 1 + amount / 100 * Math.min(1, Math.acos(dot) / (Math.PI / 4));
}

export function planTimeline(effect, scene = {}, values = {}, { variant, spriteClips, spriteMasks } = {}) {
  const context = { width: 360, height: 200, origin: { x: 180, y: 122 }, terrain: [], entities: [], ...scene };
  if (spriteMasks) context.areaMasks = spriteMasks;
  const scope = effect.timeline.seedScope ?? 'source';
  const sourceSeed = eventSeed(effect.timeline.seed, scope === 'asset' ? undefined : context.sourceId);
  const seed = scope === 'cast' ? eventSeed(sourceSeed, context.castId) : sourceSeed;
  const sharedRandom = seededRandom(seed);
  const listener = context.listener ?? context.camera ?? context.origin;
  const { length, loop, visualLimit = 500, voiceLimit = 48, particleLimit, secondaryLimit, flashLimit, lodNear = 0, lodFar = 0 } = effect.timeline;
  const particleEnvironment = { surfaces: context.particleSurfaces, forces: context.particleForces, ...(loop && { loop: length }) };
  const attack = planAttack(context.attack, length);
  const beamDuel = planBeamDuel(context.beamDuel, length);
  const anchorScene = { anchors: context.anchors, anchorTracks: { ...context.anchorTracks, ...beamDuel?.anchorTracks } };
  const domainScene = { width: context.width, height: context.height, ...anchorScene };
  const domainTimeline = planDomains({ ...context, ...domainScene }, length);
  if (attack) context.strength = attack.strength;
  const lookup = resolveParameters(effect, values, context);
  const events = [];
  let indexedTerrain;
  const terrainIndex = () => indexedTerrain ??= indexTerrainTiles(context.terrainGraph);
  const interruption = interruptionFor(effect.timeline, context.directorSignals);
  const playUntil = interruption?.at ?? length;
  const curvesByCue = new Map();
  const segmentsByCue = new Map();
  for (const key of effect.keyframes ?? []) {
    if (!curvesByCue.has(key.cue)) curvesByCue.set(key.cue, {});
    const curves = curvesByCue.get(key.cue);
    (curves[key.property] ??= []).push(resolveTimelineKey(key, lookup));
  }
  for (const segment of effect.segments ?? []) {
    if (!segmentsByCue.has(segment.cue)) segmentsByCue.set(segment.cue, []);
    segmentsByCue.get(segment.cue).push(segment);
  }
  const visibleToScene = (cue, current = context) => (!current.event || !cue.when || cue.when === 'any' || cue.when === current.event)
    && (!current.material || !cue.material || cue.material === 'any' || cue.material === current.material)
    && (!current.contact || !cue.contact || cue.contact === 'any' || cue.contact === current.contact)
    && (!current.speaker || !cue.speaker || cue.speaker === 'any' || cue.speaker === current.speaker)
    && (!Number.isFinite(current.impactSpeed) || current.impactSpeed >= (cue.minImpact ?? 0))
    && (!Number.isFinite(current.stressRatio) || current.stressRatio * 100 >= (cue.minStress ?? 0)) && cueEnabled(cue, lookup);
  const selectedCues = variantCues(effect, variant);
  const definitions = selectedCues.map((cue) => resolveFields(cue, lookup));
  const bindings = selectedCues.flatMap((cue, index) => Object.entries(cue).filter(([, value]) => typeof value === 'string' && reference.test(value))
    .map(([field, input]) => ({ cue: cue.name || String(index + 1), field, input, value: definitions[index][field] })));
  const overrides = new Map(attack?.markers);
  const beamHits = (context.beamHits ?? []).filter(({ at }) => at < length);
  for (const { name, at } of beamHits) overrides.set(name, at);
  if (beamDuel) {
    overrides.set('duel-start', beamDuel.start);
    overrides.set('duel-stop', beamDuel.stop);
    overrides.set('duel-end', beamDuel.end);
  }
  const authored = effect.flight ? resolveMarkerTimes(effect, lookup, overrides) : undefined;
  const flight = effect.flight && planFlight(resolveFields(effect.flight, lookup), context, authored, length);
  if (flight) {
    context.flight = flight;
    context.impact = flight.landing;
    context.surfaceNormal = flight.normal ?? context.surfaceNormal;
    overrides.set(flight.landingName, flight.end);
  }
  const motionFields = resolveMotionFields(effect, lookup, overrides);
  const { markerTimes } = motionFields;
  const clocks = planClocks(effect.clocks?.filter((clock) => !clock.variant || clock.variant === (variant ?? 'base')));
  const ambience = context.ambience;
  const ambientRate = ambience?.rate ?? 1;
  const ambientClock = ambientRate === 1 ? undefined : planClocks([
    { channel: 'audio', at: 0, length, rate: ambientRate * 100, pitchMode: 'keep' },
  ]).audio;
  const motions = planMotions(motionFields, context, markerTimes, clocks.motion, spriteClips, flight);
  const decisions = [];
  const states = planMotionStates(effect.machine, effect.states, effect.transitions, context.motionSignals, length, decisions);
  const transitionWindows = plannedTransitionWindows(states, effect.states, effect.transitions);
  const byState = new Map();
  for (const span of states) {
    if (!byState.has(span.state)) byState.set(span.state, []);
    byState.get(span.state).push(span);
  }
  const fullTimeline = [{ start: 0, end: length }];
  if (states.length) {
    const usedInMachine = new Set(effect.states.map(({ motion }) => motion));
    for (const motion of motions) if (usedInMachine.has(motion.name)) {
      motion.intervals = states.filter((span) => span.motion === motion.name);
    }
  }
  const motionByName = new Map(motions.map((motion) => [motion.name, motion]));
  defineMotionBlends(states, motionByName);
  addMotionMarkers(markerTimes, effect.motionMarks, motionByName, length);
  const areaPhases = planFields(effect.fields, markerTimes, playUntil, context);
  const clippingMasks = new Map();
  const cameraTrack = planCamera(effect.cameraKeys, markerTimes, context.cameraView);
  const cameraScene = cameraTrack && { ...anchorScene, origin: context.origin, target: context.target ?? context.impact, impact: context.impact };
  const cameraCuts = cameraTrack?.filter(({ cameraCut }) => cameraCut === 'clear').map(({ time }) => time) ?? [];
  const cameraCancels = context.cameraCancels?.filter(({ view }) => !view || view === context.cameraView);
  const captions = planCaptions(effect.captions, markerTimes, playUntil, context.locale);
  const phases = planMotionPhases(effect.phases, motionByName, length);
  const spansFor = ({ onState, onPhase, flightOnly, field, fieldPhase, attackPhase, attackOutcome, duringDuel, onBeamContact, domain,
    onDomainCrossing, onElementContact, onSpatialContact, spaceTrack }) => {
    if (onSpatialContact) return (context.spatialContacts ?? []).filter(({ track, kind }) => track === spaceTrack && kind === onSpatialContact)
      .map((contact) => ({ start: contact.at, end: length, contact, spatialContact: contact }));
    if (onElementContact) return (context.elementContacts ?? []).filter(({ reaction }) => reaction === onElementContact)
      .map((contact) => ({ start: contact.at, end: length, contact }));
    if (onDomainCrossing) return (domainTimeline?.crossings ?? []).filter((contact) => contact.domain === domain &&
      (contact.subject === 'listener' ? 'listener-' + contact.kind : contact.kind) === onDomainCrossing)
      .map((crossing) => ({ start: crossing.at, end: length, contact: { point: crossing }, crossing }));
    if (duringDuel) return beamDuel ? [{ start: beamDuel.start, end: beamDuel.end }] : [];
    if (onBeamContact) return beamHits.filter(({ kind }) => kind === onBeamContact)
      .map((contact) => ({ start: contact.at, end: length, contact }));
    if (attackPhase) {
      const spans = attack?.ranges[attackPhase] ?? [];
      return attackOutcome ? spans.filter(({ contact }) => contact?.outcome === attackOutcome) : spans;
    }
    if (field) {
      return areaPhases.get(`${field}:${fieldPhase ?? 'active'}`) ?? [];
    }
    if (onPhase) return phases.filter(({ name, state }) => name === onPhase && (!onState || state === onState));
    if (onState) return byState.get(onState) ?? [];
    if (domain) {
      const selected = domainTimeline?.domains[domain];
      if (!selected || (selected.linked && selected.start == null)) return [];
      return [{ start: selected.start ?? 0, end: length }];
    }
    return flightOnly && flight ? [{ start: flight.launch, end: flight.end }] : fullTimeline;
  };
  const joints = new Map(motionFields.joints.map((joint) => [joint.name, joint]));
  const anchorsForPlan = { joints, motionByName, anchorScene };
  const spawnSources = new Set(definitions.map(({ spawnFrom }) => spawnFrom).filter(Boolean));
  const particleSources = new Map();
  const sourceSignals = new WeakMap();
  const markerSources = new Map(definitions.filter((cue) => cue.visual === 'sprite' && visibleToScene(cue) && cue.count > 0)
    .map((cue) => [cue.name, cue]));
  const derivedMarkers = new Set(effect.motionMarks?.map(({ name }) => name));
  const cueStart = (cue, { start: base, end }) => {
    const additional = cue.repeatOffset ?? 0;
    const fallback = base + cue.at + additional;
    if (!cue.sync) return fallback;
    if (cue.sync.startsWith('@')) {
      const name = cue.sync.slice(1);
      const marker = markerTimes.get(name);
      return marker === undefined ? derivedMarkers.has(name) ? Infinity : fallback : marker + (cue.offset ?? 0) + additional;
    }
    const [name, marker] = cue.sync.split('.');
    const source = markerSources.get(name);
    const markers = source && spriteClips?.[source.sprite]?.markers;
    const time = markers?.find((entry) => entry.name === marker)?.time;
    if (!Number.isFinite(time) || time >= source.lifetime) return fallback;
    const markerStart = source.sync?.startsWith('@') ? markerTimes.get(source.sync.slice(1)) : undefined;
    const start = (markerStart == null ? base + source.at : markerStart + (source.offset ?? 0)) + (source.repeatOffset ?? 0);
    const limit = Math.max(0, end - start);
    if (clocks.visual && clockElapsed(clocks.visual, start, end) <= time) return fallback;
    const elapsed = clocks.visual ? wallDuration(clocks.visual, start, time, limit) : time;
    if (((cue.onState || cue.onPhase) && start + elapsed >= end) || !segmentActive({ segments: segmentsByCue.get(source.name) }, elapsed)) return fallback;
    const scheduled = start + elapsed + (cue.offset ?? 0) + additional;
    return clocks.visual ? Math.round(scheduled * 1e6) / 1e6 : scheduled;
  };

  const impacts = (effect.impacts ?? []).map((impact) => resolveFields(impact, lookup))
    .flatMap((impact) => spansFor(impact).flatMap((span) => {
      const at = cueStart(impact, span);
      if (at >= Math.min(playUntil, span.end)) return [];
      const angle = impact.shakeAngle === undefined || !impact.attackPhase ? impact.shakeAngle
        : impact.shakeAngle + (context.direction ?? 0);
      const remaining = span.end - at;
      return [{ ...impact, at, ...(angle != null && { shakeAngle: angle }),
        ...(impact.attackPhase && { attackEnd: span.end, hold: Math.min(impact.hold, remaining),
          ...(impact.actors && { actors: Object.fromEntries(Object.entries(impact.actors)
            .map(([name, hold]) => [name, Math.min(hold, remaining)])) }) }) }];
    })).sort((a, b) => a.at - b.at);
  const visualHolds = [];
  const motionHolds = [];
  for (const { motion, actors, at, hold, freeze = 'both', holdPolicy } of impacts) {
    if (freeze !== 'visual' && freeze !== 'none') {
      for (const [name, duration] of Object.entries(actors ?? (motion ? { [motion]: hold } : {}))) {
        const track = motionByName.get(name);
        if (track) recordHold(track.holds ??= [], at, duration, holdPolicy);
      }
    }
    if (motion || actors) continue;
    if (freeze === 'both' || freeze === 'visual') recordHold(visualHolds, at, hold, holdPolicy);
    if (freeze === 'both' || freeze === 'motion') recordHold(motionHolds, at, hold, holdPolicy);
  }
  if (attack?.stopped) recordHold(motionHolds, attack.cap, length - attack.cap);

  for (const [cueIndex, cue] of definitions.entries()) {
    if (cue.visual === 'none' && cue.audio === 'none' || cue.cameraView && cue.cameraView !== context.cameraView) continue;
    if (!cue.attackPhase && !visibleToScene(cue)) continue;
    const random = scope === 'layer' ? seededRandom(eventSeed(seed, cue.name || String(cueIndex))) : sharedRandom;
    const intervalSeed = cue.everyJitter ? eventSeed(seed, `interval:${cue.name || cueIndex}`) : undefined;
    const count = cue.count;
    const joint = cue.target === 'attached' && joints.get(cue.anchor);
    const tracked = cue.target === 'attached' && (cue.anchorTo || Object.hasOwn(anchorScene.anchorTracks, cue.anchor));
    const attachedMotion = joint && motionByName.get(joint.motion);
    if (joint && !attachedMotion) continue;
    const lastByPoint = new Map();
    const firstByPoint = new Map();
    const sampleChoices = cue.sampleRepeat === 'avoid' && [...new Set(cue.sampleSet ?? [])];
    let lastSample;
    let lastTake;
    const screenLife = cue.screenFrames ? cue.screenFrames * 1000 / (effect.timeline.fps ?? 30) : Infinity;
    const lifetime = Math.min(loop ? length : Infinity, cue.lifetime, screenLife);
    const clipMask = cue.clipArea && cue.areaStencil ? [cue.areaStencil, cue.maskChannel, cue.maskThreshold].join('|') : undefined;
    if (clipMask && !clippingMasks.has(clipMask)) {
      clippingMasks.set(clipMask, maskRuns(context.areaMasks?.[cue.areaStencil], cue.maskChannel, cue.maskThreshold));
    }
    const spans = cue.spawnFrom ? (particleSources.get(cue.spawnFrom) ?? []).flatMap((parent) => {
      if (!sourceSignals.has(parent)) sourceSignals.set(parent, particleSignals({
        ...parent, direction: (parent.direction ?? 0) + (parent.facingOffset ?? 0),
      }, true));
      const end = Math.min(playUntil, parent.stateEnd ?? length);
      const remaining = end - parent.time;
      return sourceSignals.get(parent).flatMap((signal) => {
        if (signal.kind !== cue.spawnOn || signal.at > parent.activeFor ||
            clockElapsed(clocks.visual, parent.time, end) < signal.at) return [];
        if (signal.kind === 'collision' && ((cue.spawnContact ?? 'first') === 'first' && signal.hit !== 1 ||
            cue.spawnContact === 'repeat' && signal.hit === 1)) return [];
        const start = parent.time + (clocks.visual ? wallDuration(clocks.visual, parent.time, signal.at, remaining) : signal.at);
        if (start >= end || !segmentActive(parent, signal.at)) return [];
        const attachment = parent.follows && joints.get(parent.entity);
        const position = attachment && motionPoint(motionByName.get(attachment.motion), start, attachment, context.anchors);
        return [{ start, end, spawn: { x: parent.x + signal.x + (position ? position.x - parent.anchorX : 0),
          y: parent.y + signal.y + (position ? position.y - parent.anchorY : 0), normal: signal.normal, material: signal.material },
          secondary: { parent: parent.id, source: parent.name, group: cue.at > 0 ? 'delayed' : signal.hit > 1 ? 'rebound' : 'immediate' } }];
      });
    }).sort((a, b) => a.start - b.start).slice(0, Math.min(count, 256)) : spansFor(cue);
    for (const [occurrence, span] of spans.entries()) {
      const at = cueStart(cue, span);
      if (at < span.start || at >= span.end) continue;
      const contact = span.contact;
      const domain = cue.domain && domainTimeline?.domains[cue.domain];
      const domainShapes = domain && domainShapesAt(domain, at, domainScene);
      const bounds = domainShapes && domainBounds(domainShapes);
      const dynamicAreas = cue.areaInclude || cue.areaExclude ? Object.fromEntries(
        [...new Set([...(cue.areaInclude ?? []), ...(cue.areaExclude ?? [])])]
          .filter((name) => Object.hasOwn(domainTimeline?.domains ?? {}, name))
          .map((name) => [name, domainShapesAt(domainTimeline.domains[name], at, domainScene)])) : undefined;
      const operation = contact ? { ...context, impact: { ...contact.point, ...(contact.target && { id: contact.target }) },
        surfaceNormal: contact.normal ?? context.surfaceNormal,
        impactSpeed: contact.speed ?? (contact.area != null ? Math.sqrt(contact.area) * 12 : context.impactSpeed) }
        : bounds && cue.target === 'world-field' ? { ...context, worldBounds: bounds } : context;
      const attachment = tracked ? attachmentAt(anchorsForPlan, cue.anchor, cue.anchorTo, at)
        : joint && motionPoint(attachedMotion, at, joint);
      if (tracked && !attachment) continue;
      let scene = span.spawn ? { ...operation, origin: span.spawn, surfaceNormal: span.spawn.normal ?? operation.surfaceNormal,
        material: span.spawn.material ?? operation.material } : attachment ? { ...operation, anchors: { ...operation.anchors,
        [cue.anchor]: attachment } } : operation;
      if (dynamicAreas) scene = { ...scene, effectAreas: { ...scene.effectAreas, ...dynamicAreas } };
      if (cue.attackPhase && !visibleToScene(cue, scene)) continue;
      const normal = scene.surfaceNormal;
      const facing = cue.facing === 'surface' && normal ? Math.atan2(normal.y, normal.x) * 180 / Math.PI
        : cue.facing === 'relative' && Number.isFinite(scene.direction) ? scene.direction : 0;
      const areaCue = span.visualArea ? { ...cue, fieldVisualArea: span.visualArea } : cue;
      const spaced = cue.emitterSpacing && (joint || tracked);
      const minimumTravel = !spaced && (joint || tracked) && cue.minTravel > 0 ? cue.minTravel : 0;
      const targets = (spaced ? spacedEmissions(at, span.end, count, cue, (time) => tracked
        ? attachmentAt(anchorsForPlan, cue.anchor, cue.anchorTo, time)
        : activeMotionTime(attachedMotion, time) !== undefined && { ...motionPoint(attachedMotion, time, joint), id: cue.anchor }, random)
        : pointsFor(areaCue, span.spawn ? 1 : count, scene, random, facing, spriteMasks, terrainIndex))
        .filter((point) => minimumTravel || areaCue.visual === 'weather' || insideEffectArea(areaCue, scene, point));
      let previousPoint;
      let previousFoam, previousVector;
      let traveled = minimumTravel;
      for (const [index, target] of targets.entries()) {
        const emission = cue.emission === 'single' ? 0 : cue.emission === 'pulse' ? Math.floor(index / (cue.burstSize ?? 4)) : index;
        const repeat = target.hop ?? emission;
        const jitter = intervalSeed !== undefined && repeat ? Math.min(cue.everyJitter, cue.every * 0.49) *
          (seededRandom(eventSeed(intervalSeed, `${occurrence}:${repeat}`))() * 2 - 1) : 0;
        const response = cue.tileResponse && target.material && Object.hasOwn(scene.tileResponses ?? {}, target.material)
          ? scene.tileResponses[target.material] : undefined;
        const time = (target.at ?? at + repeat * cue.every + (jitter || 0) + (target.delay ?? 0)) + (response?.delay ?? 0);
        if (time < (cue.target === 'flight-branches' && cue.sync === `@${flight?.landingName}` ? span.start : at)) continue;
        if (time >= span.end) {
          if (cue.target === 'flight-branches' || cue.target === 'front' || cue.tileResponse) continue;
          break;
        }
        if ((attachedMotion?.flightSpan || attachedMotion?.parents) && activeMotionTime(attachedMotion, time) === undefined) continue;
        let targetFacing = facing;
        if (cue.facing === 'surface' && target.normal) targetFacing = Math.atan2(target.normal.y, target.normal.x) * 180 / Math.PI;
        if (cue.facing === 'flight-in') targetFacing = target.incomingAngle;
        if (cue.facing === 'flight-out') targetFacing = target.outgoingAngle;
        if (cue.facing === 'socket' && attachedMotion) {
          const local = activeMotionTime(attachedMotion, time);
          if (local !== undefined) {
            const pose = worldMotionPose(attachedMotion, time, local, context.anchors);
            targetFacing = pose.angle + (pose.flip ? 180 : 0);
          }
        }
        const radians = targetFacing * Math.PI / 180;
        const offsetX = (cue.offsetX ?? 0) * Math.cos(radians) - (cue.offsetY ?? 0) * Math.sin(radians);
        const offsetY = (cue.offsetX ?? 0) * Math.sin(radians) + (cue.offsetY ?? 0) * Math.cos(radians);
        const point = !target.sampled && (joint || tracked) && (minimumTravel || cue.follow === false) && time !== at
          ? { ...target, ...(tracked ? attachmentAt(anchorsForPlan, cue.anchor, cue.anchorTo, time)
            : motionPoint(attachedMotion, time, joint)) } : target;
        let foamGain = 1;
        if (cue.bendDensity) {
          const vector = previousFoam && { x: point.x - previousFoam.x, y: point.y - previousFoam.y };
          foamGain = bendGain(previousVector, vector, cue.bendDensity);
          if (vector?.x || vector?.y) previousVector = vector;
          previousFoam = point;
        }
        if (minimumTravel) {
          if (previousPoint) traveled += distance(previousPoint, point);
          previousPoint = point;
          if (traveled < minimumTravel || !insideEffectArea(areaCue, context, point)) continue;
          traveled = 0;
        }
        if (events.length >= maxEvents) throw new RangeError(`${cue.name ?? 'cue'}${cue.line ? ` (${cue.line}행)` : ''}: 예약된 이벤트가 10,000개를 초과합니다.`);
        const seed = Math.floor(random() * 4294967296);
        const audioRandom = seededRandom(seed ^ 0x6a09e667);
        const selection = cue.sampleSet ? audioRandom() : 0;
        let nearSample = cue.sampleSet?.[Math.floor(selection * cue.sampleSet.length)] ?? cue.sample;
        const gainScale = 1 + (audioRandom() * 2 - 1) * (cue.gainJitter ?? 0) / 100;
        const pitchOffset = (audioRandom() * 2 - 1) * (cue.pitchJitter ?? 0);
        let soundTake;
        if (cue.takeCount !== undefined) {
          const avoid = lastTake !== undefined && cue.takeCount > 1;
          soundTake = Math.floor(audioRandom() * (cue.takeCount - Number(avoid)));
          if (avoid && soundTake >= lastTake) soundTake++;
        }
        let placement;
        if (cue.audio !== 'none' && (cue.audioDistance || cue.spatialPan || cue.occlusion || cue.audioSpace || cue.audioFollow)) {
          const source = joint && time !== at && cue.follow !== false ? motionPoint(attachedMotion, time, joint) : point;
          placement = soundPlacement(cue, scene, listener, { x: source.x + offsetX, y: source.y + offsetY }, time);
        }
        const distanceMix = placement?.mix ?? 0;
        if (sampleChoices?.length > 1 && nearSample === lastSample && !(distanceMix >= 1 && cue.farSample)) {
          const alternatives = sampleChoices.filter((path) => path !== lastSample);
          nearSample = alternatives[Math.floor(selection * alternatives.length)];
        }
        const sample = distanceMix >= 0.5 ? cue.farSample ?? nearSample : nearSample;
        const sampleBlend = cue.farSample && nearSample && nearSample !== cue.farSample && distanceMix > 0 && distanceMix < 1
          ? { near: nearSample, far: cue.farSample, mix: distanceMix } : undefined;
        const impactGain = cue.impactScale && Number.isFinite(scene.impactSpeed)
          ? 1 + cue.impactScale / 100 * (Math.min(2, Math.sqrt(Math.max(0, scene.impactSpeed) / (cue.impactReference ?? 120))) - 1) : 1;
        const pointKey = point.id ?? `${point.x}:${point.y}`;
        const previous = lastByPoint.get(pointKey);
        if (previous && time < Math.min(previous.time + previous.lifetime, previous.stateEnd ?? Infinity)) {
          if (cue.overlap === 'ignore') continue;
          if (cue.overlap === 'restart') previous.activeFor = time - previous.time;
        }
        const from = cue.target === 'nearest' ? targets[index - 1] ?? context.origin
          : point.parent ?? (cue.visual === 'tracer' ? context.origin : point);
        const eventLifetime = Math.min(lifetime * (response?.life ?? 1), loop ? length : Infinity);
        const audioPath = cue.audio !== 'none' && cue.audioFollow && soundPath(cue, scene, listener, (at) => {
          const source = cue.target === 'attached' && attachmentAt(anchorsForPlan, cue.anchor, cue.anchorTo, at) || point;
          return { x: source.x + offsetX, y: source.y + offsetY };
        }, time, Math.min(eventLifetime, length - time));
        let heading = 0;
        if (cue.particleHeading === 'mask-normal') {
          if (target.normal) heading = Math.atan2(target.normal.y, target.normal.x) * 180 / Math.PI - targetFacing;
        } else if (cue.particleHeading && cue.particleHeading !== 'fixed') {
          const center = scene.anchors?.[cue.anchor] ?? (cue.anchor === 'impact' ? scene.impact ?? scene.origin : scene.origin);
          const dx = point.x - center.x, dy = point.y - center.y;
          if (dx || dy) heading = Math.atan2(dy, dx) * 180 / Math.PI +
            ({ inward: 180, clockwise: 90, counterclockwise: -90 }[cue.particleHeading] ?? 0);
        }
        const material = target.material ?? scene.material;
        const surfaceMode = Object.hasOwn(cue.surfaceResponses ?? {}, material) ? cue.surfaceResponses[material] : cue.surfaceMode;
        const followsAmbience = (cue.sampleResume || cue.ambientCurve) && cue.audioClock !== 'wall';
        const level = cue.ambientCurve ? Math.max(0, curveAt(cue.ambientCurve, (ambience?.activity ?? 50) / 100)) : 1;
        const releaseAt = cue.sampleResume && ambience?.releaseAtMs != null ? Math.max(0,
          clockElapsed(followsAmbience ? ambientClock ?? clocks.audio : undefined, time + (cue.delay ?? 0), ambience.releaseAtMs)) : cue.sampleReleaseAt;
        const event = {
          ...cue,
          curves: curvesByCue.get(cue.name),
          id: `${cueIndex}:${occurrence * count + index}`, name: cue.name || null, time,
          x: point.x + offsetX, y: point.y + offsetY, entity: point.id ?? null,
          anchorX: point.x, anchorY: point.y, follows: cue.target === 'attached' && cue.follow !== false && !spaced && !cue.particleWorld,
          facingOffset: targetFacing + heading, ...(heading && { placementFacing: targetFacing }),
          sourceId: context.sourceId, ...(surfaceMode && { surfaceMode }),
          ...(cue.visual === 'decal' && cue.facing === 'surface' && (target.normal || normal) && { surfaceAligned: true }),
          fromX: from.x + offsetX,
          fromY: from.y + offsetY,
          visual: cue.visual, audio: matchesLocale(cue.audioLocale, context.locale) ? cue.audio : 'none',
          size: cue.size * (contact ? impactGain : 1), color: response?.color ?? cue.color,
          ...(cue.thunderDistance && { delay: (cue.delay ?? 0) + cue.thunderDistance / (cue.thunderSpeed ?? 343) * 1000 }),
          ...((response?.amount !== undefined || foamGain !== 1) && {
            amount: Math.min(500, Math.round(cue.amount * (response?.amount ?? 1) * foamGain)),
          }),
          ...(response?.speed !== undefined && cue.speedMin != null && { speedMin: cue.speedMin * response.speed }),
          ...(response?.speed !== undefined && cue.speedMax != null && { speedMax: cue.speedMax * response.speed }),
          gain: cue.gain / 100, pitch: cue.pitch, sample, gainScale: gainScale * (audioPath ? 1 : placement?.gain ?? 1) * impactGain * level * (response?.gain ?? 1), pitchOffset,
          ...(audioPath && { audioPath }),
          ...(cue.sampleResume && ambience?.elapsedMs > 0 && { sampleElapsed: ambience.elapsedMs }),
          ...(followsAmbience && ambientClock && { ambientClock, ambientRate }),
          ...(followsAmbience && ambience?.paused && { mute: true, ambientPaused: true }),
          ...(releaseAt != null && { sampleReleaseAt: releaseAt }),
          ...(sampleBlend && { sampleBlend }),
          ...(placement && { placement, pan: placement.pan }),
          ...(!placement && cue.attackPhase && cue.facing === 'relative' && cue.pan != null && {
            pan: Math.cos(facing * Math.PI / 180) * cue.pan,
          }),
          ...(!audioPath && placement?.occludedCutoff && { occludedCutoff: placement.occludedCutoff }),
          ...(cue.soundMaterial === 'scene' && { soundMaterial: target.material ?? scene.material }),
          ...(cue.surfaceState === 'scene' && { surfaceState: target.surfaceState ?? scene.surfaceState ?? 'dry' }),
          ...(cue.audio === 'step' && cue.stepSpeed === undefined && Number.isFinite(scene.motionSpeed) && { stepSpeed: scene.motionSpeed }),
          ...(cue.audio === 'breakage' && cue.contactForce === undefined && Number.isFinite(scene.impactSpeed)
            && { contactForce: Math.max(0, Math.min(150, scene.impactSpeed / (cue.impactReference ?? 120) * 75)) }),
          ...(soundTake !== undefined && { soundTake }),
          ...(!audioPath && placement?.cutoff != null && { cutoff: placement.cutoff }),
          opacity: cue.opacity / 100 * (target.power ?? 1), lifetime: eventLifetime, activeFor: eventLifetime, seed,
          ...(target.contact && { flightHit: { ...target.contact, normal: target.normal, material: target.material } }),
          ...(areaCue.fieldVisualArea && { fieldVisualArea: areaCue.fieldVisualArea }),
          ...(clipMask && { clipMask }),
          ...((cue.onState || cue.onPhase || cue.field) && { stateStart: span.start }),
          ...((cue.stopWithState || cue.flightOnly || cue.field || cue.attackPhase || cue.duringDuel) && { stateEnd: span.end }),
          ...(cue.duringDuel && { duelFadeStart: beamDuel.stop, duelFadeEnd: beamDuel.end }),
          ...(cue.duringDuel && cue.duelMod && { duelSound: beamDuel.points.map(({ at, balance }) => ({
            at: Math.sign(at - time) * clockElapsed(cue.audioClock === 'wall' ? undefined : clocks.audio, Math.min(at, time), Math.max(at, time)), balance,
          })).filter(({ at }, index, points) => index === points.length - 1 || at < points[index + 1].at) }),
          ...(tracked && { trackedAttachment: true, startSpan: attachment.span }),
          ...(span.crossing && { domainCrossing: span.crossing }),
          ...(cue.onElementContact && { elementContact: contact }),
          ...(cue.screenFrames && { screenWall: true }),
          ...(span.spatialContact && { spatialContact: span.spatialContact, spatialNormal: span.spatialContact.normal }),
          ...(cue.particleWorld && { particleEnvironment }),
          ...(span.secondary && { secondary: span.secondary }),
          ...(domain && cue.domainFollow && bounds && { domainOrigin: domainCenter(
            time === at ? bounds : domainBounds(domainShapesAt(domain, time, domainScene))) }),
          ...(contact && !span.crossing && !span.spatialContact && !cue.onElementContact && (cue.onBeamContact ? { beamHit: contact.name }
            : { attackContact: { outcome: contact.outcome, target: contact.target, at: contact.at } })),
        };
        if (segmentsByCue.has(cue.name)) event.segments = segmentsByCue.get(cue.name);
        events.push(event);
        if (event.visual === 'particles' && spawnSources.has(event.name)) {
          event.observedParticles = true;
          if (!particleSources.has(event.name)) particleSources.set(event.name, []);
          particleSources.get(event.name).push(event);
        }
        if (sampleChoices && !(distanceMix >= 1 && cue.farSample)) lastSample = nearSample;
        if (soundTake !== undefined) lastTake = soundTake;
        if (cue.overlap === 'restart' || cue.overlap === 'ignore') {
          lastByPoint.set(pointKey, event);
          if (!firstByPoint.has(pointKey)) firstByPoint.set(pointKey, event);
        }
      }
    }
    if (loop) for (const [point, last] of lastByPoint) {
      const recurringStart = firstByPoint.get(point).time + length;
      last.activeFor = Math.min(last.activeFor, recurringStart - last.time);
    }
  }

  const score = effect.music && playUntil > 0 ? planScore(effect.music, effect.patterns, context.musicChanges, playUntil, seed) : undefined;
  if (score) events.push(...score.events);
  events.sort((left, right) => left.time - right.time);
  const budgeted = limitSecondaryEmissions(events, secondaryLimit);
  const merged = budgeted.some(({ waveGroup }) => waveGroup) ? mergeWaveEvents(budgeted) : budgeted;
  const scheduled = interruption ? merged.filter(({ time }) => time < playUntil)
    .map((event) => ({ ...event, stateEnd: Math.min(event.stateEnd ?? Infinity, playUntil) })) : merged;
  const visualEvents = scheduled.filter((event) => event.visual !== 'none' && event.activeFor > 0);
  const spatial = context.projection || visualEvents.some(usesSpatialPlacement) ? {
    projection: context.projection ?? { mode: 'parallel' },
    tracks: context.spaceTracks ?? {},
    occluders: context.depthActors ?? [],
    surfaceNormal: context.surfaceNormal3D,
    contacts: context.spatialContacts ?? [],
  } : undefined;
  for (const event of visualEvents) {
    if (event.visual === 'particles' && cameraCuts.length) {
      const next = cameraCuts.find((cut) => cut > event.time) ?? (loop ? length + cameraCuts[0] : Infinity);
      if (next < (event.stateEnd ?? Infinity)) event.stateEnd = next;
    }
    if (event.screenWall) {
      event.visualDuration = Math.min(event.activeFor, (event.stateEnd ?? Infinity) - event.time);
      continue;
    }
    if (!clocks.visual && event.stateEnd === undefined) continue;
    const limit = event.activeFor < event.lifetime ? event.activeFor : loop ? length : length - event.time;
    const bounded = Math.min(limit, (event.stateEnd ?? Infinity) - event.time);
    event.visualDuration = wallDuration(clocks.visual, event.time, event.activeFor, bounded, loop ? length : undefined);
  }
  const visualWindow = visualEvents.reduce((maximum, event) => Math.max(maximum, event.visualDuration ?? event.activeFor), 0);
  const weatherScene = visualEvents.some(({ visual }) => visual === 'weather') ? { worldBounds: context.worldBounds, surfaces: context.weatherSurfaces } : undefined;
  const wardrobe = effect.actor && actorWardrobe(effect, context);
  const reportedMarkers = new Map([...markerTimes, ...overrides]);
  return { duration: length, loop: loop && !interruption, width: context.width, height: context.height, events: scheduled, impacts,
    ...(attack && { attack }),
    ...(beamDuel && { beamDuel }),
    ...(beamHits.length && { beamHits }),
    ...(spatial && { spatial }),
    ...(domainTimeline && { domainTimeline, domainScene }),
    ...(Object.keys(anchorScene.anchorTracks).length || events.some(({ anchorTo }) => anchorTo) ? { anchorScene } : {}),
    ...(effect.demoScenes?.length && { demoScenes: resolveDemoScenes(effect, lookup) }),
    ...(interruption && { interruption }), ...(captions.length && { captions }), ...(score && { music: score.data }),
    ...(effect.actor && { actor: { facing: facingFor(context.direction, effect.actor.facings), facings: effect.actor.facings,
      coverage: actorCoverage(effect.actor.facings, effect.actorViews, motions), equipment: effect.equipment ?? [], initial: effect.machine?.initial,
      outfits: effect.outfits ?? [], outfit: wardrobe.outfit, equipped: wardrobe.equipment, blocked: [...wardrobe.blocked], hidden: [...wardrobe.hidden],
      blockers: wardrobe.blockers, occluders: wardrobe.occluders,
      swatches: wardrobe.swatches, channels: [...new Set(motions.map(({ tintChannel }) => tintChannel).filter(Boolean))],
      states: effect.states ?? [], transitions: effect.transitions ?? [],
      clips: motions.map(({ name, sprite, partJoints, equipmentSlot, viewSet, playbackRate }) => ({ name, sprite, partJoints, equipmentSlot, viewSet, playbackRate })) } }),
    ...(areaPhases.size && { areaPhases: [...areaPhases.values()].flat().sort((a, b) => a.start - b.start) }),
    ...(context.effectAreas && { areaShapes: context.effectAreas }),
    ...(clippingMasks.size && { areaMasks: Object.fromEntries(clippingMasks),
      areaOrigin: context.origin, areaImpact: context.impact, areaAnchors: context.anchors }),
    ...(visualEvents.some(({ visual, breathCollision, breathDeflection }) => visual === 'beam' || visual === 'flame' && (breathCollision || breathDeflection)) && { beamScene: { origin: context.origin, target: context.target,
      impact: context.impact, ...anchorScene, beamObstacles: context.beamObstacles } }),
    ...((impacts.length || motionHolds.length) && { visualHolds, motionHolds }),
    visualLimit, voiceLimit, visualEvents, visualWindow, particleLimit,
    ...(visualEvents.some(({ screenWall }) => screenWall) && { screenWallEvents: visualEvents.filter(({ screenWall }) => screenWall) }),
    ...(flashLimit !== undefined && { flashLimit: flashLimit / 100 }),
    lodNear, lodFar, camera: context.camera ?? context.origin,
    ...(weatherScene && { weatherScene }),
    ...(weatherScene || events.some(({ target, visual, space }) => target === 'world-field' || visual === 'screen' || space === 'screen')
      ? { worldField: true } : {}),
    ...(context.occluders?.length && { occluders: context.occluders }),
    sceneId: context.sceneId, ...(cameraTrack && { cameraTrack, cameraScene }),
    ...(context.cameraView && { cameraView: context.cameraView }), ...(cameraCancels?.length && { cameraCancels }),
    ...(effect.timeline.shakeMix && { shakeMix: effect.timeline.shakeMix }), ...(Object.keys(clocks).length && { clocks }),
    ...(flight && { flight: { launch: flight.launch, end: flight.end, landing: flight.landing, contacts: flight.contacts, branches: flight.branches } }),
    ...(effect.buses?.length && { buses: Object.fromEntries(effect.buses.map((bus) => [bus.audioGroup, bus])) }),
    ...(reportedMarkers.size && { markers: [...reportedMarkers].map(([name, timeMs]) => ({ name, timeMs })) }),
    ...(states.length && { states }), ...(transitionWindows.length && { transitionWindows }), ...(decisions.length && { transitionDecisions: decisions }),
    ...(phases.length && { phases }), ...(motions.length && { motions, motionByName, joints,
      zones: (effect.zones ?? []).filter((zone) => motionByName.has(zone.motion)).flatMap((zone) => spansFor(zone).flatMap((span) => {
        const at = cueStart(zone, span);
        return at < span.end ? [{ ...zone, at, lifetime: zone.onState || zone.onPhase ? Math.min(zone.lifetime, span.end - at) : zone.lifetime }] : [];
      })) }), ...(bindings.length && { parameterBindings: bindings }), ...(Object.keys(effect.inputs ?? {}).length && { parameterValues: lookup.trace() }) };
}

export function valueAt(event, property, age, fallback = event[property]) {
  const initial = keyedValue(event, property, age, fallback);
  const curve = property === 'gain' ? event.gainCurve : property === 'opacity' ? event.opacityCurve : property === 'size' ? event.sizeCurve : undefined;
  if (!curve || initial === undefined) return initial;
  const value = initial * curveAt(curve, age / event.lifetime);
  return property === 'size' ? value : Math.max(0, Math.min(1, value));
}

function keyedValue(event, property, age, fallback) {
  const keys = event.curves?.[property];
  if (!keys?.length) return fallback;
  if (property === 'color' || property === 'coreColor') {
    let previous = { at: 0, value: fallback ?? keys[0].value };
    for (const key of keys) {
      if (age < key.at) {
        const ratio = Math.max(0, (age - previous.at) / (key.at - previous.at));
        return mixHexColor(previous.value, key.value, easings[key.ease](ratio));
      }
      previous = key;
    }
    return previous.value;
  }
  const units = property === 'opacity' || property === 'gain' ? 0.01 : 1;
  let previous = { at: 0, value: (fallback ?? keys[0].value * units) / units };
  for (const key of keys) {
    if (age < key.at) {
      const ratio = Math.max(0, (age - previous.at) / (key.at - previous.at));
      return (previous.value + (key.value - previous.value) * easings[key.ease](ratio)) * units;
    }
    previous = key;
  }
  return previous.value * units;
}

function recordHold(holds, at, hold, policy) {
  if (!hold) return;
  const active = holds.filter((span) => at < span.end);
  if (policy === 'replace') for (const span of active) span.end = at;
  if (policy && policy !== 'replace' && active.length) {
    const first = active[0];
    const end = Math.max(...active.map((span) => span.end));
    first.end = policy === 'extend' ? end + hold : Math.max(end, at + hold);
    for (const span of active.slice(1)) span.end = at;
    return;
  }
  holds.push({ at, end: at + hold });
}

export function impactAt(plan, milliseconds) {
  const time = playheadTime(plan, milliseconds);
  const frozenAt = (holds) => holds?.find(({ at, end }) => at <= time && time < end)?.at ?? time;
  let frozen = frozenAt(plan.visualHolds);
  const motionTime = frozenAt(plan.motionHolds);
  let offsetX = 0;
  let offsetY = 0;
  let active = 0, strongest = -1, priority = -Infinity;
  for (const impact of plan.impacts ?? []) {
    const elapsed = time - impact.at;
    if (elapsed < 0) break;
    if (time >= (impact.attackEnd ?? Infinity)) continue;
    if (!plan.visualHolds && !impact.motion && elapsed < impact.hold) frozen = Math.min(frozen, impact.at);
    if (impact.cameraView && impact.cameraView !== plan.cameraView) continue;
    const cameraElapsed = clockElapsed(plan.clocks?.camera, impact.at, time);
    const strength = impact.shake * Math.max(0, 1 - cameraElapsed / (impact.shakeDecay ?? 220));
    const phase = cameraElapsed * (impact.shakeRate == null ? 0.16 : impact.shakeRate * Math.PI / 500);
    if (!strength) continue;
    let x, y;
    if (impact.shakeAngle == null) {
      x = Math.sin(phase) * strength;
      y = Math.cos(phase * (0.23 / 0.16)) * strength * 0.45;
    } else {
      const angle = impact.shakeAngle * Math.PI / 180;
      x = Math.cos(angle) * Math.cos(phase) * strength;
      y = Math.sin(angle) * Math.cos(phase) * strength;
    }
    active++;
    if (plan.shakeMix === 'priority' || plan.shakeMix === 'max') {
      const weight = plan.shakeMix === 'priority' ? impact.shakePriority ?? 0 : 0;
      if (weight > priority || weight === priority && strength > strongest) {
        strongest = strength;
        priority = weight;
        offsetX = x;
        offsetY = y;
      }
    } else {
      offsetX += x;
      offsetY += y;
    }
  }
  if (plan.shakeMix === 'average' && active > 1) { offsetX /= active; offsetY /= active; }
  return { time: frozen, offsetX, offsetY, ...(plan.motionHolds && motionTime !== frozen && { motionTime }) };
}

export function presentationClocks(plan, milliseconds) {
  const wall = playheadTime(plan, milliseconds);
  const impact = impactAt(plan, wall);
  return { wall, visual: clockElapsed(plan.clocks?.visual, 0, impact.time),
    motion: clockElapsed(plan.clocks?.motion, 0, impact.motionTime ?? impact.time), camera: clockElapsed(plan.clocks?.camera, 0, wall) };
}

export function playheadTime(plan, milliseconds) {
  if (milliseconds <= 0) return 0;
  return plan.loop ? milliseconds % plan.duration : Math.min(plan.duration, milliseconds);
}

export function visibleEvents(plan, milliseconds) {
  return visibilityAt(plan, milliseconds).visible;
}

function firstAtOrAfter(events, time) {
  let left = 0;
  let right = events.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (events[middle].time < time) left = middle + 1;
    else right = middle;
  }
  return left;
}

export function segmentActive(event, age) {
  if (!event.segments) return true;
  return event.segments.some(({ at, length, active, sprite }) => !sprite && active && age >= at && age < at + length)
    || event.segments.every(({ sprite }) => sprite);
}

export function visibilityAt(plan, milliseconds, camera = plan.camera, stateTime = milliseconds, onlyVisual, { profile, viewport, countParticles } = {}) {
  const time = playheadTime(plan, milliseconds);
  const freeze = playheadTime(plan, stateTime) - time;
  const events = plan.visualEvents ?? plan.events;
  const window = plan.visualWindow ?? plan.duration;
  const result = [];
  const budget = renderBudget(plan, profile);
  const domainViewport = new Map();
  const outsideDomain = (event, at) => {
    const domain = event.domain && plan.domainTimeline?.domains[event.domain];
    if (!domain || !event.clipArea || !viewport || domain.space === 'screen') return false;
    if (!domainViewport.has(event.domain)) {
      const bounds = domainBounds(domainShapesAt(domain, at, plan.domainScene, viewport));
      domainViewport.set(event.domain, !bounds || bounds.x + bounds.width < viewport.x || bounds.x > viewport.x + viewport.width ||
        bounds.y + bounds.height < viewport.y || bounds.y > viewport.y + viewport.height);
    }
    return domainViewport.get(event.domain);
  };
  let culled = 0;
  function collect(at, clockEvents = events, wall = false) {
    for (let index = firstAtOrAfter(clockEvents, at - window); index < clockEvents.length; index++) {
      let event = clockEvents[index];
      const wallAge = at - event.time;
      if (wallAge < 0) break;
      if (Boolean(event.screenWall) !== wall) continue;
      const replacement = event.segments?.find(({ at: start, length, sprite }) => sprite && wallAge >= start && wallAge < start + length);
      if (replacement) event = { ...event, visual: 'sprite', sprite: replacement.sprite, spriteStart: event.time + replacement.at,
        spriteEnd: event.time + replacement.at + replacement.length };
      if (onlyVisual && event.visual !== onlyVisual && !(onlyVisual === 'flash' && event.visual === 'hitwash')) continue;
      if (event.stateEnd !== undefined && at + (wall ? 0 : freeze) >= event.stateEnd) continue;
      if (event.visual !== 'none' && wallAge < (event.visualDuration ?? event.activeFor ?? event.lifetime) && segmentActive(event, wallAge)) {
        const age = wall ? wallAge : clockElapsed(plan.clocks?.visual, event.time, at, plan.loop ? plan.duration : undefined);
        if (age >= (event.activeFor ?? event.lifetime)) continue;
        if (event.spaceMask && !spatialMaskAllows(plan, event, spatialPlacement(plan, event, age, at % plan.duration))) continue;
        if (budget.cull && (outsideDomain(event, at) || (!event.domain && event.visual !== 'beam' &&
          !event.trackedAttachment && outsideWorldViewport(event, viewport)))) culled++;
        else result.push({ event, age, ...(replacement && { spriteAge: wall ? at - event.spriteStart
          : clockElapsed(plan.clocks?.visual, event.spriteStart, at, plan.loop ? plan.duration : undefined),
          spriteDuration: wall ? replacement.length : clockElapsed(plan.clocks?.visual, event.spriteStart, event.spriteEnd, plan.loop ? plan.duration : undefined) }) });
      }
    }
  }
  if (plan.loop && time < window) collect(time + plan.duration);
  collect(time);
  if (plan.screenWallEvents) {
    const wall = playheadTime(plan, stateTime);
    if (plan.loop && wall < window) collect(wall + plan.duration, plan.screenWallEvents, true);
    collect(wall, plan.screenWallEvents, true);
  }
  const total = result.length + culled;
  if (result.some(({ event }) => event.visual === 'decal' && event.decalGroup)) {
    const decals = result.filter(({ event }) => event.visual === 'decal' && event.decalGroup)
      .sort((left, right) => (right.event.priority ?? 0) - (left.event.priority ?? 0) || left.age - right.age);
    const seen = new Map(), excluded = new Set();
    for (const item of decals) {
      const { decalGroup, decalLimit = 12 } = item.event;
      const previous = seen.get(decalGroup) ?? { size: 0, limit: decalLimit };
      if (previous.size >= previous.limit) excluded.add(item);
      else { previous.size++; seen.set(decalGroup, previous); }
    }
    for (let index = result.length - 1; index >= 0; index--) if (excluded.has(result[index])) result.splice(index, 1);
  }
  if (!countParticles && !budget.particles && !budget.far &&
    !result.some(({ event }) => event.visual === 'particles' && (preciseParticles(event) || event.lodCoverage))
    && (result.length <= (budget.layers ?? result.length) || !result.some(({ event }) => event.priority))) {
    return { total, ...(culled && { culled }), visible: result.length > budget.layers ? result.slice(-budget.layers) : result };
  }
  const ranked = result.map(({ event, age }, order) => ({ event, age, order, distance: budget.far && camera ? distance(camera, event) : 0 }));
  ranked.sort((a, b) => (b.event.priority ?? 0) - (a.event.priority ?? 0)
    || (budget.far ? a.distance - b.distance : 0) || b.order - a.order);
  let remaining = budget.particles ?? Infinity;
  let particles = 0;
  let omittedParticles = 0;
  const selected = ranked.slice(0, budget.layers ?? ranked.length);
  for (const item of selected) {
    const event = item.event;
    if (event.visual !== 'particles') continue;
    const size = valueAt(event, 'size', item.age);
    const points = preciseParticles(event) ? particleStates({ ...event, size, color: valueAt(event, 'color', item.age),
      direction: valueAt(event, 'direction', item.age, event.direction ?? 0) + (event.facingOffset ?? 0) },
    item.age / event.lifetime, undefined, false, undefined, event) : undefined;
    const amount = points?.length ?? event.amount ?? 17;
    const falloff = budget.far > budget.near ? Math.min(1, Math.max(0.2, (budget.far - item.distance) / (budget.far - budget.near))) : 1;
    const viewportArea = (viewport?.width ?? plan.width) * (viewport?.height ?? plan.height);
    const coverage = event.lodCoverage && viewportArea > 0 ? Math.min(1, Math.max(0.15, 400 * size ** 2 / viewportArea / event.lodCoverage)) : 1;
    const budgeted = Math.min(remaining, Math.floor(amount * Math.min(falloff, coverage)));
    remaining -= budgeted;
    particles += budgeted;
    omittedParticles += amount - budgeted;
    if (points) item.particlePoints = amount === budgeted ? points : points.slice(0, budgeted);
    else if (amount !== budgeted) item.event = { ...event, amount: budgeted };
  }
  const visible = selected.sort((a, b) => a.order - b.order).map(({ event, age, particlePoints }) =>
    ({ event, age, ...(particlePoints && { particlePoints }) }));
  return { total, particles, omittedParticles, visible, ...(culled && { culled }) };
}
