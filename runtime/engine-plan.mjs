import { planRuntime, runtimeMarkers } from './runtime.mjs';
import { planPackSequence } from './pack-runtime.mjs';
import { resolvePackAsset } from './pack.mjs';
import { readRuntimePack } from './pack-payload.mjs';
import { opticsAt } from './optics.mjs';
import { cameraAt } from './camera.mjs';
import { lightsAt } from './lighting.mjs';
import { motionFrameAt, motionPoseAt, worldMotionPose } from './motion.mjs';
import { activeMotionTime } from './motion-state.mjs';
import { engineStageCoordinates } from './engine-units.mjs';
import { impactAt, presentationClocks, visibilityAt } from './timeline.mjs';
import { spatialPlacement, spatialRibbonPoints } from './spatial-stage.mjs';
import { ribbonMesh } from './ribbon.mjs';

function directorFor(plan, time) {
  if (!plan.cameraTrack && !plan.captions && !plan.interruption && !plan.events.some(({ visual }) => visual === 'light')) return undefined;
  return { ...(plan.cameraTrack && { cameraTrack: plan.cameraTrack }), ...(plan.captions && { captions: plan.captions }),
    ...(plan.cameraView && { cameraView: plan.cameraView }), ...(plan.cameraCancels && { cameraCancels: plan.cameraCancels }),
    ...(plan.shakeMix && { shakeMix: plan.shakeMix }),
    ...(plan.interruption && { interruption: plan.interruption }),
    ...(time >= 0 && { camera: cameraAt(plan, time), lights: lightsAt(plan, time),
      ...(plan.cameraScene && { clocks: presentationClocks(plan, time) }) }) };
}

function actorFor(plan, time) {
  if (!plan.actor) return undefined;
  const parts = time === undefined ? undefined : plan.motions.flatMap((motion) => {
    const local = activeMotionTime(motion, time);
    if (local === undefined) return [];
    const pose = motionPoseAt(motion, time, local);
    const frame = motionFrameAt(motion, local, pose);
    return [{ name: motion.name, sprite: motion.sprite, equipment: motion.equipment, frame: frame?.id ?? pose.frame,
      layer: (motion.layer ?? 0) + (pose.layer ?? 0) + (frame?.layer ?? 0), ...worldMotionPose(motion, time, local, undefined, pose) }];
  });
  return { ...plan.actor, ...(parts && { parts }) };
}

function engineEvent(cue) {
  const { name, time, delay, activeFor, stateEnd, visual, audio, x, y, fromX, fromY, gain, gainScale, color, size, seed, flightHit } = cue;
  const feedback = visual === 'screen' ? { kind: cue.screenKind ?? 'border', amount: cue.screenAmount ?? 65, direction: cue.direction,
    ...(cue.screenScope && { scope: cue.screenScope }), ...(cue.screenFrames && { frames: cue.screenFrames }),
    ...(cue.screenMotion !== undefined && { cameraMotion: cue.screenMotion }) }
    : visual === 'decal' ? { kind: cue.decalKind ?? 'scorch', width: cue.decalWidth, depth: cue.decalDepth, fade: cue.decalFade,
      group: cue.decalGroup, limit: cue.decalLimit, direction: (cue.direction ?? 0) + (cue.facingOffset ?? 0) + (cue.surfaceAligned ? 90 : 0) }
      : visual === 'hitwash' ? { kind: cue.washKind ?? 'solid', width: cue.washWidth, motion: cue.motion,
        repeat: cue.flashRepeat, recovery: cue.flashRecovery, fallback: cue.flashFallback } : undefined;
  const light = visual === 'light' ? { role: cue.lightRole ?? 'foreground', intensity: cue.lightIntensity ?? cue.bloom ?? 90,
    angle: cue.lightAngle, direction: (cue.direction ?? 0) + (cue.facingOffset ?? 0), anchor: cue.anchor, curves: cue.curves } : undefined;
  const spatial = audio !== 'none' && cue.placement ? {
    ...cue.placement, near: cue.audioDistance?.[0] ?? 0, far: cue.audioDistance?.[1] ?? 0,
    panStrength: (cue.spatialPan ?? 0) * cue.placement.width / 100,
    lowPassHz: Math.min(cue.filter === 'lowpass' ? cue.cutoff ?? 1800 : 20000, cue.placement.occludedCutoff ?? 20000),
  } : undefined;
  const sampleLoop = audio === 'sample' && cue.sampleLoop ? { start: cue.sampleLoopIn, end: cue.sampleLoopOut, crossfade: cue.sampleLoopFade,
    resume: Boolean(cue.sampleResume), elapsedMs: cue.sampleElapsed ?? 0, releaseMs: cue.sampleReleaseAt ?? -1,
    paused: Boolean(cue.ambientPaused), rate: cue.ambientRate ?? 1 } : undefined;
  return { name, timeMs: time, audioAtMs: time + (delay ?? 0), durationMs: Math.min(activeFor, (stateEnd ?? Infinity) - time),
    visual, audio, x, y, fromX, fromY, gain: gain * (gainScale ?? 1), color, size, seed, ...(flightHit && { flightHit }),
    ...(audio !== 'none' && { audioGroup: cue.audioGroup, ...(cue.sample && { sample: cue.sample }), ...(cue.instrument && { instrument: cue.instrument, pitch: cue.pitch }) }),
    ...(spatial && { spatial }), ...(cue.sampleBlend && { sampleBlend: cue.sampleBlend }),
    ...(cue.beamHit && { beamHit: cue.beamHit }),
    ...(cue.domainCrossing && { domainCrossing: cue.domainCrossing }),
    ...(cue.spatialContact && { spatialContact: cue.spatialContact }),
    ...(cue.duelFadeStart != null && { fade: { startMs: cue.duelFadeStart, endMs: cue.duelFadeEnd } }),
    ...(sampleLoop && { sampleLoop }),
    ...(feedback && { feedback: { ...feedback, opacity: cue.opacity, curves: cue.curves,
      space: cue.space ?? (visual === 'screen' ? 'screen' : 'world'), layer: cue.layer ?? 0 } }), ...(light && { light }) };
}

export function engineSpatialFrame(plan, time, engine = 'web', pixelsPerUnit) {
  if (!plan.spatial) return undefined;
  const impact = impactAt(plan, time);
  const motion = impact.motionTime ?? impact.time;
  const rows = [];
  for (const { event, age } of visibilityAt(plan, impact.time, plan.camera, time).visible) {
    const placement = spatialPlacement(plan, event, age, motion);
    if (!placement) continue;
    const points = event.visual === 'ribbon' && spatialRibbonPoints(plan, event, motion);
    const mesh = points?.length ? ribbonMesh(points, event.tailWidth ?? 2, event.trailWidth ?? 12, {
      repeat: event.ribbonRepeat, offset: -(event.ribbonScroll ?? 0) * age / 1000,
      join: event.ribbonJoin, widthCurve: event.ribbonWidthCurve, roll: event.ribbonRoll,
      headCap: event.ribbonHeadCap, tailCap: event.ribbonTailCap,
    }) : undefined;
    rows.push({ name: event.name, anchor: event.spaceTrack, visual: event.visual, ...placement,
      engine: engineStageCoordinates(engine, placement.source, pixelsPerUnit),
      ...(mesh && { mesh: { faces: mesh, doubleSided: true, textureUnits: 'px' } }) });
  }
  return { projection: plan.spatial.projection, rows };
}

function enginePack(payload, options) {
  const pack = readRuntimePack(payload);
  if (options.asset) {
    const { asset, inputs, variant } = resolvePackAsset(pack, options.asset, options);
    return planEngineEvent(asset.effect, { ...options, inputs, variant, preset: undefined });
  }
  if (!options.sequence) throw new RangeError('Choose a named pack asset or sequence.');
  const soundHistory = options.soundHistory instanceof Map ? options.soundHistory : new Map(
    (Array.isArray(options.soundHistory) ? options.soundHistory : [])
      .filter(({ pool, takes }) => pack.pools.has(pool) && Array.isArray(takes))
      .map(({ pool, takes }) => [pool, takes.filter((name) => typeof name === 'string').slice(-32)]),
  );
  const sequence = planPackSequence(pack, options.sequence, {
    ...options, makePayload: (asset) => asset.effect, bindings: options.overrides, soundHistory,
  });
  const events = sequence.instances.flatMap((instance) => instance.plan.events.flatMap((cue) => {
    const time = cue.time + instance.at;
    if (time >= instance.end) return [];
    const event = engineEvent({ ...cue, time, gain: cue.gain * instance.gain * (sequence.buses[cue.audioGroup]?.gain ?? 100) / 100,
      stateEnd: Math.min(instance.end, instance.at + (cue.stateEnd ?? Infinity)) });
    if (event.audioAtMs >= instance.end || sequence.buses[cue.audioGroup]?.mute || instance.plan.buses?.[cue.audioGroup]?.mute) event.audio = 'none';
    return [{ ...event, asset: instance.asset, step: instance.step, instance: instance.id, tune: instance.tune }];
  })).sort((a, b) => a.timeMs - b.timeMs);
  const markers = sequence.markers.map((marker) => ({ ...marker, name: marker.step + '.' + marker.name }));
  const time = options.sampleAtMs;
  const optics = time === undefined ? undefined : sequence.instances.filter(({ at, end }) => time >= at && time < end)
    .flatMap(({ at, plan, step, asset }) => opticsAt(plan, time - at).map((item) => ({ ...item, step, asset })));
  const directors = sequence.instances.flatMap(({ plan, at, end, step }) => {
    const director = directorFor(plan, time >= at && time < end ? time - at : undefined);
    return director ? [{ step, at, end, ...director }] : [];
  });
  return { version: 1, durationMs: sequence.duration, width: options.scene?.width ?? 360, height: options.scene?.height ?? 200,
    loop: false, markers, events, voiceLimit: sequence.voiceLimit, buses: sequence.buses,
    soundHistory: [...soundHistory].map(([pool, takes]) => ({ pool, takes })), ...(optics && { optics }),
    ...(directors.length && { directors }) };
}

export function planEngineEvent(payload, options = {}) {
  if (options.sampleAtMs !== undefined && (!Number.isFinite(options.sampleAtMs) || options.sampleAtMs < 0)) throw new RangeError('Use a nonnegative sampleAtMs.');
  if (payload?.kind === 'gspec-pack') return enginePack(payload, options);
  const plan = planRuntime(payload, options);
  const director = directorFor(plan, options.sampleAtMs);
  const actor = actorFor(plan, options.sampleAtMs);
  return {
    version: 1, durationMs: plan.duration, width: plan.width, height: plan.height, loop: plan.loop,
    markers: runtimeMarkers(plan, payload.spriteClips),
    events: plan.events.map(engineEvent),
    ...(plan.flight && { flight: plan.flight }),
    ...(plan.beamDuel && { beamDuel: {
      startMs: plan.beamDuel.start, stopMs: plan.beamDuel.stop, endMs: plan.beamDuel.end, samples: plan.beamDuel.points,
    } }),
    ...(plan.spatial && { spatial: options.sampleAtMs === undefined ? { projection: plan.spatial.projection,
      tracks: plan.spatial.tracks, contacts: plan.spatial.contacts }
      : engineSpatialFrame(plan, options.sampleAtMs, options.engine ?? 'web', options.pixelsPerUnit) }),
    ...(plan.music && { music: plan.music }),
    ...(actor && { actor }),
    ...(plan.areaPhases && { areaPhases: plan.areaPhases }),
    ...(plan.areaShapes && { areaShapes: plan.areaShapes }),
    ...(plan.domainTimeline && { domains: plan.domainTimeline.domains, domainCrossings: plan.domainTimeline.crossings }),
    ...(plan.states && { states: plan.states }),
    ...(options.sampleAtMs !== undefined && { optics: opticsAt(plan, options.sampleAtMs) }),
    ...(director && { director }),
  };
}

export function planEngineJSON(payloadJSON, optionsJSON = '{}') {
  try {
    return JSON.stringify(planEngineEvent(JSON.parse(payloadJSON), JSON.parse(optionsJSON)));
  } catch (error) {
    return JSON.stringify({ error: error.message });
  }
}
