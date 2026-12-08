import { attackOutcomes, attackPhases, beamContactKinds, contactKinds, domainCrossingKinds, flightContactKinds, spatialContactKinds } from './game-event.mjs';
import { blockChildren, closestSetting, quotedText, readStructure, sourceRows } from './spec-structure.mjs';
import { triangulateOutline } from './area.mjs';
import { footwearKinds, soundSurfaces, surfaceStates } from './sound-materials.mjs';
import { soundRooms } from './sound-space.mjs';
import { musicModes, musicTiming, musicVoices, readScoreNote, readScorePattern } from './score.mjs';
import { clipPlayback } from './motion-clip.mjs';
import { actorDirections } from './actor-rig.mjs';
import { demoSpritePath } from './demo-character.mjs';
import { colorValue, convertParameter, declareInput, evaluateFormula, inputTypes, inputUnits, readCurve, readInputValue, reference, resolveParameters } from './parameters.mjs';
import { compileCueGroups } from './grouped-cues.mjs';

const ranges = {
  speed: [1, 120, 'tiles/s'],
  duration: [10, 3000, 'ms'],
  width: [0.25, 8, 'tiles'],
  from: [20, 4000, 'Hz'],
  to: [20, 4000, 'Hz'],
  noise: [0, 100, '%'],
  windup: [100, 2000, 'ms'],
  hitstop: [0, 200, 'ms'],
  shake: [0, 12, 'px'],
  sparks: [0, 160, ''],
  afterglow: [0, 2500, 'ms'],
  bolts: [1, 18, ''],
  reach: [1, 29, 'tiles'],
  stagger: [0, 240, 'ms'],
  forks: [0, 9, ''],
  at: [0, 120000, 'ms'],
  every: [0, 120000, 'ms'],
  everyJitter: [0, 30000, 'ms'],
  length: [1, 120000, 'ms'],
  lifetime: [1, 120000, 'ms'],
  size: [1, 2048, 'px'],
  count: [1, 500, ''],
  seed: [0, 4294967295, ''],
  opacity: [0, 100, '%'],
  weight: [0, 100, '%'],
  lightIntensity: [0, 200, '%'],
  lightAngle: [1, 180, 'deg'],
  spread: [0, 2048, 'px'],
  gain: [0, 100, '%'],
  pitch: [20, 5000, 'Hz'],
  amount: [0, 500, ''],
  direction: [-360, 360, 'deg'],
  cone: [0, 360, 'deg'],
  speedMin: [0, 2000, 'px/s'],
  speedMax: [0, 2000, 'px/s'],
  gravity: [-3000, 3000, 'px/s2'],
  spin: [-1440, 1440, 'deg/s'],
  lifeSpread: [0, 95, '%'],
  drag: [0, 99, '%'],
  windX: [-3000, 3000, 'px/s2'],
  windY: [-3000, 3000, 'px/s2'],
  weatherCount: [1, 700, ''],
  weatherSpeed: [-600, 800, 'px/s'],
  weatherLength: [0.5, 360, 'px'],
  weatherWind: [-640, 640, 'px/s'],
  weatherGust: [0, 640, 'px/s'],
  weatherGustPeriod: [100, 30000, 'ms'],
  weatherEdgeFade: [0, 400, 'px'],
  weatherVariation: [0, 100, '%'],
  weatherDensityMin: [0, 200, '%'],
  weatherDensityMax: [0, 200, '%'],
  weatherAccumulation: [0, 100, '%'],
  weatherFogHeight: [1, 100, '%'],
  thunderDistance: [0, 40000, 'px'],
  thunderSpeed: [1, 10000, 'px/s'],
  speedBias: [-100, 100, '%'],
  lodCoverage: [0, 100, '%'],
  thickness: [0.25, 128, 'px'],
  arcCoreThickness: [0, 128, 'px'],
  boundaryBreak: [0, 100, '%'],
  boundaryDrawTime: [1, 120000, 'ms'],
  ringAspect: [8, 100, '%'],
  ribbonRoll: [-100, 100, '%'],
  ribbonScroll: [-600, 600, 'px/s'],
  gradeHue: [-360, 360, 'deg'],
  gradeSaturation: [0, 200, '%'],
  gradeBrightness: [0, 200, '%'],
  safeInset: [0, 42, '%'],
  focusBlur: [0, 28, 'px'],
  focusAperture: [4, 240, 'px'],
  screenFrames: [1, 240, ''],
  screenMotion: [0, 300, '%'],
  shakePriority: [-100, 100, ''],
  spaceDepth: [-1024, 4096, 'px'],
  spaceHeight: [0, 4096, 'px'],
  depthBlur: [0, 48, 'px'],
  depthTravelX: [-2000, 2000, 'px/s'],
  depthTravelY: [-2000, 2000, 'px/s'],
  heightSpeed: [-1500, 2500, 'px/s'],
  heightGravity: [1, 4000, 'px/s2'],
  heightBounce: [0, 99, '%'],
  heightFriction: [0, 100, '%'],
  maskMinHeight: [0, 4096, 'px'],
  maskMaxHeight: [0, 4096, 'px'],
  billboardSides: [2, 12, ''],
  ribbonTwist: [-1440, 1440, 'deg'],
  ringCameraAlign: [0, 100, '%'],
  bendDensity: [0, 250, '%'],
  dropletGravity: [0, 160, '%'],
  dropletSplit: [0, 100, '%'],
  crystalBranches: [0, 10, ''],
  crystalFacet: [8, 85, 'deg'],
  crystalShine: [-360, 360, 'deg'],
  weatherWake: [0, 360, 'px'],
  weatherSnowStreak: [0, 100, '%'],
  glyphSpacing: [0, 128, 'px'],
  trailLength: [0, 2048, 'px'],
  bloom: [0, 128, 'px'],
  hold: [0, 2000, 'ms'],
  delay: [0, 10000, 'ms'],
  attack: [0, 10000, 'ms'],
  release: [0, 10000, 'ms'],
  cutoff: [20, 20000, 'Hz'],
  farCutoff: [20, 20000, 'Hz'],
  farGain: [0, 100, '%'],
  pan: [-100, 100, '%'],
  tune: [-24, 24, 'st'],
  pitchJitter: [0, 12, 'st'],
  gainJitter: [0, 100, '%'],
  duck: [0, 100, '%'],
  cooldown: [0, 10000, 'ms'],
  priority: [-100, 100, ''],
  minImpact: [0, 20000, 'px/s'],
  minStress: [0, 500, '%'],
  offsetX: [-2048, 2048, 'px'],
  offsetY: [-2048, 2048, 'px'],
  offset: [-120000, 120000, 'ms'],
  x: [-4096, 4096, 'px'],
  y: [-4096, 4096, 'px'],
  elevation: [0, 4096, 'px'],
  angle: [-360, 360, 'deg'],
  scale: [1, 400, '%'],
  frame: [1, 4096, ''],
  layer: [-100, 100, ''],
  radius: [1, 1024, 'px'],
  rate: [5, 400, '%'],
  ramp: [0, 60000, 'ms'],
  sampleStart: [0, 120000, 'ms'],
  sampleEnd: [1, 120000, 'ms'],
  sampleLoopIn: [0, 23040000, ''],
  sampleLoopOut: [2, 23040000, ''],
  sampleLoopFade: [0, 11520000, ''],
  sampleReleaseAt: [0, 120000, 'ms'],
  sampleCrossfade: [0, 5000, 'ms'],
  drive: [0, 100, '%'],
  attackLevel: [0, 200, '%'],
  bodyLevel: [0, 200, '%'],
  tailLevel: [0, 200, '%'],
  attackSpan: [4, 1200, 'ms'],
  bodySpan: [12, 3600, 'ms'],
  tailSpan: [16, 8000, 'ms'],
  toneMix: [0, 100, '%'],
  noiseMix: [0, 100, '%'],
  textureGain: [0, 150, '%'],
  textureGrain: [6, 160, 'ms'],
  textureTune: [-24, 24, 'st'],
  sampleAttackSpan: [1, 600, 'ms'],
  sampleAttackTune: [-24, 24, 'st'],
  sampleContact: [0, 120000, 'ms'],
  sampleLoopPhase: [0, 23040000, ''],
  sampleExitPhase: [0, 23040000, ''],
  roomEarly: [0, 200, '%'],
  roomLate: [0, 200, '%'],
  repeatOffset: [0, 120000, 'ms'],
  markerGap: [0, 120000, 'ms'],
  revision: [1, 100000, ''],
  chargeLevel: [0, 100, '%'],
  pulseRate: [1, 100, 'Hz'],
  duelMod: [0, 100, '%'],
  burstRate: [0, 240, 'Hz'],
  stereoSpread: [0, 100, '%'],
  stormDirect: [0, 160, '%'],
  stormReflections: [0, 160, '%'],
  minSpeed: [0, 6000, 'px/s'],
  lock: [0, 120000, 'ms'],
  buffer: [0, 3000, 'ms'],
  areaWidth: [1, 4096, 'px'],
  areaHeight: [1, 4096, 'px'],
  echoCount: [1, 16, ''],
  echoGap: [1, 1000, 'ms'],
  echoLife: [1, 4000, 'ms'],
  echoEndScale: [0, 200, '%'],
  echoDistance: [0.5, 2048, 'px'],
  echoBreakDistance: [1, 4096, 'px'],
  smearWindow: [1, 250, 'ms'],
  smearStretch: [100, 400, '%'],
  smearMinSpeed: [0, 4000, 'px/s'],
  stride: [1, 4096, 'px'],
  blendTime: [0, 2000, 'ms'],
  blendHold: [0, 2000, 'ms'],
  exitAt: [0, 120000, 'ms'],
  enterAt: [0, 120000, 'ms'],
  occurrence: [1, 64, ''],
  fps: [1, 240, ''],
  bpm: [30, 300, ''],
  beat: [0, 1200, ''],
  sectionBars: [1, 64, ''],
  alternateEvery: [1, 64, ''],
  transpose: [-36, 36, ''],
  gate: [5, 160, '%'],
  loopFrom: [1, 4096, ''],
  loopTo: [1, 4096, ''],
  cel: [1, 4096, ''],
  repeat: [1, 32, ''],
  exposure: [1, 120000, 'ms'],
  speedReference: [1, 6000, 'px/s'],
  upperArm: [1, 1024, 'px'],
  forearm: [1, 1024, 'px'],
  reachX: [-1024, 1024, 'px'],
  reachY: [-1024, 1024, 'px'],
  cycleRate: [10, 400, '%'],
  floor: [0, 4096, 'px'],
  bounce: [0, 95, '%'],
  friction: [0, 100, '%'],
  impactSparks: [0, 8, ''],
  parallax: [0, 200, '%'],
  visualLimit: [1, 2000, ''],
  voiceLimit: [1, 128, ''],
  particleLimit: [1, 40000, ''],
  secondaryLimit: [1, 4000, ''],
  particleRadius: [0, 64, 'px'],
  emitterSpacing: [1, 256, 'px'],
  emitterCurvature: [0, 300, '%'],
  flashLimit: [0, 1000, '%'],
  flashRepeat: [1, 12, ''],
  washWidth: [0.5, 24, 'px'],
  decalWidth: [0.5, 512, 'px'],
  decalDepth: [0.5, 256, 'px'],
  decalLimit: [1, 100, ''],
  decalFade: [0, 100, '%'],
  screenAmount: [0, 100, '%'],
  lodNear: [0, 4096, 'px'],
  lodFar: [0, 4096, 'px'],
  flightSpeed: [1, 6000, 'px/s'],
  flightRadius: [0, 128, 'px'],
  spiralTurns: [0.25, 8, ''],
  spiralRadius: [0, 360, 'px'],
  branchSpeed: [1, 6000, 'px/s'],
  branchRange: [1, 4096, 'px'],
  homingDelay: [0, 10000, 'ms'],
  turnRate: [1, 1440, 'deg/s'],
  shakeAngle: [-360, 360, 'deg'],
  shakeRate: [1, 120, 'Hz'],
  shakeDecay: [1, 2000, 'ms'],
  innerRadius: [0, 4096, 'px'],
  frontSpeed: [1, 6000, 'px/s'],
  beamRange: [1, 4096, 'px'],
  beamBounces: [0, 8, ''],
  beamBranches: [0, 4, ''],
  beamBranchAt: [1, 99, '%'],
  beamBranchAngle: [1, 120, 'deg'],
  beamPulse: [0, 100, '%'],
  beamTurbulence: [0, 80, 'px'],
  beamResponse: [0, 1200, 'ms'],
  anchorSpan: [1, 4096, 'px'],
  beamPulseRate: [0.1, 30, 'Hz'],
  chainRange: [1, 4096, 'px'],
  breathSweep: [-720, 720, 'deg'],
  breathCone: [0, 150, 'deg'],
  breathTipWidth: [0, 500, 'px'],
  breathPulses: [1, 12, ''],
  breathDensity: [0, 300, '%'],
  minTravel: [0, 2048, 'px'],
  mergeWindow: [0, 10000, 'ms'],
  warning: [0, 10000, 'ms'],
  activeFor: [1, 10000, 'ms'],
  linger: [0, 10000, 'ms'],
  emitterTime: [1, 10000, 'ms'],
  particleLife: [1, 10000, 'ms'],
  vortexX: [-4096, 4096, 'px'],
  vortexY: [-4096, 4096, 'px'],
  vortexVX: [-6000, 6000, 'px/s'],
  vortexVY: [-6000, 6000, 'px/s'],
  vortexRadius: [1, 4096, 'px'],
  vortexStrength: [-6000, 6000, 'px/s'],
  vortexHeight: [1, 4096, 'px'],
  vortexDensity: [0, 400, '%'],
  surfaceAngle: [-180, 180, 'deg'],
  contactEmit: [0, 32, ''],
  contactScale: [0, 100, '%'],
  expireEmit: [0, 32, ''],
  sparkLife: [10, 1500, 'ms'],
  edgeLight: [0, 100, '%'],
  maskThreshold: [0, 100, '%'],
  resonanceMix: [0, 100, '%'],
  impactScale: [0, 100, '%'],
  impactReference: [1, 6000, 'px/s'],
  stepSpeed: [0, 6000, 'px/s'],
  stepWeight: [0, 160, '%'],
  contactForce: [0, 150, '%'],
  takeCount: [1, 8, ''],
  takeSpread: [0, 100, '%'],
  crackle: [0, 100, '%'],
  electricHum: [0, 100, '%'],
  iceCrystal: [0, 100, '%'],
  iceAir: [0, 100, '%'],
  doppler: [0, 24, 'st'],
  scrape: [0, 100, '%'],
  trimSnap: [0, 35, 'ms'],
  noiseGate: [-100, 0, 'dB'],
  eqLow: [-24, 24, 'dB'],
  eqHigh: [-24, 24, 'dB'],
  compression: [0, 100, '%'],
  compressAt: [-72, 0, 'dB'],
  ceiling: [1, 100, '%'],
  farWidth: [0, 100, '%'],
  spatialPan: [0, 100, '%'],
  reverbSend: [0, 100, '%'],
  occlusion: [0, 100, '%'],
  occlusionCutoff: [20, 12000, 'Hz'],
  flightRange: [1, 4096, 'px'],
  arcHeight: [-1024, 1024, 'px'],
  curveOffset: [-1024, 1024, 'px'],
  control1x: [-4096, 4096, 'px'],
  control1y: [-4096, 4096, 'px'],
  control2x: [-4096, 4096, 'px'],
  control2y: [-4096, 4096, 'px'],
  splitDistance: [0, 4096, 'px'],
  splitTime: [0, 120000, 'ms'],
  branchAngle: [1, 120, 'deg'],
  burstSize: [1, 64, ''],
  trailWidth: [0.25, 128, 'px'],
  tailWidth: [0, 128, 'px'],
  ribbonTime: [10, 2500, 'ms'],
  ribbonSamples: [2, 64, ''],
  ribbonSpacing: [0.5, 180, 'px'],
  ribbonLightLimit: [1, 100, '%'],
  ribbonBreak: [1, 180, 'deg'],
  ribbonRepeat: [4, 240, 'px'],
  endScale: [0, 400, '%'],
  endOpacity: [0, 100, '%'],
  swirl: [0, 150, 'px'],
  swirlRate: [0.1, 30, 'Hz'],
  flameLength: [8, 768, 'px'],
  flameWidth: [1, 180, 'px'],
  coreWidth: [1, 100, '%'],
  flameBend: [-180, 180, 'px'],
  flameCoreLife: [1, 100, '%'],
  flameBackOpacity: [0, 100, '%'],
  breathDeflection: [0, 100, '%'],
  boltJitter: [0, 96, 'px'],
};

export const keyProperties = ['size', 'opacity', 'bloom', 'direction', 'gain', 'pitch', 'color', 'coreColor',
  'flameLength', 'flameWidth', 'flameBend', 'breathCone', 'breathTipWidth', 'breathSweep', 'breathDensity', 'thickness', 'beamRange', 'beamPulse', 'lightIntensity'];
export const echoFields = ['echoMode', 'echoClock', 'echoFadeClock', 'echoHold', 'echoLife', 'echoDistance', 'echoBreakDistance',
  'echoFade', 'echoTint', 'echoEndTint', 'echoEndScale', 'echoSpace'];

const beamFields = ['beamFrom', 'beamTo', 'beamRange', 'beamMode', 'beamBounces', 'beamBranches', 'beamBranchAt', 'beamBranchAngle',
  'beamPulse', 'beamPulseRate', 'beamMaterialRules', 'beamWidthCurve', 'beamTurbulence', 'beamResponse'];
const breathFields = ['breathSweep', 'sweepMode', 'breathCone', 'breathTipWidth', 'breathPulses', 'breathDensity', 'breathProfile', 'breathCollision',
  'flameCoreLife', 'flameCoreProfile', 'flameRimProfile', 'flameBackOpacity', 'breathDeflection'];
const weatherFields = ['weatherKind', 'weatherShelterRule', 'weatherCount', 'weatherSpeed', 'weatherLength', 'weatherWind',
  'weatherGust', 'weatherGustPeriod', 'weatherEdgeFade', 'weatherDensity', 'weatherVariation', 'weatherAccumulation', 'weatherDepositCurve', 'weatherFogHeight', 'weatherWorld', 'weatherSplash',
  'weatherWake', 'weatherSnowStreak', 'weatherDensityMin', 'weatherDensityMax'];
const feedbackFields = ['flashRepeat', 'flashRecovery', 'washKind', 'washWidth', 'decalKind', 'decalWidth', 'decalDepth',
  'decalGroup', 'decalLimit', 'decalFade', 'screenKind', 'screenAmount', 'screenFrames', 'screenMotion', 'screenScope', 'space'];
const spatialVisualFields = ['depthBlur', 'depthShadow', 'billboardSides', 'ribbonTwist', 'ringCameraAlign', 'surfaceTilt'];
const spatialPlacementFields = ['spaceTrack', 'spaceDepth', 'spaceHeight', 'depthCurve', 'heightCurve', 'spaceMask', 'maskMinHeight', 'maskMaxHeight',
  'depthTravelX', 'depthTravelY', 'heightSpeed', 'heightGravity', 'heightBounce', 'heightFriction'];
const visualFields = ['visual', 'color', 'size', 'opacity', 'blend', 'thickness', 'trailLength', 'bloom', 'text', 'glyphOrder', 'glyphMotion', 'glyphSpacing',
  'sizeCurve', 'opacityCurve', 'ringMode', 'ringAspect', 'arcMode', 'arcCoreThickness', 'boltJitter', 'boundaryDirection', 'boundaryBreak', 'boundaryDrawTime',
  'crystalBranches', 'crystalFacet', 'crystalShine',
  'trailWidth', 'tailWidth', 'tailColor', 'ribbonTime', 'ribbonSamples', 'ribbonSpacing', 'ribbonBreak', 'ribbonStyle', 'ribbonJoin', 'ribbonRepeat',
  'ribbonEdge', 'ribbonHeadCap', 'ribbonTailCap', 'ribbonGroup', 'ribbonLightLimit', 'ribbonResample', 'ribbonWidthCurve', 'ribbonRoll', 'ribbonScroll',
  'endColor', 'endScale', 'endOpacity', 'swirl', 'swirlRate',
  'flameLength', 'flameWidth', 'coreWidth', 'coreColor', 'flameBend',
  'amount', 'direction', 'cone', 'speedMin', 'speedMax', 'gravity', 'spin', 'lifeSpread', 'shape', 'flashShape', 'sprite', 'motion', 'echoCount', 'echoGap',
  ...echoFields, ...weatherFields, ...feedbackFields, 'smearWindow', 'smearStretch', 'smearMinSpeed', 'floor', 'bounce', 'friction', 'impactSparks', 'layer', 'parallax',
  'lightIntensity', 'lightAngle', 'lightRole', 'gradeScope', 'gradeHue', 'gradeSaturation', 'gradeBrightness', ...spatialVisualFields];
const audioFields = ['audio', 'audioGroup', 'gain', 'gainCurve', 'gainJitter', 'pitch', 'pitchJitter', 'sample', 'sampleSet', 'sampleStart', 'sampleEnd',
  'delay', 'thunderDistance', 'thunderSpeed', 'attack', 'release',
  'filter', 'cutoff', 'pan', 'tune', 'sampleLoop', 'sampleCrossfade', 'sampleChannels', 'sampleRepeat', 'soundStage', 'drive',
  'sampleLoopIn', 'sampleLoopOut', 'sampleLoopFade', 'sampleReleaseAt', 'sampleResume', 'ambientCurve',
  'attackLevel', 'bodyLevel', 'tailLevel', 'attackSpan', 'bodySpan', 'tailSpan', 'attackCurve', 'bodyCurve', 'tailCurve',
  'toneMix', 'noiseMix', 'toneCurve', 'noiseCurve', 'resonanceCurve', 'partials',
  'textureSample', 'textureStage', 'textureGain', 'textureGrain', 'textureTune', 'textureCurve', 'textureRegions',
  'sampleAttackSpan', 'sampleAttackTune', 'strikeTone', 'waterTone', 'windTone', 'toxicTone', 'chargeLevel', 'pulseRate', 'duelMod',
  'burstRate', 'burstCurve', 'stereoSpread', 'stormDirect', 'stormReflections', 'sampleContact', 'sampleLoopPhase', 'sampleExitPhase',
  'audioFollow', 'roomEarly', 'roomLate', 'audioLocale',
  'soundMaterial', 'resonanceMix', 'impactScale', 'impactReference', 'stressCurve', 'crackle', 'electricHum', 'iceCrystal', 'iceAir', 'doppler', 'scrape',
  'footwear', 'surfaceState', 'stepSpeed', 'stepWeight', 'stepPhase', 'contactForce', 'propAction', 'takeCount', 'takeSpread',
  'trimSnap', 'removeDC', 'noiseGate', 'eqLow', 'eqHigh', 'compression', 'compressAt', 'occlusion', 'occlusionCutoff', 'audioClock',
  'mute', 'duck', 'duckGroups', 'cooldown', 'audioDistance', 'farGain', 'farCutoff', 'farSample', 'farWidth', 'spatialPan',
  'distanceGainCurve', 'distanceCutoffCurve', 'distanceWidthCurve', 'audioSpace', 'reverbSend'];
const sharedFields = ['at', 'offset', 'every', 'everyJitter', 'count', 'target', 'anchor', 'spread', 'areaWidth', 'areaHeight', 'outline', 'lifetime', 'when', 'material', 'contact', 'minImpact', 'minStress', 'flightOnly', 'flightContact',
  'innerRadius', 'frontSpeed', 'areaInclude', 'areaExclude', 'areaStencil', 'stencilMode', 'clipArea', 'chainRange', 'chainRule', 'tileResponse', 'waveGroup', 'waveMerge', 'mergeWindow',
  'field', 'fieldPhase', 'attackPhase', 'attackOutcome', 'duringDuel', 'onBeamContact', 'domain', 'onDomainCrossing', 'onElementContact', 'onSpatialContact',
  ...beamFields, ...breathFields, 'folder', 'spawnFrom', 'spawnOn',
  'density', 'densityCurve', 'emission', 'burstSize', 'minTravel', 'spawnContact',
  'facing', 'offsetX', 'offsetY', 'overlap', 'sync', 'priority', 'throughWalls', 'throughLevels', 'tileMaterial', 'speaker', 'onState', 'onPhase', 'stopWithState', 'follow',
  'anchorTo', 'anchorSpan', 'domainFollow', 'conductive', 'cameraView', 'enabled', 'repeatOffset', ...spatialPlacementFields];
const cueSettings = [...sharedFields, ...visualFields, ...audioFields];
const extendedParticleFields = ['emitterTime', 'emitterCurve', 'particleLife', 'particleWorld', 'particleRadius',
  'emitterSpacing', 'emitterWidthCurve', 'emitterCurvature', 'vortexX', 'vortexY', 'vortexVX', 'vortexVY',
  'vortexRadius', 'vortexStrength', 'vortexHeight', 'vortexDensity', 'vortexProfile', 'surfaceAngle', 'surfaceMode', 'contactEmit', 'contactScale', 'expireEmit', 'sparkLife',
  'drag', 'windX', 'windY', 'speedBias', 'particleHeading', 'surfaceResponses', 'lodCoverage',
  'particleScaleCurve', 'particleOpacityCurve', 'particleSpinCurve', 'particleColorCurve',
  'pixelSnap', 'edgeLight', 'maskChannel', 'maskMode', 'maskWith', 'maskOp', 'maskThreshold', 'flashFallback', 'bendDensity', 'dropletGravity', 'dropletSplit'];
cueSettings.push(...extendedParticleFields);
const particleSettings = ['amount', 'shape', 'direction', 'cone', 'speedMin', 'speedMax', 'gravity', 'spin', 'lifeSpread',
  'floor', 'bounce', 'friction', 'impactSparks', 'endColor', 'endOpacity', 'endScale', 'swirl', 'swirlRate',
  ...extendedParticleFields.filter((key) => !key.startsWith('mask') && key !== 'flashFallback')];
export const specScopes = {
  cue: {
    timing: ['at', 'sync', 'offset', 'count', 'every', 'everyJitter', 'lifetime', 'emission', 'burstSize', 'minTravel', 'overlap', 'onState', 'onPhase',
      'stopWithState', 'field', 'fieldPhase', 'attackPhase', 'attackOutcome', 'duringDuel', 'onBeamContact', 'domain', 'onDomainCrossing', 'onElementContact',
      'onSpatialContact', 'cameraView', 'flightOnly', 'priority', 'spawnFrom', 'spawnOn', 'spawnContact'],
    placement: ['target', 'anchor', 'anchorTo', 'anchorSpan', 'domainFollow', 'offsetX', 'offsetY', 'spread', 'areaWidth', 'areaHeight', 'outline', 'facing', 'follow',
      'frontSpeed', 'innerRadius', 'areaInclude', 'areaExclude', 'areaStencil', 'stencilMode', 'clipArea', 'chainRange', 'chainRule', 'waveGroup', 'waveMerge', 'mergeWindow', 'tileResponse',
      'throughWalls', 'throughLevels', 'tileMaterial', 'conductive', 'density', 'densityCurve', 'flightContact', ...spatialPlacementFields],
    visual: [...visualFields, ...extendedParticleFields, ...beamFields, ...breathFields],
    audio: audioFields,
  },
  visual: {
    particles: particleSettings,
    mask: ['sprite', ...extendedParticleFields.filter((key) => key.startsWith('mask'))],
  },
  audio: {
    envelope: ['attack', 'delay', 'release', 'gainCurve'],
    sample: ['sample', 'sampleSet', 'sampleStart', 'sampleEnd', 'sampleLoop', 'sampleCrossfade', 'sampleChannels', 'sampleRepeat',
      'sampleLoopIn', 'sampleLoopOut', 'sampleLoopFade', 'sampleReleaseAt', 'sampleResume', 'trimSnap', 'tune', 'sampleAttackSpan', 'sampleAttackTune',
      'sampleContact', 'sampleLoopPhase', 'sampleExitPhase'],
  },
  cuegroup: { defaults: cueSettings.filter((key) => !['enabled', 'repeatOffset'].includes(key)) },
};
specScopes.override = specScopes.cue;
export const materials = ['stone', 'metal', 'wood', 'dirt', 'water', 'glass'];

const parameters = {
  pulse: ['color', 'speed', 'duration', 'width'],
  sound: ['wave', 'from', 'to', 'duration', 'noise'],
  cinematic: ['windup', 'hitstop', 'shake', 'sparks', 'afterglow'],
  storm: ['bolts', 'reach', 'stagger', 'forks'],
  input: ['name', 'default', 'min', 'max', 'step', 'type', 'unit', 'choices', 'label', 'description', 'group', 'visibleWhen', 'binding', 'private'],
  derive: ['name', 'unit', 'value'],
  require: ['name', 'left', 'op', 'right'],
  timeline: ['length', 'loop', 'seed', 'seedScope', 'fps', 'visualLimit', 'voiceLimit', 'particleLimit', 'secondaryLimit', 'flashLimit', 'lodNear', 'lodFar', 'shakeMix',
    'cancelSignal', 'skipSignal'],
  template: ['phase', 'tags', 'requires', 'exportMarkers', 'compatibleAnchors', 'exportInputs', 'exportValues', 'revision'],
  use: ['as', 'path', 'sync', 'anchor', 'inputs', 'revision'],
  cue: ['name', ...cueSettings],
  cuegroup: ['name', 'enabled'],
  repeat: ['name', 'offsets'],
  order: ['name', 'ordered', 'markerGap'],
  variant: ['name', 'cue', ...cueSettings],
  preset: ['name', 'variant', 'inputs', 'extends', 'overlays'],
  key: ['cue', 'property', 'at', 'value', 'formula', 'ease'],
  impact: ['at', 'hold', 'shake', 'sync', 'offset', 'onState', 'onPhase', 'attackPhase', 'attackOutcome', 'motion', 'actors', 'holdPolicy', 'freeze', 'shakeAngle', 'shakeRate', 'shakeDecay', 'shakePriority', 'cameraView'],
  marker: ['name', 'at', 'sync', 'offset', 'beat'],
  music: ['bpm', 'meter', 'rootNote', 'mode', 'initial', 'sectionBars'],
  pattern: ['name', 'instrument', 'notes', 'alternate', 'alternateEvery', 'transpose', 'musicStates', 'gain', 'pan', 'gate'],
  motion: ['name', 'target', 'anchor', 'sprite', 'size', 'color', 'layer', 'playback', 'flip', 'visible', 'stride', 'partJoints', 'equipmentSlot', 'viewSet', 'speedReference', 'partSlot', 'tintChannel', 'footLock', 'reachTo', 'reachX', 'reachY', 'upperArm', 'forearm', 'elbowSide', 'cycleRate'],
  actor: ['facings'],
  equipment: ['name', 'slot', 'sprite', 'mirrorSprite', 'hides', 'blocks'],
  outfit: ['name', 'extends', 'wear', 'swatches'],
  actorview: ['name', 'viewSet', 'viewDirection', 'poseFrom', 'sprite', 'flip', 'layer', 'x', 'y'],
  motionclip: ['motion', 'clipPlayback', 'loopFrom', 'loopTo'],
  cel: ['frame', 'exposure', 'repeat'],
  clipmark: ['name', 'cel', 'offset'],
  pose: ['motion', 'at', 'sync', 'offset', 'x', 'y', 'angle', 'scale', 'frame', 'ease', 'layer', 'plant', 'stitch'],
  root: ['motion', 'at', 'sync', 'offset', 'x', 'y', 'ease'],
  phase: ['name', 'motion', 'at', 'length'],
  field: ['name', 'at', 'sync', 'offset', 'warning', 'activeFor', 'linger', 'startSignal', 'stopSignal', 'damageArea', 'visualArea'],
  motionmark: ['name', 'motion', 'motionEvent', 'occurrence'],
  flight: ['motion', 'launch', 'land', 'flightSpeed', 'flightRange', 'flightPath', 'arcHeight', 'curveOffset', 'orient',
    'control1x', 'control1y', 'control2x', 'control2y', 'branches', 'splitBy', 'splitDistance', 'splitTime', 'branchAngle',
    'flightSpeedCurve', 'flightRadius', 'turnRate', 'homingDelay', 'spiralTurns', 'spiralRadius', 'branchSpeed', 'branchRange', 'branchSpeedCurve'],
  joint: ['name', 'motion', 'x', 'y', 'anchor', 'mirrorAnchor'],
  zone: ['name', 'motion', 'x', 'y', 'radius', 'at', 'sync', 'lifetime', 'role', 'onState', 'onPhase'],
  clock: ['channel', 'at', 'length', 'rate', 'ramp', 'pitchMode', 'variant'],
  bus: ['audioGroup', 'gain', 'mute', 'ceiling', 'voiceLimit'],
  machine: ['initial'],
  state: ['name', 'motion', 'lock'],
  transition: ['fromState', 'toState', 'when', 'minSpeed', 'buffer', 'windows', 'priority', 'blendTime', 'blendHold', 'exitAt', 'enterAt'],
  camera: ['at', 'sync', 'offset', 'x', 'y', 'scale', 'angle', 'color', 'opacity', 'ease', 'cameraGroup', 'weight', 'cameraView',
    'frameFrom', 'frameTo', 'safeInset', 'cameraCut', 'focusAnchor', 'focusBlur', 'focusAperture'],
  caption: ['at', 'sync', 'offset', 'text', 'speaker', 'duration', 'captionPosition', 'captionCue', 'locale'],
  segment: ['cue', 'at', 'length', 'active', 'sprite'],
  scene: ['name', 'background', 'cameraMode', 'cameraTarget', 'scale'],
  cast: ['name', 'sceneName', 'sceneRole', 'character', 'x', 'y', 'scale', 'angle', 'flip', 'anchor', 'socket', 'align', 'anchorClock', 'elevation', 'actionMarker', 'groundMode'],
};

const integerSettings = new Set(['sparks', 'bolts', 'reach', 'forks', 'count', 'seed', 'amount', 'visualLimit', 'voiceLimit', 'particleLimit', 'secondaryLimit', 'priority', 'frame', 'layer', 'echoCount', 'impactSparks', 'burstSize', 'ribbonSamples', 'occurrence', 'fps', 'contactEmit', 'expireEmit', 'billboardSides', 'screenFrames', 'shakePriority']);
for (const field of ['beamBounces', 'beamBranches', 'breathPulses', 'weatherCount', 'flashRepeat', 'decalLimit', 'takeCount',
  'sampleLoopIn', 'sampleLoopOut', 'sampleLoopFade', 'sampleLoopPhase', 'sampleExitPhase', 'sectionBars', 'alternateEvery', 'transpose', 'loopFrom', 'loopTo', 'repeat', 'cel', 'crystalBranches', 'revision']) integerSettings.add(field);
const repeatable = new Set(['input', 'derive', 'require', 'cue', 'variant', 'preset', 'key', 'impact', 'marker', 'motion', 'pose', 'root', 'phase',
  'field', 'motionmark', 'joint', 'zone', 'clock', 'bus', 'state', 'transition', 'camera', 'caption', 'segment', 'pattern', 'cel', 'clipmark', 'equipment', 'actorview', 'outfit', 'scene', 'cast', 'order']);
const parameterCommands = new Set(['cue', 'variant', 'motion', 'pose', 'root', 'marker', 'flight', 'impact', 'cast', 'joint']);
const parameterChoices = new Set(['blend', 'shape', 'flashShape', 'ease', 'playback', 'facing', 'flightPath', 'splitBy', 'emission', 'density', 'weatherShelterRule',
  'strikeTone', 'waterTone', 'windTone', 'toxicTone',
  'beamMode', 'chainRule', 'sweepMode', 'breathProfile', 'ribbonStyle', 'ribbonJoin', 'surfaceMode', 'particleHeading', 'maskChannel', 'maskMode', 'maskOp', 'flashFallback', 'soundMaterial', 'audioClock', 'sampleChannels',
  'echoMode', 'echoClock', 'echoFadeClock', 'echoHold', 'echoFade', 'echoSpace', 'stencilMode', 'waveMerge', 'weatherKind',
  'washKind', 'decalKind', 'screenKind', 'space', 'lightRole', 'soundStage', 'textureStage', 'footwear', 'surfaceState', 'stepPhase', 'propAction', 'audioSpace']);
const colorFields = new Set(['color', 'endColor', 'tailColor', 'coreColor', 'echoTint', 'echoEndTint']);
const curveFields = new Set(['sizeCurve', 'opacityCurve', 'gainCurve', 'flightSpeedCurve', 'branchSpeedCurve', 'emitterCurve', 'densityCurve', 'stressCurve',
  'particleScaleCurve', 'particleOpacityCurve', 'particleSpinCurve', 'particleColorCurve', 'weatherDensity', 'weatherDepositCurve', 'flashRecovery',
  'attackCurve', 'bodyCurve', 'tailCurve', 'toneCurve', 'noiseCurve', 'resonanceCurve', 'textureCurve', 'burstCurve',
  'distanceGainCurve', 'distanceCutoffCurve', 'distanceWidthCurve', 'ambientCurve', 'beamWidthCurve', 'ribbonWidthCurve',
  'flameCoreProfile', 'flameRimProfile', 'vortexProfile', 'emitterWidthCurve', 'depthCurve', 'heightCurve']);
const booleanSettings = new Set(['loop', 'sampleLoop', 'sampleResume', 'mute', 'throughWalls', 'throughLevels', 'flip', 'active', 'stopWithState', 'follow', 'flightOnly', 'plant', 'stitch',
  'orient', 'tileResponse', 'pixelSnap', 'removeDC', 'breathCollision', 'clipArea', 'weatherWorld', 'weatherSplash', 'visible', 'ribbonResample', 'duringDuel', 'domainFollow',
  'conductive', 'particleWorld', 'depthShadow', 'surfaceTilt', 'audioFollow', 'private']);
const enumValues = {
  background: ['stage', 'none'],
  sceneRole: ['caster', 'target', 'ally'],
  cameraMode: ['track', 'fixed', 'follow'],
  groundMode: ['stage', 'surface'],
  align: ['foot', 'anchor'],
  anchorClock: ['pose', 'action'],
  visible: ['true', 'false'],
  plant: ['true', 'false'],
  stitch: ['true', 'false'],
  audioFollow: ['true', 'false'],
  private: ['true', 'false'],
  loop: ['true', 'false'],
  sampleLoop: ['true', 'false'],
  sampleResume: ['true', 'false'],
  mute: ['true', 'false'],
  filter: ['none', 'lowpass', 'highpass'],
  target: ['origin', 'line', 'area', 'annulus', 'front', 'sector', 'box', 'polygon', 'nearest', 'chain', 'attached', 'screen', 'terrain', 'impact', 'propagate', 'board-line', 'world-field', 'flight-branches', 'flight-contacts', 'mask'],
  spawnOn: ['collision', 'expired'],
  spawnContact: ['first', 'repeat', 'all'],
  particleWorld: ['true', 'false'],
  tileResponse: ['true', 'false'],
  conductive: ['true', 'false'],
  chainRule: ['nearest', 'farthest', 'sequence'],
  fieldPhase: ['warning', 'active', 'linger'],
  beamMode: ['blocked', 'pass', 'reflect'],
  sweepMode: ['once', 'return', 'pulse'],
  breathProfile: ['flame', 'frost', 'poison', 'steam'],
  ribbonStyle: ['ribbon', 'thin', 'energy', 'echo'],
  ribbonJoin: ['smooth', 'miter', 'bevel'],
  ribbonHeadCap: ['cut', 'round', 'point'],
  ribbonTailCap: ['cut', 'round', 'point'],
  ribbonResample: ['true', 'false'],
  stencilMode: ['include', 'exclude'],
  clipArea: ['true', 'false'],
  weatherKind: ['rain', 'snow', 'dust', 'leaves', 'embers', 'fog'],
  weatherShelterRule: ['union', 'intersection'],
  weatherWorld: ['true', 'false'],
  weatherSplash: ['true', 'false'],
  washKind: ['solid', 'rim', 'sweep'],
  decalKind: ['scorch', 'frost', 'crack', 'wet'],
  screenKind: ['border', 'direction', 'vignette', 'blur', 'invert', 'monochrome', 'speedlines'],
  screenScope: ['scene', 'hud', 'all'],
  cameraCut: ['blend', 'retain', 'clear'],
  shakeMix: ['add', 'average', 'max', 'priority'],
  space: ['world', 'screen', 'attached'],
  lightRole: ['foreground', 'background'],
  gradeScope: ['effect', 'character', 'background'],
  captionPosition: ['top', 'bottom'],
  waveMerge: ['first', 'priority', 'blend'],
  breathCollision: ['true', 'false'],
  surfaceMode: ['bounce', 'slide', 'stick', 'vanish'],
  particleHeading: ['fixed', 'outward', 'inward', 'clockwise', 'counterclockwise', 'mask-normal'],
  maskChannel: ['alpha', 'red', 'green', 'blue', 'luma'],
  maskMode: ['fill', 'invert', 'edge'],
  maskOp: ['intersect', 'union', 'subtract'],
  flashFallback: ['off', 'outline'],
  pixelSnap: ['true', 'false'],
  removeDC: ['true', 'false'],
  audioClock: ['wall', 'follow', 'stretch'],
  material: ['any', ...materials],
  soundMaterial: ['scene', ...soundSurfaces],
  footwear: footwearKinds,
  surfaceState: ['scene', ...surfaceStates],
  stepPhase: ['heel', 'toe', 'both'],
  propAction: ['open', 'slide', 'close'],
  audioSpace: ['scene', ...soundRooms],
  tileMaterial: ['any', ...materials],
  throughWalls: ['true', 'false'],
  throughLevels: ['true', 'false'],
  flip: ['true', 'false'],
  active: ['true', 'false'],
  stopWithState: ['true', 'false'],
  follow: ['true', 'false'],
  flightOnly: ['true', 'false'],
  orient: ['true', 'false'],
  flightContact: ['any', ...flightContactKinds],
  attackPhase: attackPhases,
  attackOutcome: attackOutcomes,
  onBeamContact: beamContactKinds,
  onDomainCrossing: domainCrossingKinds,
  onSpatialContact: spatialContactKinds,
  depthShadow: ['true', 'false'],
  surfaceTilt: ['true', 'false'],
  domainFollow: ['true', 'false'],
  boundaryDirection: ['clockwise', 'counterclockwise'],
  duringDuel: ['true', 'false'],
  flightPath: ['straight', 'arc', 'curve', 'homing', 'spiral'],
  holdPolicy: ['max', 'extend', 'replace'],
  freeze: ['both', 'visual', 'motion', 'none'],
  splitBy: ['distance', 'time', 'contact'],
  phase: ['cast', 'flight', 'impact', 'tail'],
  playback: ['inherit', 'once', 'hold', 'loop', 'pingpong'],
  role: ['contact', 'receiver', 'sensor'],
  channel: ['motion', 'visual', 'camera', 'audio'],
  pitchMode: ['follow', 'keep'],
  facing: ['absolute', 'relative', 'surface', 'socket', 'flight-in', 'flight-out'],
  contact: ['any', ...contactKinds],
  overlap: ['stack', 'restart', 'ignore'],
  glyphMotion: ['rise', 'bounce', 'scatter'],
  visual: ['none', 'boundary', 'crystal', 'grade', 'billboard', 'depthFog', 'ring', 'flash', 'glow', 'light', 'particles', 'trail', 'tracer', 'arc', 'bolt', 'beam', 'rain', 'weather', 'letters',
    'sprite', 'veil', 'afterimage', 'ribbon', 'flame', 'smear', 'hitwash', 'decal', 'screen'],
  echoMode: ['time', 'cel', 'distance'],
  echoClock: ['motion', 'visual', 'wall'],
  echoFadeClock: ['motion', 'visual', 'wall'],
  echoHold: ['freeze', 'continue'],
  echoFade: ['linear', 'out', 'step'],
  echoSpace: ['world', 'screen'],
  motionEvent: ['start', 'apex', 'stop', 'reverse'],
  seedScope: ['asset', 'source', 'cast', 'layer'],
  op: ['lt', 'lte', 'eq', 'gte', 'gt'],
  requires: ['anchor'],
  density: ['even', 'center', 'edge'],
  emission: ['steady', 'single', 'pulse'],
  audio: ['none', 'impact', 'thunder', 'bell', 'rain', 'whoosh', 'sample', 'force', 'fire', 'frost', 'lightning', 'breakage', 'friction', 'step', 'flyby', 'mechanism',
    'blade', 'charge', 'energy', 'water', 'wind', 'toxicity', 'storm'],
  strikeTone: ['thin', 'heavy', 'scrape'],
  waterTone: ['drop', 'wave'],
  windTone: ['gust', 'breeze'],
  toxicTone: ['acid', 'shade'],
  soundStage: ['full', 'attack', 'body', 'tail'],
  textureStage: ['attack', 'body', 'tail'],
  sampleChannels: ['mono', 'stereo', 'left', 'right', 'swap', 'side'],
  sampleRepeat: ['allow', 'avoid'],
  audioGroup: ['fx', 'ambience', 'voice', 'ui', 'music'],
  mode: musicModes,
  instrument: musicVoices,
  clipPlayback,
  viewDirection: actorDirections,
  poseFrom: actorDirections,
  elbowSide: ['up', 'down'],
  blend: ['auto', 'normal', 'add', 'screen', 'multiply'],
  shape: ['streak', 'dot', 'square', 'ring'],
  flashShape: ['radial', 'directional'],
  ringMode: ['expand', 'fixed'],
  arcMode: ['sweep', 'fixed'],
  property: keyProperties,
  ease: ['linear', 'in', 'out', 'smooth', 'step'],
};
const optional = {
  scene: { background: 'stage', cameraMode: 'track', scale: 100 },
  cast: { x: 0, y: 0, scale: 100, angle: 0, flip: false, anchor: 'hand', align: 'foot', anchorClock: 'pose', elevation: 0, groundMode: 'stage' },
  timeline: { loop: false, seed: 1 },
  preset: { variant: 'base', inputs: {} },
  template: { tags: [] },
  music: { meter: [4, 4], mode: 'minor', initial: 'idle', sectionBars: 4 },
  pattern: { gain: 68, pan: 0, transpose: 0, gate: 82, alternateEvery: 4 },
  motionclip: { clipPlayback: 'once' },
  cel: { repeat: 1 },
  clipmark: { offset: 0 },
  actor: { facings: 8 },
  key: { ease: 'linear' },
  impact: { hold: 0, shake: 0, sync: null, onState: null },
  field: { at: 0, warning: 0, linger: 0 },
  motion: { target: 'origin', anchor: null, sprite: null, size: 28, color: '#82DED1', layer: 0, playback: 'inherit', flip: false },
  pose: { sync: null, offset: 0, x: 0, y: 0, angle: 0, scale: 100, frame: null, ease: 'linear' },
  root: { sync: null, offset: 0, x: 0, y: 0, ease: 'linear' },
  motionmark: { occurrence: 1 },
  flight: { flightRange: 360, flightPath: 'straight', arcHeight: 54, curveOffset: 48, orient: true,
    splitBy: 'distance', splitDistance: 85, splitTime: 300, branchAngle: 24 },
  joint: { x: 0, y: 0, anchor: null },
  zone: { x: 0, y: 0, radius: 10, at: 0, sync: null, lifetime: 100, role: 'contact', onState: null },
  clock: { ramp: 0, pitchMode: 'follow' },
  bus: { gain: 100, mute: false },
  state: { lock: 0 },
  transition: { minSpeed: 0, buffer: 0 },
  camera: { sync: null, offset: 0, x: 0, y: 0, scale: 100, color: '#FFFFFF', opacity: 0, ease: 'linear' },
  caption: { sync: null, offset: 0, captionPosition: 'bottom' },
  segment: { active: true },
  cue: { name: '', every: 0, count: 1, target: 'origin', visual: 'none', audio: 'none', color: '#C4ABFF', lifetime: 280,
    size: 16, opacity: 100, spread: 40, areaWidth: null, areaHeight: null, outline: null, gain: 80, pitch: null, sample: null, blend: 'auto', thickness: null, trailLength: null,
    bloom: null, amount: 17, direction: 0, cone: 360, speedMin: null, speedMax: null, gravity: null, spin: 0, lifeSpread: 0, shape: 'streak', flashShape: 'radial',
    delay: 0, attack: 1.67, release: 7.14, filter: 'none', cutoff: 1800, pan: 0, tune: 0, sampleStart: 0, sampleEnd: null, sampleLoop: false, mute: false,
    audioGroup: 'fx', pitchJitter: 0, gainJitter: 0, sampleSet: null, duck: 0, cooldown: 0, priority: 0,
    when: 'any', material: 'any', facing: 'absolute', offsetX: 0, offsetY: 0, overlap: 'stack', sprite: null, sync: null, anchor: null,
    contact: 'any', minImpact: 0, minStress: 0, throughWalls: false, tileMaterial: 'any', speaker: 'any', motion: null, echoCount: 4, echoGap: 32,
    floor: null, bounce: 0, friction: 0, layer: 0, parallax: 100, onState: null, stopWithState: false, follow: true },
};

export class SpecError extends Error {
  constructor(line, message, column = 1, endColumn = column) {
    super(message);
    this.name = 'SpecError';
    this.line = line;
    this.column = column;
    this.endColumn = endColumn;
  }
}

export const effectStatements = Object.freeze(Object.keys(parameters));
export const effectSections = Object.freeze([...new Set(Object.values(specScopes).flatMap(Object.keys))]);

export function effectBlockFields(block, parent) {
  if (block === 'variant') return { keys: [], children: ['cue'] };
  const kind = block === 'cue' && parent === 'variant' ? 'override' : block;
  const scope = specScopes[parent];
  return {
    keys: scope && Object.hasOwn(scope, kind) ? scope[kind] : Object.hasOwn(parameters, kind) ? parameters[kind].filter((key) => key !== 'sceneName') : [],
    children: [...(Object.hasOwn(specScopes, kind) ? Object.keys(specScopes[kind]) : []),
      ...(Object.hasOwn(blockChildren, kind) ? blockChildren[kind] : [])],
  };
}

export function effectField(key, block = 'cue') {
  const [min, max, unit] = Object.hasOwn(ranges, key) ? ranges[key] : [];
  return { key, min, max, unit, choices: Object.hasOwn(enumValues, key) ? enumValues[key] : undefined,
    integer: integerSettings.has(key), defaultValue: Object.hasOwn(optional, block) ? optional[block][key] : undefined };
}

export function cueFields(group) {
  const fields = group === 'visual' ? [...sharedFields, ...visualFields, ...extendedParticleFields]
    : group === 'audio' ? [...sharedFields, ...audioFields] : parameters.cue;
  return fields.filter((key) => key !== 'name').map((key) => effectField(key));
}

export function resolveFields(item, lookup) {
  const result = { ...item };
  for (const [key, value] of Object.entries(item)) {
    const binding = typeof value === 'string' && reference.exec(value);
    if (!binding) continue;
    try {
      const parameter = lookup(binding[1], binding[2]);
      const selected = parameter.value;
      if (Object.hasOwn(ranges, key)) {
        if (typeof selected !== 'number' || !Number.isFinite(selected)) throw new RangeError(key + ' needs a numeric parameter.');
        const [min, max, unit] = ranges[key];
        const bounded = Math.max(key === 'count' ? 0 : min, Math.min(max, convertParameter(parameter, unit)));
        result[key] = integerSettings.has(key) ? Math.floor(bounded) : bounded;
      } else if (booleanSettings.has(key) && typeof selected === 'boolean') {
        result[key] = selected;
      } else if (colorFields.has(key) && typeof selected === 'string' && colorValue.test(selected)) {
        result[key] = selected;
      } else if (curveFields.has(key) && parameter.type === 'curve') {
        result[key] = selected;
      } else if (['sample', 'farSample', 'textureSample'].includes(key) && typeof selected === 'string' && /^\w[\w./-]*\.wav$/i.test(selected)
          && selected.split('/').every((part) => part && part !== '..')) {
        result[key] = selected;
      } else if (parameterChoices.has(key) && parameter.choices?.every((choice) => enumValues[key].includes(choice))) {
        result[key] = selected;
      } else {
        throw new RangeError('Parameter ' + value + ' cannot be used for ' + key + '.');
      }
    } catch (error) {
      throw new SpecError(item.line ?? 1, error.message);
    }
  }
  return result;
}

export function resolveDemoScenes(effect, lookup) {
  return effect.demoScenes?.map(({ cast, ...scene }) => ({ ...scene, cast: cast.map((member) => resolveFields(member, lookup)) }));
}

export function resolveCueValues(cue, inputs) {
  return resolveFields(cue, (name) => ({ value: inputs[name] }));
}

export function resolveMarkerTimes(effect, lookup, overrides) {
  const { length } = effect.timeline;
  const markers = new Map((effect.markers ?? []).map((marker) => [marker.name, resolveFields(marker, lookup)]));
  const markerTimes = new Map();
  const resolving = new Set();
  function markerTime(name) {
    if (markerTimes.has(name)) return markerTimes.get(name);
    const marker = markers.get(name);
    if (!marker) throw new SpecError(1, `마커를 찾을 수 없습니다: ${name}`);
    if (resolving.has(name)) throw new SpecError(marker.line ?? 1, `마커가 순환 참조합니다: ${name}`);
    resolving.add(name);
    const at = overrides?.has(name) ? overrides.get(name) : marker.sync ? markerTime(marker.sync.slice(1)) + (marker.offset ?? 0) : marker.at;
    if (!(at >= 0 && at < length)) throw new SpecError(marker.line ?? 1, '마커는 타임라인 종료보다 앞서야 합니다.');
    resolving.delete(name);
    markerTimes.set(name, at);
    return at;
  }
  for (const name of markers.keys()) markerTime(name);
  for (const { name, ordered, markerGap = 0, line } of effect.markerOrders ?? []) {
    for (let i = 1; i < ordered.length; i++) {
      const [before, after] = ordered.slice(i - 1, i + 1);
      const gap = markerTimes.get(after) - markerTimes.get(before);
      if (!(gap > 0 && gap >= markerGap)) throw new SpecError(line, `Marker order ${name} needs ${before} before ${after} with ${markerGap}ms separation.`);
    }
  }
  return new Map([...markers.keys()].map((name) => [name, markerTimes.get(name)]));
}

export function resolveTimelineKey(key, lookup) {
  const binding = typeof key.value === 'string' && reference.exec(key.value);
  if (!binding && key.formula == null) return key;
  try {
    const limits = ranges[key.property];
    if (!limits) {
      if (binding && colorFields.has(key.property) && colorValue.test(lookup(binding[1], binding[2]).value)) {
        return { ...key, value: lookup(binding[1], binding[2]).value };
      }
      throw new RangeError('A numeric key formula needs a numeric property.');
    }
    const [min, max, unit] = limits;
    const value = binding ? convertParameter(lookup(binding[1], binding[2]), unit) : evaluateFormula(key.formula, lookup, unit);
    if (!Number.isFinite(value) || value < min || value > max || integerSettings.has(key.property) && !Number.isInteger(value)) {
      throw new RangeError(`Key ${key.property} needs a value from ${min} to ${max}${unit}. Received ${value}.`);
    }
    return { ...key, value };
  } catch (error) { throw new SpecError(key.line ?? 1, error.message); }
}

export function resolveMotionFields(effect, lookup, overrides) {
  const { length } = effect.timeline;
  const markerTimes = resolveMarkerTimes(effect, lookup, overrides);
  function resolveTrack(rows) {
    const timesByMotion = new Map();
    return (rows ?? []).map((entry) => {
      const pose = resolveFields(entry, lookup);
      const at = pose.sync ? markerTimes.get(pose.sync.slice(1)) + pose.offset : pose.at;
      if (!(at >= 0 && at <= length)) throw new SpecError(pose.line ?? 1, '포즈가 타임라인 범위를 벗어났습니다.');
      const times = timesByMotion.get(pose.motion) ?? new Set();
      if (times.has(at)) throw new SpecError(pose.line ?? 1, '같은 시점에 포즈가 이미 있습니다: ' + at + 'ms');
      times.add(at);
      timesByMotion.set(pose.motion, times);
      return pose;
    });
  }
  return { markerTimes, poses: resolveTrack(effect.poses), roots: resolveTrack(effect.roots),
    motions: (effect.motions ?? []).map((item) => resolveFields(item, lookup)),
    ...(effect.motionclip && { timeline: effect.timeline, motionclip: effect.motionclip, cels: effect.cels }),
    ...(effect.actor && { actor: effect.actor, equipment: effect.equipment, actorViews: effect.actorViews, outfits: effect.outfits }),
    joints: (effect.joints ?? []).map((joint) => resolveFields(joint, lookup)) };
}

export function variantCues(effect, name) {
  const variants = (effect.variants ?? []).filter((variant) => variant.name === name);
  if (!variants.length) return effect.cues;
  const byCue = new Map(variants.map(({ cue, overrides }) => [cue, overrides]));
  return effect.cues.map((cue) => ({ ...cue, ...byCue.get(cue.name) }));
}

function parseValue(key, value, line, column, allowReference = false, fps = 60) {
  const invalid = (message) => new SpecError(line, message, column, column + (value.split('\n', 1)[0]?.length ?? 1));
  if (key === 'facings') {
    if (!['4', '8'].includes(value)) throw invalid('Use four or eight viewing directions.');
    return Number(value);
  }
  if (key === 'partJoints') {
    const names = value.split(',');
    if (names.length > 12 || new Set(names).size !== names.length || names.some((name) => !/^[a-z][\w-]*$/i.test(name)))
      throw invalid('List up to 12 distinct parent joint names.');
    return names;
  }
  if (key === 'meter') {
    const pair = /^(\d{1,2})\/(2|4|8|16)$/.exec(value);
    if (!pair || Number(pair[1]) < 1 || Number(pair[1]) > 12) throw invalid('Use a meter like 4/4 or 7/8.');
    return [Number(pair[1]), Number(pair[2])];
  }
  if (key === 'musicStates') {
    const states = value.split(',');
    if (states.length > 16 || new Set(states).size !== states.length || states.some((state) => !/^[a-z][\w-]*$/i.test(state)))
      throw invalid('Use distinct music state names separated by commas.');
    return states;
  }
  if (['rootNote', 'notes', 'alternate'].includes(key)) {
    try { return key === 'rootNote' ? readScoreNote(value) : readScorePattern(value); }
    catch (error) { throw invalid(error.message); }
  }
  if (key === 'surfaceResponses' || key === 'beamMaterialRules') {
    const entries = value.split('/').map((item) => /^([a-z][\w-]*):([a-z]+)$/i.exec(item));
    const allowed = key === 'surfaceResponses' ? enumValues.surfaceMode : ['reflect', 'stop', 'pass'];
    if (entries.length > 16 || entries.some((entry) => !entry || !allowed.includes(entry[2])) ||
      new Set(entries.map((entry) => entry[1])).size !== entries.length) throw invalid('Use distinct material:mode pairs separated by /.');
    return Object.fromEntries(entries.map(([, name, mode]) => [name, mode]));
  }
  if (key === 'partials') {
    const entries = value.split('/').map((part) => /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)%:(\d+(?:\.\d+)?)ms$/.exec(part));
    if (entries.length > 12 || entries.some((part) => !part || +part[1] < 0.25 || +part[1] > 16 || +part[2] > 100 ||
      +part[3] < 5 || +part[3] > 6000)) throw invalid('Use up to 12 ratio:gain%:decayMs partials separated by /.');
    return entries.map(([, ratio, gain, decay]) => [Number(ratio), Number(gain), Number(decay)]);
  }
  if (key === 'audioDistance') {
    const pair = value.split(':');
    if (pair.length !== 2) throw invalid('audioDistance에는 30px:300px 형식으로 입력하세요.');
    const [near, far] = pair.map((part) => parseValue('lodFar', part, line, column));
    if (near >= far) throw invalid('audioDistance의 가까운 거리는 먼 거리보다 작아야 합니다.');
    return [near, far];
  }
  if (key === 'windows') {
    const list = value.split(',');
    if (list.length > 16) throw invalid('windows에는 최대 16개의 구간을 입력하세요.');
    const windows = list.map((entry) => {
      const pair = entry.split(':');
      if (pair.length !== 2) throw invalid('windows에는 120ms:240ms 형식으로 입력하세요.');
      const [start, end] = pair.map((time) => parseValue('at', time, line, column, false, fps));
      return { start, end };
    }).sort((a, b) => a.start - b.start);
    if (windows.some(({ start, end }, index) => start >= end || start < (windows[index - 1]?.end ?? 0))) {
      throw invalid('windows의 각 구간은 시작보다 끝이 늦어야 하며 서로 겹칠 수 없습니다.');
    }
    return windows;
  }
  if (key === 'inputs') {
    const entries = new Map();
    for (const entry of value.split(',')) {
      const binding = /^([a-z][\w-]*):([^,\s]+)$/i.exec(entry);
      if (!binding) throw invalid('inputs에는 이름:값,이름:값을 입력하세요.');
      if (entries.has(binding[1])) throw invalid(`inputs의 이름은 한 번만 입력하세요: ${binding[1]}`);
      entries.set(binding[1], binding[2]);
    }
    return Object.fromEntries(entries);
  }
  if (key === 'sprite' || key === 'maskWith' || key === 'areaStencil' || key === 'mirrorSprite') {
    if (/^(sprites|sprite-samples|pack-sprites)\/[A-Za-z][\w-]{0,63}\.sprite\.json$/.test(value)) return value;
    throw invalid('sprite에는 sprites/<이름>.sprite.json을 입력하세요.');
  }
  if (key === 'character') {
    if (demoSpritePath(value)) return value;
    throw invalid('Choose a project-relative GSpec sprite package for the character.');
  }
  if (key === 'launch' || key === 'land') {
    if (/^@[a-z][\w-]*$/i.test(value)) return value;
    throw invalid('발사·착탄은 @marker로 지정하세요.');
  }
  if (key === 'actors') {
    const entries = value.split(',').map((entry) => /^([a-z][\w-]*):([^:]+)$/i.exec(entry));
    if (entries.length > 16 || entries.some((entry) => !entry) || new Set(entries.map((entry) => entry[1])).size !== entries.length) {
      throw invalid('Provide up to 16 distinct motion:hold pairs.');
    }
    return Object.fromEntries(entries.map(([, name, hold]) => [name, parseValue('hold', hold, line, column, false, fps)]));
  }
  if (key === 'areaInclude' || key === 'areaExclude') {
    const names = value.split(',');
    if (names.length > 16 || names.some((name) => !/^[a-z][\w-]*$/i.test(name))) throw invalid('Expected a list of scene area names.');
    return names;
  }
  if (['field', 'beamFrom', 'beamTo', 'waveGroup'].includes(key)) {
    if (!/^[a-z][\w-]*$/i.test(value)) throw invalid('Expected a named field, endpoint, or wave group.');
    return value;
  }
  if (key === 'folder') {
    if (!/^[a-z][\w-]*(?:\/[a-z][\w-]*){0,3}$/i.test(value)) throw invalid('Expected a folder path of up to four names.');
    return value;
  }
  if (key === 'branches') {
    const names = value.split(',');
    if (names.length > 8 || new Set(names).size !== names.length ||
        names.some((name) => !/^[a-z][\w-]*$/i.test(name))) throw invalid('분열 모션 이름을 최대 8개까지 입력하세요.');
    return names;
  }
  if (key === 'overlays') {
    const names = value.split(',');
    if (names.length > 8 || new Set(names).size !== names.length || names.some((name) => !/^[a-z][\w-]*$/i.test(name))) {
      throw invalid('overlays에는 서로 다른 프리셋을 최대 8개 입력하세요.');
    }
    return names;
  }
  if (key === 'tags') {
    const tags = value.split(',');
    if (tags.length > 16 || tags.some((tag) => !/^[\p{L}\d_-]+$/u.test(tag))) throw invalid('태그를 쉼표로 구분해 입력하세요.');
    return [...new Set(tags)];
  }
  if (key === 'sync') {
    if (/^(?:[a-z][\w-]*\.[a-z][\w-]*|@[a-z][\w-]*)$/i.test(value)) return value;
    throw invalid('sync에는 cue.marker 또는 @marker를 입력하세요.');
  }
  if (key === 'sampleSet') {
    const list = value.split(',');
    if (list.length > 16) throw invalid('sampleSet에는 최대 16개의 WAV 경로를 입력하세요.');
    return list.map((item) => parseValue('sample', item, line, column));
  }
  if (key === 'textureRegions') {
    const windows = value.split(',').map((range) => /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)ms$/.exec(range));
    if (windows.length > 16 || windows.some((range) => !range || Number(range[1]) >= Number(range[2]) || Number(range[2]) > 120000)) {
      throw invalid('Provide up to 16 increasing WAV spans such as 80-125ms,213-260ms.');
    }
    return windows.map(([, from, to]) => [Number(from), Number(to)]);
  }
  if (key === 'duckGroups') {
    const groups = value.split(',');
    if (new Set(groups).size !== groups.length) throw invalid('duckGroups의 그룹은 한 번만 입력하세요.');
    return groups.map((group) => parseValue('audioGroup', group, line, column));
  }
  if (key === 'sample' || key === 'farSample' || key === 'textureSample') {
    if (allowReference && reference.test(value)) return value;
    if (/^[\w./-]+\.wav$/i.test(value) && !value.startsWith('/') && !value.split('/').some((part) => !part || part === '..')) return value;
    throw invalid(`${key}에는 프로젝트 기준 WAV 경로를 입력하세요.`);
  }
  if (key === 'type' && inputTypes.includes(value)) return value;
  if (key === 'type') throw invalid('type: ' + inputTypes.join(', '));
  if (key === 'unit' && inputUnits.includes(value)) return value;
  if (key === 'unit') throw invalid('지원하지 않는 단위입니다: ' + value);
  if (['compatibleAnchors', 'exportMarkers', 'exportInputs', 'exportValues', 'ordered'].includes(key)) {
    const names = value.split(',');
    if (names.length > 64 || new Set(names).size !== names.length || names.some((name) => !/^[a-z][\w-]*$/i.test(name))) {
      throw invalid('Use up to 64 distinct ' + key + ' names.');
    }
    return names;
  }
  if (key === 'binding') {
    if (reference.test(value)) return value;
    throw invalid('Bind an input to a typed input reference.');
  }
  if (key === 'enabled') {
    const pairs = value.split(',').map((entry) => entry.split(':'));
    if (pairs.length > 12 || pairs.some((pair) => pair.length !== 2 || pair.some((item) => !/^[a-z][\w-]*$/i.test(item)))) {
      throw invalid('Enable a cue with up to twelve input:choice comparisons.');
    }
    return pairs;
  }
  if (key === 'text') {
    let content;
    try { content = quotedText(value); }
    catch { throw invalid('Escape quotes, line breaks and backslashes in text.'); }
    if (!content.trim() || content.length > 160) throw invalid('Use 1–160 characters for a caption.');
    return content;
  }
  if (key === 'glyphOrder') {
    const symbols = Array.from(value.replace(/^"(.*)"$/, '$1'));
    if (!symbols.length || symbols.length > 128 || /\s/u.test(symbols.join('')) || new Set(symbols).size !== symbols.length) {
      throw invalid('Use 1–128 distinct atlas glyphs, excluding spaces.');
    }
    return symbols.join('');
  }
  if (['value', 'default', 'min', 'max', 'step', 'choices', 'label', 'description', 'group', 'visibleWhen', 'left', 'right', 'formula'].includes(key)) {
    try { return quotedText(value); }
    catch { throw invalid('Escape quotes, line breaks and backslashes in text.'); }
  }
  if (allowReference && reference.test(value) && (Object.hasOwn(ranges, key) || colorFields.has(key) || curveFields.has(key) ||
      booleanSettings.has(key) || parameterChoices.has(key))) return value;
  if (curveFields.has(key)) {
    try { return readCurve(value); }
    catch (error) { throw invalid(error.message); }
  }
  if (key === 'outline') {
    try { triangulateOutline(value); }
    catch (error) { throw invalid(error.message); }
    return value;
  }
  if (['name', 'sceneName', 'variant', 'cue', 'when', 'anchor', 'socket', 'actionMarker', 'cameraTarget', 'mirrorAnchor', 'speaker', 'motion', 'initial', 'fromState', 'toState', 'onState', 'onPhase', 'onElementContact',
    'extends', 'startSignal', 'stopSignal', 'damageArea', 'visualArea', 'decalGroup', 'cancelSignal', 'skipSignal', 'cameraGroup', 'cameraView',
    'frameFrom', 'frameTo', 'focusAnchor',
    'ribbonEdge', 'ribbonGroup', 'anchorTo', 'domain', 'spaceTrack', 'spaceMask',
    'slot', 'equipmentSlot', 'viewSet', 'spawnFrom', 'partSlot', 'tintChannel', 'footLock', 'reachTo', 'captionCue', 'locale', 'audioLocale'].includes(key)) {
    if (/^[a-z][\w-]*$/i.test(value)) return value;
    throw invalid('name에는 영문으로 시작하는 식별자를 입력하세요.');
  }

  if (key === 'hides' || key === 'blocks') {
    const entries = value.split(',');
    if (entries.length > 16 || !entries.every((entry) => /^[a-z][\w-]*$/i.test(entry))) {
      throw invalid('Use comma-separated actor slot names.');
    }
    return [...new Set(entries)];
  }
  if (key === 'wear' || key === 'swatches') {
    const entries = value.split(',').map((entry) => entry.split(':'));
    const valid = key === 'wear' ? /^[a-z][\w-]*$/i : /^#[\da-f]{6}$/i;
    if (entries.length > 24 || new Set(entries.map(([slot]) => slot)).size !== entries.length ||
        !entries.every(([slot, item, extra]) => extra === undefined && /^[a-z][\w-]*$/i.test(slot) && valid.test(item ?? ''))) {
      throw invalid('Use unique name:value pairs for an outfit.');
    }
    return Object.fromEntries(entries);
  }

  if (enumValues[key]) {
    if (!enumValues[key].includes(value)) throw invalid(`${key}: ${enumValues[key].join(', ')}`);
    return booleanSettings.has(key) ? value === 'true' : value;
  }

  if (colorFields.has(key)) {
    if (colorValue.test(value)) return value;
    throw invalid('color는 #RRGGBB 형식이어야 합니다.');
  }

  if (key === 'wave') {
    if (value === 'sine' || value === 'triangle') return value;
    throw invalid('wave는 sine 또는 triangle이어야 합니다.');
  }

  const [min, max, unit] = ranges[key];
  const timeSuffix = unit === 'ms' && /^(-?\d+(?:\.\d+)?)(ms|s|f)$/.exec(value);
  const numericPart = timeSuffix ? timeSuffix[1] : unit ? value.slice(0, -unit.length) : value;
  const scale = timeSuffix?.[2] === 's' ? 1000 : timeSuffix?.[2] === 'f' ? 1000 / fps : 1;
  const number = Number((Number(numericPart) * scale).toPrecision(14));

  if ((!timeSuffix && !value.endsWith(unit)) || !/^-?\d+(\.\d+)?$/.test(numericPart) || number < min || number > max ||
      (integerSettings.has(key) && !Number.isInteger(number))) {
    throw invalid(`${key}에는 ${min}–${max}${unit} 범위의 값을 입력하세요.`);
  }

  return number;
}

export function readSpecCommands(source) {
  const lines = sourceRows(source);
  const versionLine = lines[0];
  if (/^\s*gspec\b/i.test(versionLine?.text ?? '')) {
    if (versionLine.text.trim() !== 'gspec 1') throw new SpecError(versionLine.number, '지원하는 문법 버전은 gspec 1입니다.');
    lines.shift();
  }
  const header = lines.shift();
  const match = header?.text.trim().match(/^effect\s+("[a-z][\w-]*"|[a-z][\w-]*)\s*\{$/i);

  if (!match) throw new SpecError(header?.number ?? 1, '첫 줄에 effect 이름 { 을 입력하세요.');

  return { name: match[1].replace(/^"|"$/g, ''), header, ...readStructure(lines, header, parameters, specScopes, SpecError) };
}

export function parseSpec(source) {
  const { name, header, footer, commands: authored } = readSpecCommands(source);
  const commands = compileCueGroups(authored, SpecError);
  const effect = { name, version: 1 };
  const fpsWord = commands.find(({ name: command }) => command === 'timeline')?.assignments.find(({ word }) => word.startsWith('fps='));
  const fps = fpsWord ? parseValue('fps', fpsWord.word.slice(4), fpsWord.line, fpsWord.column) : 60;

  const inputs = {};
  const derived = new Map();
  const constraints = new Map();
  const cues = [];
  const variants = [];
  const presets = new Map();
  const presetVariants = new Set();
  const keys = [];
  const impacts = [];
  const markers = new Map();
  const motions = new Map();
  const poses = [];
  const roots = [];
  const phases = new Map();
  const fields = new Map();
  const motionMarks = new Map();
  const joints = new Map();
  const zones = new Map();
  const clocks = [];
  const buses = new Map();
  const states = new Map();
  const transitions = [];
  const camera = [];
  const captions = [];
  const segments = [];
  const patterns = new Map();
  const cels = [];
  const clipMarks = [];
  const equipment = new Map();
  const actorViews = new Map();
  const outfits = new Map();
  const scenes = new Map();
  const markerOrders = [];
  for (const { name: command, line, assignments, lineage } of commands) {
    const expected = command !== 'use' && Object.hasOwn(parameters, command) ? parameters[command] : undefined;
    if (!expected) throw new SpecError(line, `지원하는 명령은 ${Object.keys(parameters).join(', ')}입니다. 입력값: ${command}`);
    if (!repeatable.has(command) && effect[command]) throw new SpecError(line, `${command} 명령은 한 번만 사용할 수 있습니다.`);

    const values = {};
    const declarations = new Map();

    for (const { word, line: number, column, source } of assignments) {
      const pair = word.match(/^(\w+)=((?:"(?:\\.|[^"\\])*"|[^="])+)$/);
      if (!pair) throw new SpecError(number, '설정은 이름=값 형식으로 입력하세요.', column);

      const [, key, value] = pair;
      if (!expected.includes(key)) throw new SpecError(number, `${command}에 ${key} 설정은 없습니다.` + closestSetting(key, expected), column);
      if (declarations.has(key)) throw new SpecError(number, `${key}는 한 번만 설정하세요. 최초 선언은 ${declarations.get(key)}행에 있습니다.`, column);
      declarations.set(key, number);
      try {
        values[key] = parseValue(key, value, number, source ? source.start + 1 : column + key.length + 1, parameterCommands.has(command), fps);
      } catch (error) {
        if (error instanceof SpecError && source && !source.endLine) error.endColumn = source.end + 1;
        throw error;
      }
    }

    const resolved = { ...optional[command], ...values };
    const required = { cue: ['at'], variant: ['name', 'cue'], timeline: ['length'], pose: ['motion'], root: ['motion'], impact: ['at'], camera: [],
      caption: ['text', 'duration'],
      motion: ['name'], joint: ['name', 'motion'], zone: ['name', 'motion'], marker: ['name'], preset: ['name'], template: ['phase'],
      clock: ['channel', 'at', 'length', 'rate'], transition: ['fromState', 'toState', 'when'],
      input: ['name', 'default'], derive: ['name', 'value'],
      music: ['bpm', 'rootNote'], pattern: ['name', 'instrument', 'notes'],
      motionclip: ['motion'], cel: ['frame', 'exposure'], clipmark: ['name', 'cel'],
      equipment: ['name', 'slot', 'sprite'], actorview: ['name', 'viewSet', 'viewDirection'], outfit: ['name'],
      segment: ['cue', 'at', 'length'],
      key: ['cue', 'at', 'property'], order: ['name', 'ordered'],
      flight: ['motion', 'launch', 'land', 'flightSpeed'], field: ['name', 'activeFor'], bus: ['audioGroup'],
      scene: ['name'], cast: ['name', 'sceneName', 'sceneRole', 'character'] }[command] ?? expected;
    const missing = required.filter((key) => !Object.hasOwn(resolved, key));
    if (missing.length) throw new SpecError(line, `${missing.join(', ')} 값을 입력하세요.`);

    const location = (key, message) => {
      const item = assignments.find(({ word }) => word.startsWith(key + '='));
      return new SpecError(item?.line ?? line, message, item?.source ? item.source.start + 1 : item?.column,
        item?.source ? item.source.end + 1 : undefined);
    };
    if (command === 'scene') {
      if (scenes.has(resolved.name)) throw location('name', 'Duplicate scene: ' + resolved.name);
      if (scenes.size >= 12) throw new SpecError(line, 'Declare up to 12 preview scenes.');
      scenes.set(resolved.name, { ...resolved, cast: [], line });
    } else if (command === 'cast') {
      const { sceneName, character: sprite, sceneRole: role, ...fields } = resolved;
      const scene = scenes.get(sceneName);
      if (!scene) throw new SpecError(line, 'Declare cast inside a scene block.');
      if (scene.cast.some(({ name }) => name === fields.name)) throw location('name', 'Duplicate cast member: ' + fields.name);
      if (scene.cast.length >= 24) throw new SpecError(line, 'Declare up to 24 cast members per scene.');
      scene.cast.push({ ...fields, sprite, role, line });
    } else if (command === 'input' || command === 'derive') {
      const { name, ...settings } = resolved;
      if (Object.hasOwn(inputs, name) || derived.has(name)) throw new SpecError(line, '이미 정의된 입력입니다: ' + name);
      if (command === 'derive') {
        if (derived.size >= 64) throw new SpecError(line, '최대 64개의 계산 파라미터를 정의할 수 있습니다.');
        derived.set(name, { name, ...settings, line });
      } else {
        try { Object.defineProperty(inputs, name, { enumerable: true, value: declareInput(settings) }); }
        catch (error) { throw new SpecError(line, error.message); }
      }
    } else if (command === 'require') {
      if (constraints.has(resolved.name) || constraints.size >= 32) throw new SpecError(line, 'require는 고유한 이름으로 최대 32개까지 선언할 수 있습니다.');
      constraints.set(resolved.name, { ...resolved, line });
    } else if (command === 'order') {
      if (markerOrders.length >= 24 || resolved.ordered.length < 2 || markerOrders.some(({ name }) => name === resolved.name)) {
        throw new SpecError(line, 'Declare up to 24 distinct marker orders with at least two markers each.');
      }
      markerOrders.push({ ...resolved, line });
    } else if (command === 'cue') {
      if (resolved.visual === 'none' && resolved.audio === 'none') throw new SpecError(line, 'cue에는 시각 효과 또는 소리가 필요합니다.');
      if (resolved.audio === 'sample' && !resolved.sample && !resolved.sampleSet) throw new SpecError(line, 'audio=sample에는 sample 경로가 필요합니다.');
      const origins = assignments.filter(({ origin }) => origin).map(({ word, line, origin }) => [word.slice(0, word.indexOf('=')), { group: origin, line }]);
      cues.push({ ...resolved, line, ...(lineage && { lineage }), ...(origins.length && { fieldOrigins: Object.fromEntries(origins) }) });
    } else if (command === 'variant') {
      const { name, cue, ...overrides } = resolved;
      if (name === 'base') throw new SpecError(line, 'base는 기본 레이어에 예약된 이름입니다.');
      variants.push({ name, cue, overrides, line });
    } else if (command === 'preset') {
      if (presets.has(resolved.name)) throw new SpecError(line, `이미 정의된 프리셋입니다: ${resolved.name}`);
      presets.set(resolved.name, { ...resolved, line });
      if (Object.hasOwn(values, 'variant')) presetVariants.add(resolved.name);
    } else if (command === 'key') {
      if (Object.hasOwn(resolved, 'value') === Object.hasOwn(resolved, 'formula')) throw new SpecError(line, 'Set a key value or formula.');
      keys.push({ ...resolved, ...(resolved.value != null && { value: parseValue(resolved.property, resolved.value, line, 1, true, fps) }), line });
    } else if (command === 'field') {
      if (fields.has(resolved.name) || fields.size === 32 || (resolved.sync && !resolved.sync.startsWith('@')) ||
          (resolved.startSignal && (resolved.sync || Object.hasOwn(values, 'at')))) {
        throw new SpecError(line, 'Provide up to 32 fields and one start rule per field.');
      }
      fields.set(resolved.name, { ...resolved, line });
    } else if (command === 'impact') {
      impacts.push({ ...resolved, line });
    } else if (command === 'clock') {
      clocks.push({ ...resolved, line });
    } else if (command === 'segment') {
      segments.push({ ...resolved, line });
    } else if (command === 'pattern') {
      if (patterns.has(resolved.name) || patterns.size >= 16) throw new SpecError(line, 'Provide up to 16 patterns with distinct names.');
      if (resolved.alternate && resolved.alternate.length !== resolved.notes.length) throw new SpecError(line, 'A pattern and its alternate need the same number of steps.');
      patterns.set(resolved.name, { ...resolved, line });
    } else if (command === 'cel') {
      if (cels.length >= 512) throw new SpecError(line, 'A motion clip can contain up to 512 cel rows.');
      cels.push({ frame: resolved.frame, duration: resolved.exposure, repeat: resolved.repeat, line });
    } else if (command === 'clipmark') {
      clipMarks.push({ ...resolved, line });
    } else if (command === 'outfit') {
      if (outfits.has(resolved.name) || outfits.size >= 64 || (!resolved.wear && !resolved.swatches && !resolved.extends)) {
        throw new SpecError(line, 'Use up to 64 distinct outfits with wear, swatches or extends.');
      }
      outfits.set(resolved.name, { ...resolved, line });
    } else if (command === 'equipment' || command === 'actorview') {
      const entries = command === 'equipment' ? equipment : actorViews;
      const scope = resolved.slot ?? resolved.viewSet;
      const key = `${scope}:${resolved.viewDirection ?? resolved.name}`;
      if (entries.has(key) || entries.size >= 64 || resolved.blocks?.includes(resolved.slot)) {
        throw new SpecError(line, 'Choose distinct actor entries and block only other slots.');
      }
      entries.set(key, { ...resolved, line });
    } else if (command === 'bus') {
      if (buses.has(resolved.audioGroup)) throw new SpecError(line, `이미 정의된 오디오 그룹입니다: ${resolved.audioGroup}`);
      buses.set(resolved.audioGroup, { ...resolved, line });
    } else if (command === 'transition') {
      const { fromState: from, toState: to, ...settings } = resolved;
      transitions.push({ from, to, ...settings, line });
    } else if (['marker', 'motion', 'joint', 'zone', 'state', 'phase', 'motionmark'].includes(command)) {
      if (command === 'marker' && (['at', 'sync', 'beat'].filter((key) => Object.hasOwn(values, key)).length !== 1 || values.sync && !values.sync.startsWith('@') || !values.sync && values.offset)) {
        throw new SpecError(line, 'Marker needs one of at, beat, or sync=@marker.');
      }
      const definitions = { marker: markers, motion: motions, joint: joints, zone: zones, state: states, phase: phases, motionmark: motionMarks }[command];
      if (definitions.has(resolved.name)) throw new SpecError(line, `이미 정의된 ${command}입니다: ${resolved.name}`);
      definitions.set(resolved.name, { ...resolved, line });
    } else if (['pose', 'root', 'camera', 'caption'].includes(command)) {
      if (Object.hasOwn(resolved, 'at') === Boolean(resolved.sync)) throw new SpecError(line, `${command}에는 at 또는 sync 중 하나가 필요합니다.`);
      if (resolved.sync && !resolved.sync.startsWith('@')) throw new SpecError(line, `${command}의 sync에는 @marker를 입력하세요.`);
      if (!resolved.sync && resolved.offset) throw new SpecError(line, 'offset은 sync와 함께 사용하세요.');
      ({ pose: poses, root: roots, camera, caption: captions })[command].push({ ...resolved, line });
    } else {
      effect[command] = resolved;
    }
  }

  if (scenes.size) {
    effect.demoScenes = [...scenes.values()];
    for (const scene of effect.demoScenes) {
      if (scene.cameraMode === 'follow' && !scene.cast.some(({ name }) => name === scene.cameraTarget)) {
        throw new SpecError(scene.line, 'The follow camera needs a cast member from the same scene.');
      }
      for (const { socket, actionMarker, line } of scene.cast) {
        if (socket && !joints.has(socket)) throw new SpecError(line, 'Unknown preview socket: ' + socket);
        if (actionMarker && !markers.has(actionMarker) && !motionMarks.has(actionMarker) && !clipMarks.some(({ name }) => name === actionMarker)) {
          throw new SpecError(line, 'Unknown preview action marker: ' + actionMarker);
        }
      }
    }
    if (!effect.timeline) resolveDemoScenes(effect, resolveParameters(effect));
  }
  if (effect.actor || equipment.size || actorViews.size || outfits.size ||
      [...motions.values()].some(({ partJoints, viewSet, equipmentSlot, partSlot, tintChannel }) => partJoints || viewSet || equipmentSlot || partSlot || tintChannel)) {
    if (!motions.size) throw new SpecError(footer.number, 'Actor declarations need at least one motion.');
    effect.actor ??= { facings: 8 };
    effect.equipment = [...equipment.values()];
    for (const view of actorViews.values()) {
      if (!view.poseFrom) continue;
      const source = actorViews.get(`${view.viewSet}:${view.poseFrom}`);
      if (!source || source.poseFrom) throw new SpecError(view.line, 'A placeholder direction must name a directly authored direction in the same set.');
    }
    effect.actorViews = [...actorViews.values()];
    if (outfits.size) {
      for (const outfit of outfits.values()) {
        for (const [slot, item] of Object.entries(outfit.wear ?? {})) {
          if (!equipment.has(slot + ':' + item)) throw new SpecError(outfit.line, 'Unknown outfit item: ' + slot + ':' + item);
        }
      }
      const compiled = new Map();
      function inherit(outfit, path = []) {
        if (compiled.has(outfit.name)) return compiled.get(outfit.name);
        if (path.includes(outfit.name)) throw new SpecError(outfit.line, 'Circular outfit inheritance: ' + [...path, outfit.name].join(' → '));
        const parent = outfit.extends && outfits.get(outfit.extends);
        if (outfit.extends && !parent) throw new SpecError(outfit.line, 'Unknown outfit parent: ' + outfit.extends);
        let next = outfit;
        if (parent) {
          const base = inherit(parent, [...path, outfit.name]);
          next = { ...outfit, wear: { ...base.wear, ...outfit.wear }, swatches: { ...base.swatches, ...outfit.swatches } };
        }
        compiled.set(outfit.name, next);
        return next;
      }
      effect.outfits = [...outfits.values()].map((outfit) => inherit(outfit));
    }
    const stack = new Set();
    const checked = new Map();
    function checkPart(motion) {
      if (checked.has(motion.name)) return checked.get(motion.name);
      if (stack.has(motion.name) || stack.size >= 12) throw new SpecError(motion.line, 'Actor attachments must be acyclic and at most 12 links deep.');
      stack.add(motion.name);
      let depth = 1;
      for (const joint of motion.partJoints ?? []) {
        const parent = motions.get(joints.get(joint)?.motion);
        if (!parent) throw new SpecError(motion.line, `Missing actor parent joint: ${joint}.`);
        depth = Math.max(depth, checkPart(parent) + 1);
      }
      stack.delete(motion.name);
      if (depth > 12) throw new SpecError(motion.line, 'Actor attachments must be at most 12 links deep.');
      checked.set(motion.name, depth);
      return depth;
    }
    for (const motion of motions.values()) checkPart(motion);
  }

  if (cues.length || effect.timeline || effect.music || effect.motionclip || patterns.size || cels.length || clipMarks.length || keys.length || impacts.length || variants.length || presets.size || markers.size || motions.size || poses.length || roots.length || phases.size || motionMarks.size || joints.size || zones.size || clocks.length || buses.size || effect.machine || states.size || transitions.length || camera.length || segments.length || effect.flight) {
    if (!effect.timeline || !(cues.length || motions.size || patterns.size)) throw new SpecError(footer.number, 'A timeline needs a cue, motion or musical pattern.');
    if (Boolean(effect.music) !== Boolean(patterns.size)) throw new SpecError(footer.number, 'Declare a music block and at least one pattern together.');
    if (effect.music) {
      for (const cue of cues) if (patterns.has(cue.name)) throw new SpecError(cue.line, 'Music patterns and cues need distinct names for stem exports.');
      effect.patterns = [...patterns.values()];
    }
    for (const marker of markers.values()) if (marker.beat != null) {
      if (!effect.music) throw new SpecError(marker.line, 'A beat marker needs a music block.');
      marker.at = marker.beat * musicTiming(effect.music).beatMs;
    }
    if (effect.motionclip || cels.length || clipMarks.length) {
      const definition = effect.motionclip;
      const motion = motions.get(definition?.motion);
      if (!motion?.sprite || !cels.length || motion.stride || effect.flight?.motion === motion.name) {
        throw new SpecError(footer.number, 'A motion clip needs a sprite motion with cel rows and an independent pose track.');
      }
      const authoredPoses = poses.filter((pose) => pose.motion === motion.name);
      if (authoredPoses.some((pose) => pose.frame != null)) throw new SpecError(motion.line, 'Select sprite frames with cel rows in this motion clip.');
      if (!authoredPoses.length) poses.push({ ...optional.pose, motion: motion.name, at: 0, x: 0, y: 0, line: motion.line });
      else if (!authoredPoses.some((pose) => pose.at === 0)) throw new SpecError(motion.line, 'A motion clip pose track begins at 0ms.');
      const exposures = [];
      let duration = 0;
      for (const { repeat, duration: time } of cels) for (let index = 0; index < repeat; index++) {
        exposures.push({ at: duration, duration: time });
        duration += time;
      }
      if (exposures.length > 4096 || duration > 120000) throw new SpecError(footer.number, 'The motion clip exceeds 4096 exposures or 120 seconds.');
      if (definition.clipPlayback === 'staged' ? !(definition.loopFrom > 1 && definition.loopTo >= definition.loopFrom && definition.loopTo < exposures.length)
        : definition.loopFrom != null || definition.loopTo != null) throw new SpecError(footer.number, 'Set a staged loop wholly between the intro and release cels.');
      for (const mark of clipMarks) {
        const exposure = exposures[mark.cel - 1];
        if (markers.has(mark.name) || !exposure || mark.offset < 0 || mark.offset >= exposure.duration) throw new SpecError(mark.line, 'A clip marker needs a unique name and an offset inside its cel.');
        markers.set(mark.name, { name: mark.name, at: exposure.at + mark.offset, line: mark.line });
      }
      effect.cels = cels;
    }
    if ((effect.timeline.lodFar ?? 0) > 0 && (effect.timeline.lodNear ?? 0) >= effect.timeline.lodFar) {
      throw new SpecError(commands.find(({ name }) => name === 'timeline').line, 'lodNear는 lodFar보다 가까워야 합니다.');
    }
    if (effect.pulse || effect.sound || effect.cinematic || effect.storm) {
      throw new SpecError(footer.number, 'timeline에는 cue로 효과를 정의하세요.');
    }
    const namedCues = new Map();
    effect.inputs = inputs;
    if (derived.size) effect.derived = [...derived.values()];
    if (constraints.size) effect.constraints = [...constraints.values()];
    for (const [name, input] of Object.entries(inputs)) if (input.visibleWhen) {
      const trigger = inputs[input.visibleWhen.name];
      if (!Object.hasOwn(inputs, input.visibleWhen.name) || name === input.visibleWhen.name || !['choice', 'boolean'].includes(trigger.type)) {
        throw new SpecError(header.number, name + ' visibleWhen에는 다른 선택 또는 불리언 입력이 필요합니다.');
      }
      try { readInputValue(trigger, input.visibleWhen.value); }
      catch (error) { throw new SpecError(header.number, name + ' visibleWhen: ' + error.message); }
    }
    let defaults;
    try { defaults = resolveParameters(effect); }
    catch (error) { throw new SpecError(effect.derived?.[0]?.line ?? header.number, error.message); }
    resolveDemoScenes(effect, defaults);
    function validateScope(item) {
      if (item.attackOutcome && item.attackPhase !== 'contact') {
        throw new SpecError(item.line, 'An attack outcome requires the contact phase.');
      }
      if (item.attackPhase && (item.onState || item.onPhase || item.field || item.flightOnly || item.spawnFrom || item.sync)) {
        throw new SpecError(item.line, 'Use an attack phase as the sole timing scope.');
      }
      if ((item.duringDuel || item.onBeamContact) && (item.attackPhase || item.onState || item.onPhase ||
        item.field || item.flightOnly || item.spawnFrom || item.sync || (item.duringDuel && item.onBeamContact))) {
        throw new SpecError(item.line, 'Use beam-duel or beam-contact timing as the sole timing scope.');
      }
      if (item.onDomainCrossing && (item.onState || item.onPhase || item.field || item.attackPhase || item.flightOnly ||
        item.spawnFrom || item.onBeamContact || item.duringDuel || item.sync)) {
        throw new SpecError(item.line, 'Use domain crossings as the sole timing scope.');
      }
      if (item.onElementContact && (item.onState || item.onPhase || item.field || item.attackPhase || item.flightOnly ||
        item.spawnFrom || item.onBeamContact || item.duringDuel || item.domain || item.sync)) {
        throw new SpecError(item.line, 'Use element contact as the sole timing scope.');
      }
      if (item.onSpatialContact && (!item.spaceTrack || item.onState || item.onPhase || item.field || item.attackPhase ||
        item.flightOnly || item.spawnFrom || item.onBeamContact || item.duringDuel || item.domain || item.sync || item.onElementContact)) {
        throw new SpecError(item.line, 'A 2.5D contact needs its own track and timing scope.');
      }
      if (item.onState && !states.has(item.onState)) throw new SpecError(item.line, `레이어에 사용할 상태를 찾을 수 없습니다: ${item.onState}`);
      if (item.onPhase && !phases.has(item.onPhase)) throw new SpecError(item.line, `레이어에 사용할 모션 구간을 찾을 수 없습니다: ${item.onPhase}`);
      if ((item.onState || item.onPhase) && item.sync?.startsWith('@')) throw new SpecError(item.line, '상태나 모션 구간 기준에서는 전역 마커를 사용할 수 없습니다.');
      if (item.stopWithState && !item.onState && !item.onPhase) throw new SpecError(item.line, 'stopWithState에는 onState 또는 onPhase가 필요합니다.');
    }
    function validateCue(cue) {
      for (const [name, choice] of cue.enabled ?? []) {
        const spec = Object.hasOwn(inputs, name) && inputs[name];
        if (!spec || !['choice', 'boolean'].includes(spec.type)) throw new SpecError(cue.line, 'Cue selection needs a choice or boolean input: ' + name);
        try { readInputValue(spec, choice); }
        catch (error) { throw new SpecError(cue.line, name + ': ' + error.message); }
      }
      validateScope(cue);
      const resolved = resolveFields(cue, defaults);
      if ((resolved.visual === 'boundary' || resolved.onDomainCrossing || resolved.domainFollow) && !resolved.domain) {
        throw new SpecError(cue.line, 'Select a named domain for its boundary, crossings, or movement.');
      }
      if ((resolved.anchorTo && (resolved.target !== 'attached' || !resolved.anchor || resolved.anchorTo === resolved.anchor)) ||
        (resolved.anchorSpan && !resolved.anchorTo)) {
        throw new SpecError(cue.line, 'A paired placement requires two distinct attached anchors.');
      }
      if (Boolean(resolved.spawnFrom) !== Boolean(resolved.spawnOn) || (resolved.spawnFrom &&
        (resolved.target !== 'origin' || resolved.sync || resolved.onState || resolved.onPhase || resolved.field || resolved.flightOnly))) {
        throw new SpecError(cue.line, 'A particle-spawn cue needs spawnFrom and spawnOn with its default origin and no other timing scope.');
      }
      if (resolved.spawnContact && resolved.spawnOn !== 'collision') throw new SpecError(cue.line, 'Use spawnContact on a collision spawn.');
      if (resolved.emitterSpacing && (resolved.target !== 'attached' || !resolved.anchor || resolved.visual !== 'particles')) {
        throw new SpecError(cue.line, 'A spaced emitter needs an attached particle cue.');
      }
      if ((resolved.weatherDensityMin ?? 0) > (resolved.weatherDensityMax ?? Infinity)) {
        throw new SpecError(cue.line, 'Weather minimum density must be at or below its maximum.');
      }
      if ((resolved.maskMinHeight ?? 0) > (resolved.maskMaxHeight ?? Infinity)) {
        throw new SpecError(cue.line, 'The floor of a height mask cannot exceed its ceiling.');
      }
      if ((resolved.screenFrames || resolved.screenScope) && resolved.visual !== 'screen') {
        throw new SpecError(cue.line, 'Frame counts and screen scopes need a screen visual.');
      }
      if (resolved.field && (!fields.has(resolved.field) || resolved.onState || resolved.onPhase || resolved.flightOnly || resolved.sync)) {
        throw new SpecError(cue.line, 'A cue must use an existing field as its sole timing scope.');
      }
      if (resolved.fieldPhase && !resolved.field) throw new SpecError(cue.line, 'fieldPhase needs a field.');
      if (resolved.maskWith && resolved.target !== 'mask' || resolved.maskOp && !resolved.maskWith) {
        throw new SpecError(cue.line, 'Mask operations need target=mask and a second sprite.');
      }
      if (resolved.emitterTime != null && resolved.emitterTime >= resolved.lifetime) {
        throw new SpecError(cue.line, 'Emitter time must be shorter than its cue lifetime.');
      }
      if (resolved.innerRadius != null && (resolved.target !== 'annulus' || resolved.innerRadius >= resolved.spread)) {
        throw new SpecError(cue.line, 'An annulus needs an inner radius smaller than spread.');
      }
      if (resolved.offset && !resolved.sync) throw new SpecError(cue.line, 'offset에는 sync가 필요합니다.');
      if ((resolved.flightOnly || ['flight-branches', 'flight-contacts'].includes(resolved.target)) && !effect.flight) {
        throw new SpecError(cue.line, '이 레이어에는 flight가 필요합니다.');
      }
      if (resolved.flightOnly && resolved.onState) throw new SpecError(cue.line, 'flightOnly와 onState는 함께 사용할 수 없습니다.');
      if (resolved.flightContact && resolved.target !== 'flight-contacts') throw new SpecError(cue.line, 'flightContact에는 target=flight-contacts가 필요합니다.');
      if (['flight-in', 'flight-out'].includes(resolved.facing) && resolved.target !== 'flight-contacts')
        throw new SpecError(cue.line, 'flight-in과 flight-out에는 target=flight-contacts가 필요합니다.');
      if (resolved.particleHeading === 'mask-normal' && resolved.target !== 'mask')
        throw new SpecError(cue.line, 'mask-normal에는 target=mask가 필요합니다.');
      if (resolved.densityCurve && !['area', 'sector'].includes(resolved.target))
        throw new SpecError(cue.line, 'densityCurve에는 target=area 또는 target=sector가 필요합니다.');
      if (resolved.at >= effect.timeline.length) throw new SpecError(cue.line, 'cue의 시작은 타임라인 종료보다 앞서야 합니다.');
      if (cue.audio === 'sample' && !cue.sample && !cue.sampleSet) throw new SpecError(cue.line, 'audio=sample에는 sample 경로가 필요합니다.');
      if ((cue.farGain != null || cue.farCutoff != null || cue.farSample || cue.farWidth != null || cue.distanceGainCurve ||
        cue.distanceCutoffCurve || cue.distanceWidthCurve) && !cue.audioDistance) {
        throw new SpecError(cue.line, '거리별 오디오 설정에는 audioDistance가 필요합니다.');
      }
      if (cue.distanceCutoffCurve && cue.farCutoff == null) throw new SpecError(cue.line, 'distanceCutoffCurve에는 farCutoff가 필요합니다.');
      if (cue.farSample && cue.audio !== 'sample') throw new SpecError(cue.line, 'farSample에는 audio=sample이 필요합니다.');
      if (cue.farCutoff != null && cue.filter === 'none') throw new SpecError(cue.line, 'farCutoff에는 lowpass 또는 highpass 필터가 필요합니다.');
      if (cue.visual === 'sprite' && !cue.sprite) throw new SpecError(cue.line, 'visual=sprite에는 sprite 경로가 필요합니다.');
      if (resolved.visual === 'letters' && (!resolved.text || Array.from(resolved.text).length > 48 ||
          Boolean(resolved.glyphOrder) !== Boolean(resolved.sprite) || resolved.glyphOrder &&
          Array.from(resolved.text).some((symbol) => symbol !== ' ' && !resolved.glyphOrder.includes(symbol)))) {
        throw new SpecError(cue.line, 'Letters need 1–48 characters and, when using an atlas, its complete glyphOrder.');
      }
      if (cue.target === 'mask' && !cue.sprite) throw new SpecError(cue.line, 'target=mask에는 sprite 경로가 필요합니다.');
      if (resolved.minTravel > 0 && (resolved.target !== 'attached' ||
        (!joints.has(resolved.anchor) && !resolved.duringDuel && !resolved.anchorTo) || !['particles', 'ring'].includes(resolved.visual) ||
          (resolved.emission ?? 'steady') !== 'steady' || !resolved.every || resolved.spawnFrom)) {
        throw new SpecError(cue.line, 'minTravel needs steady particles attached to a motion joint, with a positive every interval.');
      }
      if (cue.visual === 'ribbon' && !resolved.spaceTrack && (cue.target !== 'attached' || (!joints.has(cue.anchor) && !resolved.anchorTo))) {
        throw new SpecError(cue.line, 'visual=ribbon은 모션의 joint에 부착해야 합니다.');
      }
      if (resolved.ribbonEdge && (resolved.visual !== 'ribbon' || resolved.spaceTrack || !joints.has(resolved.ribbonEdge) || resolved.ribbonEdge === resolved.anchor)) {
        throw new SpecError(cue.line, 'A ribbon edge must be a distinct motion joint.');
      }
      if (['afterimage', 'smear', 'hitwash'].includes(cue.visual) && !motions.has(cue.motion)) {
        throw new SpecError(cue.line, `visual=${cue.visual}에는 등록된 motion이 필요합니다.`);
      }
      if (resolved.space === 'attached' && resolved.target !== 'attached') throw new SpecError(cue.line, 'Attached space requires target=attached.');
      if (cue.visual === 'particles' && resolved.floor != null && !(resolved.gravity > 0)) throw new SpecError(cue.line, '입자 바닥에는 양수인 gravity가 필요합니다.');
      if (cue.impactSparks != null && (cue.visual !== 'particles' || resolved.floor == null)) {
        throw new SpecError(cue.line, 'impactSparks에는 바닥이 지정된 파티클이 필요합니다.');
      }
      if (cue.target === 'polygon' && !cue.outline) throw new SpecError(cue.line, 'target=polygon에는 outline이 필요합니다.');
      if (resolved.sampleEnd != null && resolved.sampleEnd <= (resolved.sampleStart ?? 0)) {
        throw new SpecError(cue.line, 'WAV 종료 지점은 시작 지점보다 뒤에 있어야 합니다.');
      }
      if (resolved.sampleCrossfade > 0 && (resolved.audio !== 'sample' || !resolved.sampleLoop)) {
        throw new SpecError(cue.line, 'sampleCrossfade에는 audio=sample과 sampleLoop=true가 필요합니다.');
      }
      if ((resolved.sampleAttackSpan != null || resolved.sampleAttackTune != null) &&
          (resolved.audio !== 'sample' || !resolved.sampleAttackSpan || resolved.sampleLoop)) {
        throw new SpecError(cue.line, 'Set sampleAttackSpan on a one-shot WAV to split attack and tail tuning.');
      }
      if (resolved.textureRegions && !resolved.textureSample) throw new SpecError(cue.line, 'Texture regions need a texture WAV.');
      if (resolved.sampleContact != null && (resolved.audio !== 'sample' || resolved.sampleLoop ||
          resolved.sampleContact < (resolved.sampleStart ?? 0) || resolved.sampleContact >= (resolved.sampleEnd ?? Infinity))) {
        throw new SpecError(cue.line, 'Sample contact needs a one-shot WAV and a source time inside its trim.');
      }
      if ((resolved.sampleLoopPhase != null || resolved.sampleExitPhase != null) && (resolved.audio !== 'sample' || !resolved.sampleLoop)) {
        throw new SpecError(cue.line, 'Loop and exit phase need a looping WAV.');
      }
      if ((resolved.sampleLoopIn != null || resolved.sampleLoopOut != null || resolved.sampleLoopFade != null ||
        resolved.sampleReleaseAt != null || resolved.sampleResume) && (resolved.audio !== 'sample' || !resolved.sampleLoop)) {
        throw new SpecError(cue.line, 'Sample-frame loop controls require audio=sample and sampleLoop=true.');
      }
      if (resolved.sampleLoopIn != null && resolved.sampleLoopOut != null && resolved.sampleLoopOut <= resolved.sampleLoopIn + 1) {
        throw new SpecError(cue.line, 'The loop must cover at least two source sample frames.');
      }
    }
    for (const cue of cues) {
      validateCue(cue);
      if (cue.spawnFrom && namedCues.get(cue.spawnFrom)?.visual !== 'particles') {
        throw new SpecError(cue.line, 'spawnFrom must reference an earlier particle cue.');
      }
      if (namedCues.has(cue.name)) throw new SpecError(cue.line, `이미 정의된 cue입니다: ${cue.name}`);
      if (cue.name) namedCues.set(cue.name, cue);
    }
    const variantTargets = new Set();
    for (const variant of variants) {
      const id = `${variant.name}:${variant.cue}`;
      const cue = namedCues.get(variant.cue);
      if (!cue) throw new SpecError(variant.line, `변형 레이어를 찾을 수 없습니다: ${variant.cue}`);
      if (variantTargets.has(id)) throw new SpecError(variant.line, `같은 변형 레이어가 이미 있습니다: ${id}`);
      validateCue({ ...cue, ...variant.overrides, line: variant.line });
      variantTargets.add(id);
    }
    for (const variantName of new Set(variants.map(({ name }) => name))) {
      const prior = new Map();
      const overrides = new Map(variants.filter(({ name }) => name === variantName).map((row) => [row.cue, row]));
      for (const cue of cues) {
        const variant = overrides.get(cue.name);
        const resolved = { ...cue, ...variant?.overrides };
        if (resolved.spawnFrom && prior.get(resolved.spawnFrom)?.visual !== 'particles') {
          throw new SpecError(variant?.line ?? cue.line, 'spawnFrom must reference an earlier particle cue in each variant.');
        }
        prior.set(cue.name, resolved);
      }
    }
    if (variants.length) effect.variants = variants;
    if (presets.size) {
      const names = new Set(['base', ...variants.map(({ name }) => name)]);
      const resolved = new Map();
      const visiting = new Set();
      function inherit(preset) {
        if (resolved.has(preset.name)) return resolved.get(preset.name);
        if (visiting.has(preset.name)) throw new SpecError(preset.line, `프리셋이 순환 참조합니다: ${preset.name}`);
        visiting.add(preset.name);
        const parents = [preset.extends, ...(preset.overlays ?? [])].filter(Boolean).map((name) => {
          if (!presets.has(name)) throw new SpecError(preset.line, `상속할 프리셋을 찾을 수 없습니다: ${name}`);
          return inherit(presets.get(name));
        });
        const explicit = presetVariants.has(preset.name) || parents.some(({ explicit }) => explicit);
        const inherited = parents.filter(({ explicit: selected }) => selected).at(-1);
        const variant = presetVariants.has(preset.name) ? preset.variant : inherited?.preset.variant ?? 'base';
        const inputs = Object.assign({}, ...parents.map(({ preset: parent }) => parent.inputs), preset.inputs);
        const entry = { preset: { ...preset, variant, inputs }, explicit };
        resolved.set(preset.name, entry);
        visiting.delete(preset.name);
        return entry;
      }
      const expandedPresets = [...presets.values()].map((preset) => inherit(preset).preset);
      for (const preset of expandedPresets) {
        if (!names.has(preset.variant)) throw new SpecError(preset.line, `프리셋의 변형을 찾을 수 없습니다: ${preset.variant}`);
        for (const [name, value] of Object.entries(preset.inputs)) {
          if (!Object.hasOwn(inputs, name)) throw new SpecError(preset.line, `프리셋의 입력을 찾을 수 없습니다: ${name}`);
          const input = inputs[name];
          if (input.private || input.binding) throw new SpecError(preset.line, `Preset ${preset.name} cannot override ${name}.`);
          try { preset.inputs[name] = readInputValue(input, value); }
          catch (error) {
            const bounds = !input.type ? input.min + '–' + input.max + ' 범위의 값을 입력하세요.' : error.message;
            throw new SpecError(preset.line, '프리셋 입력 ' + name + ': ' + bounds);
          }
        }
      }
      effect.presets = expandedPresets;
      for (const preset of expandedPresets) presets.set(preset.name, preset);
    }
    function validateSync(item, getSource) {
      if (item.sync?.startsWith('@')) {
        if (!markers.has(item.sync.slice(1)) && !motionMarks.has(item.sync.slice(1))) throw new SpecError(item.line, `마커를 찾을 수 없습니다: ${item.sync}`);
        return;
      }
      const sourceName = item.sync?.split('.')[0];
      if (!sourceName) return;
      const source = getSource(sourceName);
      if (!source || sourceName === item.name) {
        throw new SpecError(item.line, `동기화에 사용할 레이어를 찾을 수 없습니다: ${sourceName}`);
      }
      if ((item.onState ?? null) !== (source.onState ?? null) || item.onPhase !== source.onPhase) {
        throw new SpecError(item.line, '스프라이트 마커와 참조 레이어는 같은 상태와 구간에 있어야 합니다.');
      }
    }
    for (const impact of impacts) validateScope(impact);
    for (const item of [...cues, ...impacts]) validateSync(item, (name) => namedCues.get(name));
    const variantsByName = new Map();
    for (const { name, cue, overrides, line } of variants) {
      if (!variantsByName.has(name)) variantsByName.set(name, new Map());
      variantsByName.get(name).set(cue, { ...namedCues.get(cue), ...overrides, line });
    }
    const synced = [...cues, ...impacts].filter(({ sync }) => sync);
    for (const overrides of variantsByName.values()) {
      const getSource = (name) => overrides.get(name) ?? namedCues.get(name);
      for (const item of overrides.values()) validateSync(item, getSource);
      if ([...overrides.values()].some((item) => item.onState !== namedCues.get(item.name).onState)) {
        for (const item of synced) if (!overrides.has(item.name)) validateSync(item, getSource);
      }
    }
    effect.cues = cues;
    const posed = new Set();
    const flight = effect.flight;
    const flying = new Set(flight ? [flight.motion, ...(flight.branches ?? [])] : []);
    if (flight) {
      const line = commands.find(({ name }) => name === 'flight').line;
      effect.flight = { ...flight, line };
      resolveFields(effect.flight, defaults);
      if (flight.launch === flight.land || !markers.has(flight.launch.slice(1)) || !markers.has(flight.land.slice(1))) {
        throw new SpecError(line, '서로 다른 launch와 land 마커를 정의하세요.');
      }
      if (flying.size !== 1 + (flight.branches?.length ?? 0) || [...flying].some((name) => !motions.has(name))) {
        throw new SpecError(line, 'flight와 branches에 서로 다른 모션을 정의하세요.');
      }
      if ([...flying].some((name) => motions.get(name).target !== 'origin')) {
        throw new SpecError(line, 'flight 모션에는 target=origin을 사용하세요.');
      }
      if ([...states.values()].some(({ motion }) => flying.has(motion))) {
        throw new SpecError(line, 'flight 모션은 상태 머신과 시간을 공유할 수 없습니다.');
      }
    }
    for (const pose of poses) {
      if (!motions.has(pose.motion)) throw new SpecError(pose.line, `모션을 찾을 수 없습니다: ${pose.motion}`);
      if (flying.has(pose.motion)) throw new SpecError(pose.line, 'flight가 궤적 포즈를 생성합니다.');
      if (pose.frame && !motions.get(pose.motion).sprite) throw new SpecError(pose.line, 'frame에는 스프라이트 모션이 필요합니다.');
      if (pose.sync && !markers.has(pose.sync.slice(1))) throw new SpecError(pose.line, '마커를 찾을 수 없습니다: ' + pose.sync);
      posed.add(pose.motion);
    }
    for (const root of roots) {
      if (!motions.has(root.motion) || flying.has(root.motion)) throw new SpecError(root.line, 'root에는 직접 작성한 모션이 필요합니다.');
      if (root.sync && !markers.has(root.sync.slice(1))) throw new SpecError(root.line, 'root의 마커를 찾을 수 없습니다: ' + root.sync);
    }
    for (const phase of phases.values()) {
      if (!motions.has(phase.motion) || phase.at + phase.length > effect.timeline.length) {
        throw new SpecError(phase.line, 'phase에는 등록된 모션과 타임라인 안의 구간을 입력하세요.');
      }
    }
    for (const mark of motionMarks.values()) {
      if (!motions.has(mark.motion) || markers.has(mark.name)) throw new SpecError(mark.line, 'motionmark에는 등록된 모션과 고유한 마커 이름이 필요합니다.');
    }
    for (const motion of motions.values()) {
      if (!['origin', 'impact', 'attached', 'screen'].includes(motion.target)) throw new SpecError(motion.line, '지원하지 않는 모션 기준점입니다.');
      if (motion.target === 'attached' && !motion.anchor) throw new SpecError(motion.line, 'target=attached에는 anchor가 필요합니다.');
      if (!posed.has(motion.name) && !flying.has(motion.name)) throw new SpecError(motion.line, '모션에는 pose 또는 flight가 필요합니다.');
      if (motion.stride != null && !motion.sprite) throw new SpecError(motion.line, 'stride에는 스프라이트 모션이 필요합니다.');
      if (motion.footLock && (!motion.sprite || flying.has(motion.name))) throw new SpecError(motion.line, 'Foot locking needs an authored sprite motion.');
      if (Boolean(motion.upperArm) !== Boolean(motion.forearm) || motion.upperArm && !motion.reachTo || motion.elbowSide && !motion.upperArm) {
        throw new SpecError(motion.line, 'Two-bone reach needs a target and both bone lengths on the upper arm.');
      }
    }
    for (const item of [...joints.values(), ...zones.values()]) {
      if (!motions.has(item.motion)) throw new SpecError(item.line, `모션을 찾을 수 없습니다: ${item.motion}`);
    }
    if (markers.size) effect.markers = [...markers.values()];
    if (markerOrders.length) {
      effect.markerOrders = markerOrders;
      resolveMarkerTimes(effect, resolveParameters(effect));
    }
    if (motions.size) {
      effect.motions = [...motions.values()];
      effect.poses = poses;
    }
    if (roots.length) effect.roots = roots;
    if (phases.size) effect.phases = [...phases.values()];
    if (fields.size) {
      for (const field of fields.values()) {
        if (field.at >= effect.timeline.length || field.offset && !field.sync && !field.startSignal ||
            field.sync && !markers.has(field.sync.slice(1)) && !motionMarks.has(field.sync.slice(1))) {
          throw new SpecError(field.line, 'Field timing must reference the timeline, a known marker, or a start signal.');
        }
      }
      effect.fields = [...fields.values()];
    }
    if (motionMarks.size) effect.motionMarks = [...motionMarks.values()];
    const { markerTimes } = resolveMotionFields(effect, defaults);
    for (const preset of presets.values()) {
      try { resolveMotionFields(effect, resolveParameters(effect, preset.inputs)); }
      catch (error) { throw new SpecError(preset.line, '프리셋 ' + preset.name + ': ' + error.message); }
    }
    for (const zone of zones.values()) {
      validateScope(zone);
      const at = zone.sync ? markerTimes.get(zone.sync.slice(1)) : zone.at;
      if (zone.sync && (!zone.sync.startsWith('@') || at === undefined)) throw new SpecError(zone.line, 'zone의 sync에는 등록된 @marker가 필요합니다.');
      if (at >= effect.timeline.length) throw new SpecError(zone.line, 'zone은 타임라인 종료보다 앞서야 합니다.');
    }
    if (joints.size) effect.joints = [...joints.values()];
    if (zones.size) effect.zones = [...zones.values()];
    if (clocks.length > 64) throw new SpecError(clocks[64].line, '타임라인에는 최대 64개의 clock 구간을 입력하세요.');
    const clockVariants = new Set();
    for (const clock of clocks.sort((a, b) => a.at - b.at)) {
      if (clock.at + clock.length > effect.timeline.length || clock.ramp * 2 > clock.length) {
        throw new SpecError(clock.line, 'clock 시간 또는 진입·복귀 길이가 범위를 벗어났습니다.');
      }
      if (clock.channel !== 'audio' && clock.pitchMode === 'keep') throw new SpecError(clock.line, 'pitchMode=keep은 오디오에만 적용됩니다.');
      if (clock.variant) {
        if (clock.variant !== 'base' && !variantsByName.has(clock.variant)) throw new SpecError(clock.line, `clock의 변형을 찾을 수 없습니다: ${clock.variant}`);
        clockVariants.add(clock.variant);
      }
    }
    for (const variant of [undefined, ...clockVariants]) {
      const clockEnds = new Map();
      let audioPitchMode;
      for (const clock of clocks) {
        if (clock.variant && clock.variant !== variant) continue;
        if (clock.at < (clockEnds.get(clock.channel) ?? 0)) throw new SpecError(clock.line, '같은 변형 및 채널의 clock 구간은 겹칠 수 없습니다.');
        if (clock.channel === 'audio') {
          if (audioPitchMode && audioPitchMode !== clock.pitchMode) throw new SpecError(clock.line, '같은 변형의 오디오 구간에서는 pitchMode가 동일해야 합니다.');
          audioPitchMode = clock.pitchMode;
        }
        clockEnds.set(clock.channel, clock.at + clock.length);
      }
    }
    if (clocks.length) effect.clocks = clocks;
    if (buses.size) effect.buses = [...buses.values()];
    const cameraTimes = new Set();
    for (const key of camera) {
      const marker = key.sync && markerTimes.get(key.sync.slice(1));
      if (key.sync && marker === undefined) throw new SpecError(key.line, '마커를 찾을 수 없습니다: ' + key.sync);
      const at = key.sync ? marker + key.offset : key.at;
      const slot = (key.cameraView ?? '') + ':' + (key.cameraGroup ?? '') + ':' + at;
      if (at < 0 || at > effect.timeline.length || cameraTimes.has(slot)) {
        throw new SpecError(key.line, '카메라 키의 시간이 범위를 벗어났거나 겹칩니다.');
      }
      cameraTimes.add(slot);
    }
    if (camera.length) effect.cameraKeys = camera;
    if (captions.length) {
      if (captions.length > 64) throw new SpecError(captions.at(-1).line, 'Use at most 64 captions.');
      for (const caption of captions) {
        const at = caption.sync ? markerTimes.get(caption.sync.slice(1)) + caption.offset : caption.at;
        if (!(at >= 0 && at < effect.timeline.length)) throw new SpecError(caption.line, 'The caption must begin inside the timeline.');
        if (caption.captionCue && !namedCues.has(caption.captionCue)) throw new SpecError(caption.line, 'The caption needs an existing voice cue.');
      }
      effect.captions = captions;
    }
    const segmentEnds = new Map();
    for (const segment of segments.sort((a, b) => a.at - b.at)) {
      if (!namedCues.has(segment.cue)) throw new SpecError(segment.line, `구간 레이어를 찾을 수 없습니다: ${segment.cue}`);
      if (segment.sprite && !segment.active) throw new SpecError(segment.line, 'A sprite replacement segment must be active.');
      const kind = segment.cue + (segment.sprite ? ':sprite' : ':active');
      if (segment.at < (segmentEnds.get(kind) ?? 0) || segment.at + segment.length > 120000) {
        throw new SpecError(segment.line, '같은 큐의 구간은 겹칠 수 없으며 전체 120초 이내여야 합니다.');
      }
      segmentEnds.set(kind, segment.at + segment.length);
    }
    if (segments.length) effect.segments = segments;
    if (effect.machine || states.size || transitions.length) {
      if (!effect.machine || !states.has(effect.machine.initial)) throw new SpecError(footer.number, 'machine에 등록된 시작 상태를 입력하세요.');
      for (const state of states.values()) {
        if (!motions.has(state.motion)) throw new SpecError(state.line, `상태에 사용할 모션을 찾을 수 없습니다: ${state.motion}`);
      }
      const choices = new Set();
      for (const transition of transitions) {
        const id = `${transition.from}:${transition.when}:${transition.priority ?? 0}:${transition.minSpeed}`;
        if (!states.has(transition.from) || !states.has(transition.to) || choices.has(id)) {
          throw new SpecError(transition.line, '전이 상태를 정의하고 같은 이벤트의 우선순위 또는 최소 속도를 다르게 설정하세요.');
        }
        if (transition.windows?.at(-1).end <= states.get(transition.from).lock) {
          throw new SpecError(transition.line, 'windows에 상태 lock 이후의 구간이 필요합니다.');
        }
        if ((transition.enterAt ?? 0) >= effect.timeline.length) throw new SpecError(transition.line, 'enterAt이 타임라인을 벗어났습니다.');
        choices.add(id);
      }
      effect.states = [...states.values()];
      effect.transitions = transitions;
    }
    const keyTimes = new Set();
    for (const key of keys) {
      if (!namedCues.has(key.cue)) throw new SpecError(key.line, `키프레임 레이어를 찾을 수 없습니다: ${key.cue}`);
      const id = `${key.cue}:${key.property}:${key.at}`;
      if (keyTimes.has(id)) throw new SpecError(key.line, '같은 위치에 키프레임이 이미 있습니다.');
      keyTimes.add(id);
      if (!key.formula && !(typeof key.value === 'string' && reference.test(key.value))) continue;
      resolveTimelineKey(key, defaults);
      for (const preset of effect.presets ?? []) {
        try { resolveTimelineKey(key, resolveParameters(effect, preset.inputs)); }
        catch (error) { throw new SpecError(key.line, `${preset.name}: ${error.message}`); }
      }
    }
    if (impacts.length) {
      for (const impact of impacts) {
        if (impact.at >= effect.timeline.length) throw new SpecError(impact.line, '타격 시점은 타임라인 종료보다 앞서야 합니다.');
        if (impact.motion && !motions.has(impact.motion)) throw new SpecError(impact.line, `모션을 찾을 수 없습니다: ${impact.motion}`);
        if (impact.motion && impact.actors) throw new SpecError(impact.line, 'Use either motion or actors on each impact.');
        for (const name of Object.keys(impact.actors ?? {})) {
          if (!motions.has(name)) throw new SpecError(impact.line, `Unknown impact actor ${name}.`);
        }
      }
      effect.impacts = impacts.sort((a, b) => a.at - b.at);
    }
    if (keys.length) effect.keyframes = keys.sort((a, b) => a.at - b.at);
    return effect;
  }

  for (const command of ['pulse', 'sound']) {
    if (!effect[command]) throw new SpecError(footer.number, `${command} 명령을 추가하세요.`);
  }

  if (effect.storm && !effect.cinematic) {
    throw new SpecError(commands.find(({ name }) => name === 'storm').line, 'storm에는 cinematic 명령이 필요합니다.');
  }

  return effect;
}
