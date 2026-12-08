import { planTimeline, segmentActive } from './timeline.mjs';
import { gameParameters, sceneFromGameEvent } from './game-event.mjs';
import { clockElapsed, wallDuration } from './clocks.mjs';
import { reference } from './parameters.mjs';
import { echoFields } from './spec.mjs';
import { withVoiceCaptions } from './audio-sync.mjs';

const withoutSourceLine = ({ line, component, ...item }) => item;
const v3Cue = (cue) => ['force', 'fire', 'frost', 'lightning', 'breakage', 'friction', 'step', 'flyby', 'mechanism', 'blade', 'charge', 'energy',
  'water', 'wind', 'toxicity', 'storm'].includes(cue.audio) ||
  ['ribbon', 'flame', 'smear', 'beam', 'weather', 'hitwash', 'decal', 'screen', 'letters', 'crystal', 'grade', 'billboard', 'depthFog'].includes(cue.visual)
  || ['mask', 'annulus', 'front', 'chain'].includes(cue.target) || ['domain', 'attackPhase', 'duringDuel', 'onBeamContact', 'anchorTo', 'beamWidthCurve', 'beamTurbulence', 'beamResponse',
    'onElementContact', 'conductive', 'boltJitter', 'vortexDensity', 'vortexHeight', 'vortexProfile', 'particleWorld', 'emitterSpacing',
    'spaceTrack', 'spaceDepth', 'spaceHeight', 'onSpatialContact', 'ringCameraAlign', 'surfaceTilt', 'spaceMask', 'screenFrames', 'screenScope', 'cameraView',
    'sampleContact', 'sampleLoopPhase', 'sampleExitPhase', 'audioFollow', 'audioLocale', 'roomEarly', 'roomLate', 'sampleAttackSpan', 'textureRegions',
    'arcMode', 'arcCoreThickness', 'smearMinSpeed', 'drive', 'soundStage', 'sampleCrossfade', 'sampleChannels', 'sampleRepeat', 'emission', 'density', 'densityCurve',
    'tileResponse', 'areaInclude', 'areaExclude', 'areaStencil', 'waveGroup', 'waveMerge', 'breathSweep', 'emitterTime', 'emitterCurve', 'particleLife',
    'vortexStrength', 'surfaceAngle', 'surfaceMode', 'contactEmit', 'contactScale', 'expireEmit', 'spawnFrom', 'maskChannel', 'maskMode', 'maskWith',
    'drag', 'windX', 'windY', 'speedBias', 'particleHeading', 'surfaceResponses', 'lodCoverage', 'ringAspect',
    'particleScaleCurve', 'particleOpacityCurve', 'particleSpinCurve', 'particleColorCurve',
    'pixelSnap', 'edgeLight', 'flashFallback', 'ringMode', 'soundMaterial', 'resonanceMix', 'impactScale', 'crackle', 'stressCurve',
    'electricHum', 'iceCrystal', 'iceAir', 'doppler', 'scrape', 'thunderDistance', 'flashRepeat', 'flashRecovery', 'space',
    'attackSpan', 'bodySpan', 'tailSpan', 'attackLevel', 'bodyLevel', 'tailLevel', 'partials', 'textureSample',
    'distanceGainCurve', 'distanceCutoffCurve', 'distanceWidthCurve', 'farWidth', 'spatialPan', 'audioSpace', 'reverbSend',
    'sampleLoopIn', 'sampleLoopOut', 'sampleLoopFade', 'sampleReleaseAt', 'sampleResume', 'ambientCurve', 'everyJitter',
    'trimSnap', 'removeDC', 'noiseGate', 'eqLow', 'eqHigh', 'compression', 'occlusion', 'audioClock',
    'endScale', 'endColor', 'endOpacity', 'swirl', 'opacityCurve', 'sizeCurve', 'gainCurve', ...echoFields].some((field) => cue[field] != null);

export function serializeRuntime(effect, { variant, preset, inputs = {}, scene = {}, spriteClips, spriteFiles, spriteMasks, audioFiles, channels = 'both' } = {}) {
  const equipment = preset === undefined ? undefined : namedPreset(effect, preset);
  const parameterized = channels !== 'both' || effect.flight || effect.music || effect.motionclip || effect.actor || scene.attack ||
    effect.impacts?.some(({ attackPhase, cameraView }) => attackPhase || cameraView) || effect.captions?.length ||
    effect.timeline.cancelSignal || effect.timeline.skipSignal || effect.timeline.secondaryLimit || effect.timeline.shakeMix ||
    effect.derived?.length || effect.constraints?.length || effect.timeline.seedScope || Object.keys(spriteMasks ?? {}).length || Object.values(effect.inputs ?? {}).some(({ type, unit }) => type || unit) ||
    effect.roots?.length || effect.phases?.length || effect.fields?.length || effect.motionMarks?.length || effect.markers?.some(({ sync }) => sync) || effect.motions?.some(({ stride }) => stride) ||
    effect.joints?.some(({ mirrorAnchor }) => mirrorAnchor) || effect.transitions?.some(({ priority, blendTime, enterAt }) => priority || blendTime || enterAt) ||
    effect.buses?.some(({ ceiling, voiceLimit }) => ceiling || voiceLimit) || effect.cues.some(v3Cue) || effect.variants?.some(({ overrides }) => v3Cue(overrides)) ||
    [...(effect.markers ?? []), ...(effect.poses ?? []), ...(effect.motions ?? [])]
      .some((row) => Object.values(row).some((value) => typeof value === 'string' && reference.test(value)));
  return {
    version: parameterized ? 3 : 2, name: effect.name, timeline: effect.timeline, inputs: effect.inputs,
    cues: effect.cues.map(withoutSourceLine), keyframes: (effect.keyframes ?? []).map(withoutSourceLine),
    impacts: (effect.impacts ?? []).map(withoutSourceLine), variants: (effect.variants ?? []).map(withoutSourceLine),
    selection: { variant: variant === undefined ? equipment?.variant ?? 'base' : variant, inputs: { ...equipment?.inputs, ...inputs },
      scene, ...(preset && { preset }), ...(channels !== 'both' && { channels }) },
    ...(effect.presets?.length && { presets: effect.presets.map(withoutSourceLine) }),
    ...(effect.derived?.length && { derived: effect.derived.map(withoutSourceLine) }),
    ...(effect.constraints?.length && { constraints: effect.constraints.map(withoutSourceLine) }),
    ...(effect.flight && { flight: withoutSourceLine(effect.flight) }),
    ...(effect.music && { music: effect.music, patterns: effect.patterns.map(withoutSourceLine) }),
    ...(effect.motionclip && { motionclip: effect.motionclip, cels: effect.cels.map(withoutSourceLine) }),
    ...(effect.actor && { actor: effect.actor, equipment: (effect.equipment ?? []).map(withoutSourceLine),
      actorViews: (effect.actorViews ?? []).map(withoutSourceLine),
      ...(effect.outfits?.length && { outfits: effect.outfits.map(withoutSourceLine) }) }),
    ...(effect.markers?.length && { markers: effect.markers.map(withoutSourceLine) }),
    ...(effect.motions?.length && { motions: effect.motions.map(withoutSourceLine), poses: effect.poses.map(withoutSourceLine) }),
    ...(effect.roots?.length && { roots: effect.roots.map(withoutSourceLine) }),
    ...(effect.phases?.length && { phases: effect.phases.map(withoutSourceLine) }),
    ...(effect.fields?.length && { fields: effect.fields.map(withoutSourceLine) }),
    ...(effect.motionMarks?.length && { motionMarks: effect.motionMarks.map(withoutSourceLine) }),
    ...(effect.joints?.length && { joints: effect.joints.map(withoutSourceLine) }),
    ...(effect.zones?.length && { zones: effect.zones.map(withoutSourceLine) }),
    ...(effect.clocks?.length && { clocks: effect.clocks.map(withoutSourceLine) }),
    ...(effect.buses?.length && { buses: effect.buses.map(withoutSourceLine) }),
    ...(effect.cameraKeys?.length && { cameraKeys: effect.cameraKeys.map(withoutSourceLine) }),
    ...(effect.captions?.length && { captions: effect.captions.map(withoutSourceLine) }),
    ...(effect.markerOrders?.length && { markerOrders: effect.markerOrders.map(withoutSourceLine) }),
    ...(effect.segments?.length && { segments: effect.segments.map(withoutSourceLine) }),
    ...(effect.machine && { machine: effect.machine, states: effect.states.map(withoutSourceLine), transitions: effect.transitions.map(withoutSourceLine) }),
    ...(spriteClips && Object.keys(spriteClips).length > 0 && { spriteClips }),
    ...(spriteFiles && Object.keys(spriteFiles).length > 0 && { spriteFiles }),
    ...(spriteMasks && Object.keys(spriteMasks).length > 0 && { spriteMasks }),
    ...(audioFiles && Object.keys(audioFiles).length > 0 && { audioFiles }),
  };
}

export function runtimeMarkers(plan, clips = {}) {
  const clock = plan.clocks?.visual;
  const spriteMarkers = plan.events.flatMap((event) => (clips[event.sprite]?.markers ?? []).flatMap(({ name, time }) => {
    if (time >= event.activeFor) return [];
    const limit = Math.min(event.visualDuration ?? Infinity, plan.duration - event.time);
    if (clockElapsed(clock, event.time, event.time + limit) <= time) return [];
    const scheduled = clock ? wallDuration(clock, event.time, time, limit) : time;
    if (!segmentActive(event, scheduled)) return [];
    return [{ name, cue: event.name, event: event.id, timeMs: Math.round((event.time + scheduled) * 1e6) / 1e6 }];
  }));
  return [...(plan.markers ?? []), ...spriteMarkers].sort((a, b) => a.timeMs - b.timeMs);
}

export function namedPreset(effect, name) {
  const preset = effect.presets?.find((entry) => entry.name === name);
  if (!preset) throw new RangeError(`Unknown GSpec preset: ${name}`);
  return preset;
}

export function planRuntime(payload, { scene, event, inputs = {}, variant, preset, audioAssets } = {}) {
  if (![1, 2, 3].includes(payload.version) || !payload.timeline || !Array.isArray(payload.cues)) {
    throw new TypeError('Unsupported GSpec runtime payload.');
  }
  const equipment = preset === undefined ? undefined : namedPreset(payload, preset);
  const selected = variant === undefined ? equipment?.variant ?? payload.selection?.variant ?? 'base' : variant;
  if (selected !== 'base' && !payload.variants?.some(({ name }) => name === selected)) {
    throw new RangeError(`Unknown GSpec variant: ${selected}`);
  }
  const values = { ...(equipment ? equipment.inputs : payload.selection?.inputs), ...inputs };
  const context = sceneFromGameEvent(event, scene ?? payload.selection?.scene);
  for (const name of gameParameters) {
    if ((Number.isFinite(event?.[name] ?? scene?.[name]) || name === 'strength' && (event?.attack || scene?.attack)) && !Object.hasOwn(inputs, name)
      && !Object.hasOwn(equipment?.inputs ?? {}, name)) delete values[name];
  }
  const compiled = planTimeline({ ...payload, inputs: payload.inputs ?? {} }, context, values, {
    variant: selected, spriteClips: payload.spriteClips, spriteMasks: payload.spriteMasks,
  });
  const plan = audioAssets ? withVoiceCaptions(compiled, audioAssets) : compiled;
  if (payload.selection?.channels === 'visual') {
    const events = plan.events.filter(({ visual }) => visual !== 'none').map((event) => ({ ...event, audio: 'none' }));
    return { ...plan, events, visualEvents: events.filter(({ activeFor }) => activeFor > 0) };
  }
  if (payload.selection?.channels === 'audio') {
    const events = plan.events.filter(({ audio }) => audio !== 'none').map((event) => ({ ...event, visual: 'none' }));
    return { ...plan, events, visualEvents: [], visualWindow: 0, motions: [], zones: [] };
  }
  return plan;
}
