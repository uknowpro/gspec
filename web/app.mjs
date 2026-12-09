import { encodeWav, parseSpec, SpecError, synthesizeEffect, synthesizeStorm } from '../runtime/effect.mjs';
import { defaultOrigin, drawTerrain, ground, pulseDuration, tile, tileAt } from '../runtime/terrain.mjs';
import { cinematicDuration, drawCinematic } from '../runtime/cinematic.mjs';
import { drawStorm, planStorm, stormOrigin } from '../runtime/storm.mjs';
import { projectEditor } from './project-ui.mjs';
import { unityInspector } from './unity-inspector.mjs';
import { impactAt, planTimeline, presentationClocks, visibilityAt } from '../runtime/timeline.mjs';
import { particleReport, particleTrace } from '../runtime/particles.mjs';
import { spatialPlacement } from '../runtime/spatial-stage.mjs';
import { engineStageCoordinates } from '../runtime/engine-units.mjs';
import { drawCueEffects, projectWorldView } from '../runtime/visuals.mjs';
import { decodePCM16Wav, mixTimelineChannels, previewFallbackSound, voicePreviewSamples } from '../runtime/audio.mjs';
import { auditSound, compareTimbre, lowBandOverlap, mixedBusStats, sampleChannels, snapSampleIndex, soundFingerprint, soundMeter, speakerBand, stereoFoldReport, waveformStats } from '../runtime/audio-processing.mjs';
import { audioLoopMetadata, inspectLoop, readSample, sampleWindow } from '../runtime/sample-loop.mjs';
import { checkAudioContact, detectSampleAttacks, withVoiceCaptions } from '../runtime/audio-sync.mjs';
import { scoreAlignment } from '../runtime/score.mjs';
import { scorePreview } from './score-preview.mjs';
import { actorPreview } from './actor-preview.mjs';
import { encodeVorbis, vorbisEncoder } from './audio-vorbis.mjs';
import { completionAt, diagnosticEndColumn, editSelectedCues, formatEffectSelection, indentSource, insertStatement, moveSharedMarkers, offsetAt, retimeCues, sectionNames, setFirstColor, snapPlayhead, sourceContext, spriteReferenceAt, statementNames, stepFrame, writeStatementSetting } from './editor-tools.mjs';
import { formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { cueFields, effectBlockFields, effectField, keyProperties, materials, readSpecCommands, resolveFields, variantCues } from '../runtime/spec.mjs';
import { buildFingerprint, effectFiles, exportEffect, layoutFrames, motionExport, renderBufferBytes, zipFiles } from './export-assets.mjs';
import { frameCheckpoint } from './render-work.mjs';
import { namedPreset, runtimeMarkers, serializeRuntime } from '../runtime/runtime.mjs';
import { formatInputValue, readInputValue, reference as parameterReference, resolveParameters } from '../runtime/parameters.mjs';
import { componentContract, componentImports, effectMediaReferences as mediaReferences, expandedSource, extractComponent, inspectDependencyLock, isolateCues, missingComponentPaths, parseComposedSpec, projectBundleFiles, renameComponentAlias } from '../runtime/components.mjs';
import { compareRecipes, recipeSchema, reviewRecipe } from '../runtime/recipe-review.mjs';
import { attackTargetPositions } from '../runtime/attack.mjs';
import { drawSampleScene, examples, sampleScene, skillStarter, skillStarters } from './samples.mjs';
import { decodeSpritePages, importSpriteFiles, readPng, replaceSpriteSource, spriteFileSelection, spritePath, spriteStore } from './sprite-project.mjs';
import { spriteGenStates } from './sprite-gen.mjs';
import { resolveSpriteEdit } from '../runtime/sprites.mjs';
import { spriteEditor } from './sprite-editor.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { hostRecordingSchema, readHostRecording } from '../runtime/host-session.mjs';
import { cueKind, cueName, drawLayerTracks, setCueSelection } from './editor-timeline.mjs';
import { editorPreferences, readPreference, writePreference } from './editor-preferences.mjs';
import { applyWorkspaceProfile, matchesTemplate, workspaceProfile } from './library-tools.mjs';
import { drawImportPreview } from './sprite-import-preview.mjs';
import { sourceHistory } from './source-history.mjs';
import { effectSymbols, foldedSource, renameComponentMarkerReferences, renameEffectSymbol, sourceBlockEdit, sourceOutline, symbolAt } from './source-navigation.mjs';
import { timingCSV, timingReport } from '../runtime/timing-report.mjs';
import { cameraAt, cameraFraming, cameraViewport } from '../runtime/camera.mjs';
import { referenceVideo } from './reference-video.mjs';
import { busMeters } from './bus-meters.mjs';
import { alignComparisonAudio, matchComparisonAudio } from './comparison.mjs';
import { comparePixels, markerDependencies, motionReadout, pathEditor, placementSettings, projectPreviewPoint, unprojectPreviewPoint } from './authoring.mjs';
import { comparisonRows, defaultEditorKeys, dragSettings, previewInterval, shortcutChord, sourceFix, validateEditorKeys } from './editor-workspace.mjs';
import { handleDelta, sceneHandles } from './stage-controls.mjs';
import { alphaEdgeReport, audioLandmarks, audioMarkerOffsets, audioOnsets, audioPeaks, auditScene, frameTimingReport } from '../runtime/quality.mjs';
import { formatPackBlocks, isPackDocument, packDependencies, parsePack, renamePackAsset, renamePackImports } from '../runtime/pack.mjs';
import { formatPackSource, packFieldHint, packVersionPreview } from '../runtime/pack-authoring.mjs';
import { catalogItems } from '../runtime/pack-catalog.mjs';
import { packEditor } from './pack-editor.mjs';
import { packMedia } from './pack-preview.mjs';
import { preparePackExport } from './pack-export.mjs';
import { environmentResources } from '../runtime/environment.mjs';
import { kitResources } from '../runtime/game-kit.mjs';
import { batchPackMetadata, replacePackField } from './catalog-source.mjs';
import { buildGuide, buildTrace, outputNameInFolder } from './build-provenance.mjs';
import { generatedSpriteName } from '../runtime/pack-images.mjs';
import { flightInspector } from './flight-inspector.mjs';
import { activeCaptions, directorExport } from '../runtime/director.mjs';
import { synthInspector } from './synth-inspector.mjs';
import { exportOutfitAtlas } from './outfit-atlas.mjs';
import { demoCastPositions, demoPhase, paintDemoCast } from '../runtime/demo-character.mjs';
import { demoCharacters, prepareDemoCast } from './demo-characters.mjs';
import { appendDemoScene, editDemoCast } from './demo-scene-source.mjs';
import { atlasStates } from './atlas-import.mjs';
import { engineSpriteDescriptor, isEngineSprite } from './engine-sprite-import.mjs';
import { motionPoint, motionPoseAt } from '../runtime/motion.mjs';
import { exportLevelJobs } from './level-export.mjs';

const get = (id) => document.getElementById(id);
const pageParameters = new URLSearchParams(window.location.search);
const batchMode = pageParameters.get('batch') === '1';
const sourceCommandMode = batchMode && pageParameters.get('authoring') === '1';
let finishBatchStartup;
const batchStartup = batchMode ? new Promise((resolve) => { finishBatchStartup = resolve; }) : undefined;
const source = get('source');
let editHistory = sourceHistory();
const tabHistories = new Map();
const terrain = get('terrain');
const closedTrackFolders = new Set();
const pathPanel = get('authoring-path');
const pathView = pathEditor(get('authoring-path-view'), commitPathKey);
const flightDetails = flightInspector(get('flight-inspector'), commitFlightSettings, (time) => seekTime(time, false));
let referencePixels;
const previewBuffer = document.createElement('canvas');
let localBackground;
let backgroundLoad = 0;
let opaqueBackground = 'scene';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const reference = referenceVideo(get('reference-panel'), download);
const groupMeters = busMeters(get('bus-meters'), get('edit-bus').elements.group, get('bus-mix-details'));
const scoreDetails = scorePreview(get('score-preview'), (time) => seekTime(time, false));
get('score-preview').addEventListener('toggle', () => scoreDetails.paint(position * 1000));
const actorDetails = actorPreview(get('actor-preview'), {
  apply(changes) {
    const changingOutfit = Object.hasOwn(changes, 'outfit');
    gameEvent = { ...gameEvent, ...changes, ...(changingOutfit && { equipment: undefined, swatches: undefined }),
      ...(changes.equipment && { equipment: { ...gameEvent?.equipment, ...changes.equipment } }),
      ...(changes.swatches && { swatches: { ...gameEvent?.swatches, ...changes.swatches } }) };
    gameEvent = JSON.parse(JSON.stringify(gameEvent));
    get('game-event-input').value = JSON.stringify(gameEvent, null, 2);
    refreshPreview();
  },
  save(name, equipment, swatches) {
    if (!valid || !/^[a-z][\w-]*$/i.test(name)) throw new Error('올바른 조합 이름을 입력하세요.');
    const settings = Object.entries({ wear: equipment, swatches }).flatMap(([field, values]) => {
      const entries = Object.entries(values).filter(([, value]) => value != null);
      return entries.length ? [field + '=' + entries.map(([key, value]) => key + ':' + value).join(',')] : [];
    });
    const text = insertStatement(source.value, ['outfit name=' + name, ...settings].join(' '));
    const updated = editorSpec(text);
    source.value = text;
    source.dispatchEvent(new Event('input'));
    jumpToCode(updated.outfits.find((outfit) => outfit.name === name).line);
  },
  edit(line, settings) {
    if (!valid) return;
    let next = source.value;
    for (const [key, value] of Object.entries(settings)) next = writeStatementSetting(next, line, key, value);
    editorSpec(next);
    source.value = next;
    source.dispatchEvent(new Event('input'));
    jumpToCode(line);
  },
  moveMarkers(names, delta) {
    if (!valid || !names.length || !Number.isFinite(delta)) throw new Error('마커와 이동량을 선택하세요.');
    const next = moveSharedMarkers(source.value, effect, names.map((name) => ({ sync: '@' + name })), delta);
    editorSpec(next);
    source.value = next;
    source.dispatchEvent(new Event('input'));
  },
  batch(outfits) {
    downloadProductionJobs('outfits', outfits.map(({ name }) => ({ event: { ...gameEvent, outfit: name, equipment: undefined, swatches: undefined },
      outputDir: 'outfits/' + name })));
  },
  async atlas() {
    if (!valid || preparingSprites || !timeline?.actor) throw new Error('스프라이트 준비가 끝난 뒤 내보내세요.');
    const { filename, bytes } = await makeOutfitAtlas({});
    download(bytes, 'application/zip', filename);
  },
  play() {
    seekTime(0, false);
    if (!playing) togglePlayback();
  },
});
get('actor-preview').addEventListener('toggle', () => actorDetails.paint(position * 1000));
const waveform = get('waveform');
const scrub = get('scrub');
const play = get('play');
const reset = get('reset');
const saveAudio = get('save-audio');
const saveSpec = get('save-spec');
const mute = get('mute');
const status = get('compile-status');
const audioStatus = get('audio-status');
const sampleRate = 44100;
const synthDetails = synthInspector(get('synth-stages'), {
  rate: sampleRate, apply: (stage) => editVariantCue(effect.cues[selectedCue], 'soundStage', stage), stopTimeline: stopPlayback,
});
const examplePath = (name) => `/examples/${name}.gspec`;
const defaultExamplePath = examplePath('thunder_domain');
const builtInComponents = [
  ['part_layered_burst', '착탄과 잔불 구성요소', 'impact tail sound'],
  ['part_cast_sigil', '시전 마법진', '시각 cast 마법'],
  ['part_flight_embers', '투사체 불티', '시각 flight 궤적'],
  ['part_impact_burst', '착탄 화염', '시각 impact 폭발'],
  ['part_tail_embers', '잔불', '시각 tail 장판'],
  ['part_impact_chime', '착탄 공명음', 'sound impact 효과음 마법'],
  ['part_force_impact', '묵직한 충격음', 'sound impact force 효과음'],
  ['part_fire_roar', '불길과 잔불 소리', 'sound tail fire 효과음'],
  ['part_frost_shatter', '얼음 균열음', 'sound impact frost 효과음'],
  ['part_lightning_arc', '전격과 저음 울림', 'sound impact lightning 효과음'],
];
const sampleGroups = {
  skills: ['전투 스킬', ['tide_katana', 'violet_piercer', 'combat_exchange', 'crossing_slash', 'scabbard_flash', 'blink_cut', 'energy_arena', 'violet_enclosure',
    'counter_step', 'arc_circuit', 'guided_fireball', 'guided_fire_arrow']],
  kits: ['장르별 예제 팩', ['genre_field_guide', 'fire_breath_collection', 'blizzard_front_kit', 'ballistics_range_pack', 'platform_contacts_pack',
    'puzzle_board_pack', 'shifting_weather_pack', 'prop_interaction_pack']],
  production: ['제작 예제', ['editor_rehearsal', 'recipe_workbench', 'rig_contact_lab', 'boss_camera_sequence', 'frost_gate_workbench', 'expedition_wardrobe', 'torchtrap_room']],
  pack: ['멀티 자산', ['ember_breath_kit', 'thunder_kit', 'palette_foundry', 'prism_reef', 'furnace_seal', 'ion_materials', 'bastion_tiles', 'aurora_switchyard', 'walkway_control', 'relay_tokens', 'relay_console', 'survey_fixtures', 'particle_pressure']],
  impact: ['충돌', ['surface_response', 'rail_contact_particles', 'ground_impact', 'projectile_lab', 'material_lab', 'counter_step', 'mine_resonance', 'load_test']],
  projectile: ['투사체', ['prism_repeater', 'drone_range', 'twin_drone_range', 'drone_reload_loop', 'flight_corridor', 'flight_response_lab', 'guided_fireball', 'guided_fire_arrow', 'projectile_lab', 'range_patterns', 'shooter_ricochet']],
  breath: ['브레스', ['flame_breath_spell', 'refracted_breath', 'ember_breath_kit', 'fieldcraft_lab']],
  area: ['광역', ['violet_enclosure', 'water_glacier', 'elemental_proving_ground', 'particle_contact_course', 'halo_composition_lab', 'projected_depth_course', 'aurora_bastion', 'faultline_watch', 'fieldcraft_lab', 'particle_emitter_study', 'frost_spell', 'flame_breath_spell', 'storm_patterns', 'pressure_front', 'thunder_domain', 'violet_rift', 'arc_circuit', 'crowd_pulse', 'mine_resonance']],
  environment: ['환경', ['stormglass_weather', 'beacon_director', 'dusk_rainline', 'snowfall_environment', 'after_the_rain', 'load_test', 'window_hours']],
  interface: ['UI 피드백', ['relay_console', 'frost_field_kit', 'soft_ui_sound', 'reward_reveal', 'puzzle_chain', 'screen_alert', 'board_feedback', 'window_hours']],
  audio: ['효과음', ['sound_sync_studio', 'sound_palette_lab', 'harmonic_workbench', 'contact_studio', 'shield_impact', 'valve_gallery', 'reservoir_loop', 'relay_score', 'jingle_signals', 'soft_ui_sound', 'surface_audio_lab', 'mix_bridge_lab', 'element_sound_lab', 'projectile_lab', 'after_the_rain', 'material_lab', 'board_feedback', 'window_hours']],
  motion: ['모션', ['courier_steps', 'patrol_scene', 'mixed_patrol_scene', 'ranger_split_rig', 'survey_walk', 'survey_fixtures', 'field_operator', 'motion_trace_lab', 'motion_route_lab', 'platform_contacts', 'relay_intercept', 'signal_relay', 'inspection_cycle', 'recovery_drill', 'landing_profile', 'counter_step', 'range_patterns']],
};
get('example-category').replaceChildren(new Option('전체', ''), ...Object.entries(sampleGroups).map(([key, [label]]) => new Option(label, key)));
get('skill-starter').replaceChildren(...Object.entries(skillStarters).map(([key, { label }]) => new Option(label, key)));
get('save-skill-starter').addEventListener('click', () => {
  const { name, source: text } = skillStarter(get('skill-starter').value);
  download(formatEffectBlocks(text), 'text/plain', name + '.gspec');
});
const examplePageSize = 14;
const featuredExamples = ['flame_breath_spell', 'refracted_breath'];
let visibleExamples = examplePageSize;
let catalogSources = new Map();
let catalogLoading;
let exampleClipFrame;
let exampleClipName;

function stopExampleClip() {
  cancelAnimationFrame(exampleClipFrame);
  exampleClipFrame = undefined;
  exampleClipName = undefined;
  get('example-clip').hidden = true;
  get('example-clip-toggle').setAttribute('aria-pressed', 'false');
}

function updateExamples() {
  const picker = get('example-picker');
  const group = get('example-category').value;
  const form = get('template-filters');
  const filters = Object.fromEntries(new FormData(form));
  const pool = sampleGroups[group]?.[1] ?? [...new Set([...featuredExamples, ...Object.keys(examples)])];
  const names = pool.filter((name) => matchesTemplate(name, examples[name], sampleGroups, filters, catalogSources.get(name)));
  form.querySelector('output').value = filters.audio && catalogLoading ? '예제 사운드 확인 중' : `${names.length}개 예제`;
  const current = projectFiles.exampleName();
  const page = names.slice(0, visibleExamples);
  if (names.includes(current) && !page.includes(current)) page.push(current);
  picker.replaceChildren(new Option('예제 선택', ''), ...page.map((name) => new Option(examples[name].title, name)));
  picker.value = names.includes(current) ? current : '';
  get('example-more').hidden = visibleExamples >= names.length;
  get('example-copy').disabled = !current || !valid;
  const clip = names.includes(current) && examples[current]?.clip;
  get('example-clip-toggle').hidden = !clip;
  get('example-connection').hidden = !clip;
  if (!clip || exampleClipName !== current) stopExampleClip();
}

let example = '';
let effect;
let storm;
let timeline;
let comparisonTimeline;
let comparing = false;
let comparingMotion = false;
let comparingWeather = false;
let comparisonFocus = 'all';
let comparisonOffset = 0;
let previewScene;
let samples;
let rightSamples;
let mixStats;
const waveformPeaks = new WeakMap();
const snapPeaks = new WeakMap();
const onsetCache = new WeakMap();
let soloCue;
let soloGroup;
let auditionFolder = '';
let audition;
let previewLoop;
let previewSpan;
let editorKeys = { ...defaultEditorKeys };
let spatialEditor = false;
let handlePointer;
let reverse = false;
let valid = false;
let origin = defaultOrigin;
let position = 0;
let duration = 0;
let markerSnapTimes = [];
let selectedCameraIndex;
let playing = false;
let run = 0;
let animation;
let audioContext;
let volume;
let previewVolume = 0.75;
let player;
let muted = false;
const audioAssets = new Map();
let audioLoad = 0;
let preparingAudio = false;
let preparingSprites = false;
let spriteLoad = 0;
let loadedSprite;
const spriteAssets = new Map();
const maskCache = new WeakMap();
const retiredSprites = [];
let sampleNotice = '';
let comparisonNotice = '';
let transparent = false;
let startAtBeginning = false;
let diagnostic;
let inputValues = {};
let exportJob;
let exportPreviewVersion = 0;
let selectedCue = 0;
const cueSelection = new Set([0]);
let activeVariant = 'base';
let activePreset;
let alternateVariant;
let previewMaterial = '';
let previewEvent = '';
let gameEvent;
let previewPlacement;
let comparisonPreset;
let preferences;
let preferenceKey;
let preferenceTimer;
const componentSources = new Map();
const hasComponents = (text) => /^\s*use\s/m.test(text);
const editorSpec = (text) => hasComponents(text) ? parseComposedSpec(text, (path) => componentSources.get(path)) : parseSpec(text);
const projectFiles = projectEditor(source, async (text, { path, preserveHistory } = {}) => {
  componentSources.clear();
  source.value = text;
  editHistory = preserveHistory ? tabHistories.get(path) ?? sourceHistory(text) : sourceHistory(text);
  if (path) tabHistories.set(path, editHistory);
  await compile(true);
  pruneCurrentDocumentMedia();
  restoreDocumentPreferences();
}, defaultExamplePath, {
  read(path) { return workspacePreferences()?.drafts?.[path]; },
  write(path, draft) {
    const workspace = workspacePreferences();
    if (!workspace) return;
    workspace.drafts ??= Object.create(null);
    delete workspace.drafts[path];
    if (draft && new TextEncoder().encode(draft.saved + draft.draft).length <= 120000) workspace.drafts[path] = draft;
    for (const name of Object.keys(workspace.drafts).slice(0, -4)) delete workspace.drafts[name];
    schedulePreferences();
  },
});
const sprites = spriteStore(projectFiles.hasProject);
const characters = batchMode ? null : demoCharacters(get('demo-characters'), {
  async load(path) { return (await sprites.load(path)).data; },
  requiredAnchors: (name) => examples[name]?.casterAnchors ?? [],
  canStore: projectFiles.hasProject,
  change: storeDemoCharacters,
  render,
  openImport: openCharacterImport,
  writeScene(settings, paths) {
    const result = appendDemoScene(source.value, settings, paths);
    applyEffectEdit(result.source);
    return result.name;
  },
  editCast(scene, entry, previous, options) {
    applyEffectEdit(editDemoCast(source.value, scene, entry, previous, options));
  },
  snapshot(effectOnly = false, at, includeMeta = false) {
    if (!valid || !effect) return;
    const name = `${effect.name}-${effectOnly ? 'effect' : 'scene'}`;
    const time = timeline && at !== undefined ? Math.min(timeline.duration, at) / 1000 : position;
    const frame = effectOnly || at !== undefined ? document.createElement('canvas') : terrain;
    if (frame !== terrain) {
      frame.width = terrain.width;
      frame.height = terrain.height;
      const options = { transparent: true, sprites: spriteAssets };
      if (!effectOnly && timeline) drawPreview(frame, timeline, time);
      else if (timeline) drawCueEffects(frame, timeline, time * 1000, options);
      else if (storm) drawStorm(frame, effect, storm, time, options);
      else if (effect.cinematic) drawCinematic(frame, effect, time, origin, options);
      else drawTerrain(frame, effect.pulse, time, origin, options);
    }
    const camera = !effectOnly && timeline ? previewCamera(timeline, time) : undefined;
    const scene = characters.scene();
    const metadata = { version: 1, effect: effect.name, ...(scene && !effectOnly && { scene: scene.name }),
      timeMs: Number((time * 1000).toFixed(3)), width: frame.width, height: frame.height,
      ...(timeline && !effectOnly && { shakeStrength: screenEffectStrength('shake-effect-level') }),
      ...(camera?.key && { camera: { x: camera.key.x * camera.strength, y: camera.key.y * camera.strength,
        scale: camera.scale, angle: (camera.key.angle ?? 0) * camera.strength } }) };
    frame.toBlob((image) => {
      if (!image) return;
      download(image, 'image/png', name + '.png');
      if (includeMeta) download(JSON.stringify(metadata, null, 2), 'application/json', name + '.json');
    });
  },
});
const packWorkspace = packEditor(get('pack-workspace'), {
  loadSprite: loadPackSprite,
  loadAudio: loadPackAudio,
  masks: spriteMaskMap,
  catalogScope: () => projectFiles.documentKey(),
  catalogPreferences: packCatalogPreferences,
  jumpToSource: (line) => jumpToCode(line),
  batchEdit: (names, fields) => applyPackEdit(batchPackMetadata(source.value, names, fields)),
  editField: (line, field, value) => applyPackEdit(replacePackField(source.value, line, field, value)),
  exportSelection: async (pack, selection, settings, media) => (await savePackExport(pack, selection, settings, media)).output,
  async rename(before, after) {
    const text = renamePackAsset(source.value, before, after);
    parsePack(text, (path) => componentSources.get(path));
    const saved = await projectFiles.renameLinkedSources(text, (document, owner) => renamePackImports(document, owner, before, after));
    if (saved !== false) return Boolean(saved);
    source.value = text;
    source.dispatchEvent(new Event('input'));
    return true;
  },
});

function applyPackEdit(revised) {
  if (!valid) throw new Error('코드 오류를 수정한 뒤 적용하세요.');
  if (revised === source.value) return;
  parsePack(revised, (path) => componentSources.get(path));
  source.value = revised;
  source.dispatchEvent(new Event('input'));
}

function applyEffectEdit(revised) {
  if (!valid) throw new Error('코드 오류를 수정한 뒤 적용하세요.');
  if (revised === source.value) return;
  editorSpec(revised);
  source.value = revised;
  source.dispatchEvent(new Event('input'));
}

async function loadPackSprite(path) {
  const { data } = await sprites.load(path, { refresh: batchMode });
  return { ...await decodeSpritePages(data), raw: data.images };
}

async function loadPackAudio(path, signal) {
  let response = await fetch('/api/project/audio?path=' + encodeURIComponent(path), { signal });
  if (!response.ok && /^examples\/media\/[\w.-]+\.wav$/i.test(path)) response = await fetch('/' + path, { signal });
  if (!response.ok) throw new Error('Could not load sample: ' + path);
  const bytes = await response.arrayBuffer();
  return { ...decodePCM16Wav(bytes), bytes };
}

async function readSourceMedia(path, signal) {
  const endpoint = path.endsWith('.wav') ? 'audio' : path.endsWith('.sprite.json') ? 'sprite' : 'image';
  const mediaURL = /^sprite-samples\/[\w.-]+\.(?:png|sprite\.json)$/i.test(path)
    ? '/' + path : '/api/project/' + endpoint + '?path=' + encodeURIComponent(path);
  let response = await fetch(mediaURL, { signal });
  if (response.status === 404 && /^examples\/media\/[\w.-]+\.wav$/i.test(path)) response = await fetch('/' + path, { signal });
  if (!response.ok) throw new Error('Could not package media ' + path + ' · ' + (await response.text()).trim());
  return new Uint8Array(await response.arrayBuffer());
}

async function savePackExport(pack, selection, settings, loaded = {}, options = {}) {
  const environment = selection.type === 'environment' ? pack.environments.get(selection.name) : undefined;
  if (selection.type === 'environment' && !environment) throw new RangeError('Unknown environment: ' + selection.name);
  const gameKit = selection.type === 'gamekit' ? pack.gameKits.get(selection.name) : undefined;
  if (selection.type === 'gamekit' && !gameKit) throw new RangeError('Unknown game kit: ' + selection.name);
  const assets = selection.type === 'asset' ? [pack.assets.get(selection.name)]
    : environment ? [...environmentResources(environment).timed].map((name) => pack.assets.get(name))
      : gameKit ? [...kitResources(gameKit)].map((name) => pack.assets.get(name))
        : ['atlas', 'material', 'tileset'].includes(selection.type) ? [] : [...pack.assets.values()];
  if (assets.some((asset) => !asset)) throw new RangeError('Unknown asset: ' + selection.name);
  const paths = packMedia(assets.filter(({ effect }) => effect?.timeline));
  const selectedSprites = new Map(loaded.sprites);
  const selectedAudio = new Map(loaded.audio);
  const transient = [];
  try {
    const results = await Promise.allSettled([
      ...[...paths.sprites].filter((path) => !generatedSpriteName(path) && !selectedSprites.has(path)).map(async (path) => {
        const sprite = await loadPackSprite(path);
        selectedSprites.set(path, sprite);
        transient.push(sprite);
      }),
      ...[...paths.audio].filter((path) => !selectedAudio.has(path)).map(async (path) => selectedAudio.set(path, await loadPackAudio(path))),
    ]);
    const failure = results.find(({ status }) => status === 'rejected');
    if (failure) throw failure.reason;
    const identity = await buildIdentity();
    const defaults = pack.assetMetadata.get(selection.name);
    const provenance = buildTrace(source.value, options.buildSource ?? projectFiles.documentKey(), pack,
      (path) => componentSources.get(path), { ...settings, preset: settings.preset ?? defaults?.preset },
      { profile: options.profile, options: { selection, width: options.width ?? defaults?.width, height: options.height ?? defaults?.height,
        fps: options.fps ?? defaults?.fps, format: options.textureFormat, wavFormat: options.wavFormat } });
    const { filename, fingerprint, render, metrics } = await preparePackExport(pack, selection, settings,
      { sprites: selectedSprites, audio: selectedAudio, masks: spriteMaskMap }, { ...options, ...identity, provenance, readSourceMedia });
    const path = projectFiles.outputPath(filename) ?? filename;
    if (fingerprint && await projectFiles.hasBuild(filename, fingerprint)) return { output: path, cached: true,
      ...(options.explainCache && { cacheReason: 'verified-fingerprint' }) };
    const archive = await render();
    try {
      if (!await projectFiles.saveBundle(filename, archive, undefined, options.keepExisting)) download(archive, 'application/zip', filename.split('/').at(-1));
    } catch (error) {
      if (!fingerprint || error.status !== 412) throw error;
      if (await projectFiles.hasBuild(filename, fingerprint)) return { output: path, cached: true };
      await projectFiles.saveBundle(filename, archive);
    }
    return { output: path, ...(fingerprint && { cached: false }), ...(metrics && { metrics }),
      ...(options.explainCache && { cacheReason: fingerprint ? 'no-verified-archive-for-fingerprint' : 'incremental-disabled' }) };
  } finally {
    for (const sprite of transient) for (const image of sprite.images) image.close();
  }
}

async function buildIdentity(signal) {
  const response = await fetch('/api/renderer', { signal });
  if (!response.ok) throw new Error('Could not identify the renderer.');
  return { renderer: await response.text(), applicationVersion: response.headers.get('X-GSpec-Version') ?? undefined };
}
if (!batchMode) {
  void buildIdentity().then(({ applicationVersion }) => {
    if (applicationVersion) get('running-version').value = `${window.gspecPreferences ? '설치판' : '포터블'} ${applicationVersion}`;
  }).catch(() => {});
}
const toolForm = get('sprite-tool-form');
toolForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const result = get('sprite-tool-status');
  const submit = toolForm.querySelector('button[type=submit]');
  if (submit.disabled) return;
  const { mode, provider, prompt, reference: input } = toolForm.elements;
  const reference = input.files[0];
  if (reference && reference.size > 23 * 1024 * 1024) { result.value = 'PNG 파일은 23 MiB 이하여야 합니다.'; return; }
  submit.disabled = true;
  result.value = 'sprite-gen 실행 중';
  try {
    const image = reference ? await readPng(reference) : undefined;
    const response = await fetch('/api/project/tools/sprite-gen', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: mode.value, provider: provider.value, prompt: prompt.value, image }) });
    if (!response.ok) throw new Error((await response.text()).trim());
    const data = new DataTransfer();
    data.items.add(new File([await response.blob()], 'sprite-gen.png', { type: 'image/png' }));
    const field = get('sprite-import').elements.files;
    field.files = data.files;
    field.dispatchEvent(new Event('change'));
    result.value = 'PNG를 만들었습니다. 위에서 이름을 입력하고 가져오세요.';
  } catch (error) {
    result.value = error.message;
  } finally {
    submit.disabled = false;
  }
});
const sequenceEditor = spriteEditor({
  element: get('sprite-editor'), store: sprites,
  onOpen(path, clip) {
    loadedSprite = { path, clip };
    get('sprite-use').disabled = !valid || !timeline;
    get('sprite-use-demo').disabled = !characters;
  },
  onChange(path, data) {
    const visible = spriteAssets.get(path);
    const clip = resolveSpriteEdit(data.clip, data.edit);
    characters?.edit(path, clip);
    if (visible) {
      spriteAssets.set(path, { ...visible, clip });
      stopPlayback();
      prepareScene(effect, origin, false);
      updateTimeline();
    }
    render();
  },
  onSave(path, data) {
    if (!projectFiles.hasProject()) download(JSON.stringify(data), 'application/json', path.split('/').at(-1));
  },
});
const spriteImportForm = get('sprite-import');
const cancelSpriteImport = get('sprite-import-cancel');
const unitySources = unityInspector(get('unity-inspector'), {
  canInspect: projectFiles.hasProject,
  saveSprite(path, data) { return sprites.save(path, data); },
  assignPreview: characters ? (path) => characters.assign(path) : undefined,
  downloadPackage(data, name) { download(JSON.stringify(data), 'application/json', name); },
  downloadDraft(text, filename) { download(text, 'text/plain', filename); },
  async openSprite(path) {
    get('sprite-panel').open = true;
    const { data } = await sprites.load(path);
    const asset = await decodeSpritePages(data);
    spriteAssets.set(path, asset);
    loadedSprite = { path, clip: asset.clip };
    get('sprite-use').disabled = !valid || !timeline;
    get('sprite-use-demo').disabled = !characters;
    await sequenceEditor.open(path);
  },
});
let importPreviewVersion = 0;

function openCharacterImport(role, items) {
  const form = spriteImportForm;
  const field = form.elements.files;
  if (form.querySelector('[type=submit]').disabled) return;
  get('sprite-panel').open = true;
  form.elements.role.value = role;
  if (items) {
    try {
      const selection = spriteFileSelection(items);
      const transfer = new DataTransfer();
      for (const file of selection.ordered) transfer.items.add(file);
      field.files = transfer.files;
      form.elements.name.value = selection.name;
      form.elements.replace.checked = false;
      field.dispatchEvent(new Event('change'));
    } catch (error) {
      field.value = '';
      field.dispatchEvent(new Event('change'));
      get('sprite-status').value = error.message;
    }
  }
  field.focus();
}

function importOptions(form, name) {
  const { fps, state, columns, rows, autoSlice, gutter } = form.elements;
  return { name, fps: Number(fps.value), state: state.value || undefined, columns: columns.valueAsNumber, rows: rows.valueAsNumber,
    autoSlice: autoSlice.checked, gutter: gutter.valueAsNumber };
}

async function updateImportPreview() {
  const version = ++importPreviewVersion;
  const { files, role } = spriteImportForm.elements;
  const panel = get('sprite-import-preview');
  const info = get('sprite-import-info');
  const canvas = get('import-frames');
  panel.hidden = !files.files.length;
  canvas.hidden = true;
  if (panel.hidden) return;
  info.value = '프레임 확인 중';
  const isCurrent = () => version === importPreviewVersion;
  try {
    const selection = spriteFileSelection([...files.files]);
    const target = role.selectedOptions[0]?.textContent;
    const data = await importSpriteFiles(selection.ordered, importOptions(spriteImportForm, 'preview'));
    const kind = data.origin?.format ?? (selection.manifests ? '시트 JSON' : selection.images > 1 ? 'PNG 시퀀스' : 'PNG 이미지');
    if (!isCurrent()) return;
    const preview = await drawImportPreview(canvas, data, isCurrent);
    if (!isCurrent()) return;
    canvas.hidden = false;
    info.value = `${preview}\n${kind} · ${target}\n${selection.ordered.map(({ name }) => name).join(', ')}`;
  } catch (error) {
    if (isCurrent()) info.value = `미리보기 오류 · ${error.message}`;
  }
}

spriteImportForm.elements.files.addEventListener('change', async (event) => {
  const field = event.target;
  const manifest = [...field.files].find(({ name }) => /\.(json|tres|yy)$/i.test(name));
  const picker = field.form.elements.state;
  const version = ++importPreviewVersion;
  picker.replaceChildren();
  picker.parentElement.hidden = true;
  if (manifest || field.files.length > 1) {
    field.form.elements.columns.value = '1';
    field.form.elements.rows.value = '1';
    field.form.elements.autoSlice.checked = false;
  }
  get('sprite-status').value = '';
  try {
    if (manifest && manifest.size <= 1024 * 1024) {
      const content = await manifest.text();
      const data = isEngineSprite(manifest.name) ? null : JSON.parse(content);
      const frameTags = atlasStates(data);
      const states = isEngineSprite(manifest.name) ? engineSpriteDescriptor(manifest.name, content).states
        : [...spriteGenStates(data), ...frameTags];
      if (version !== importPreviewVersion) return;
      picker.replaceChildren(...(frameTags.length ? [new Option('전체 프레임과 태그', '')] : []), ...states.map((name) => new Option(name)));
      picker.parentElement.hidden = !states.length;
    }
  } catch {
    // The import form reports malformed descriptors on submission.
  }
  if (version === importPreviewVersion) updateImportPreview();
});
for (const key of ['fps', 'state', 'columns', 'rows', 'autoSlice', 'gutter', 'role']) {
  spriteImportForm.elements[key].addEventListener('change', updateImportPreview);
}
cancelSpriteImport.addEventListener('click', () => {
  const { files, role } = spriteImportForm.elements;
  files.value = '';
  role.value = '';
  files.dispatchEvent(new Event('change'));
  files.focus();
});

get('sprite-import').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const output = get('sprite-status');
  const submit = form.querySelector('button[type=submit]');
  if (submit.disabled) return;
  submit.disabled = true;
  cancelSpriteImport.disabled = true;
  form.elements.files.disabled = true;
  try {
    const name = form.elements.name.value.trim();
    const path = spritePath(name);
    const role = form.elements.role.value;
    const documentKey = projectFiles.documentKey();
    const workspace = projectFiles.workspaceKey();
    if (!form.elements.replace.checked && await sprites.exists(path)) throw new Error(`같은 이름의 스프라이트가 있습니다 · ${path}`);
    const incoming = await importSpriteFiles([...form.elements.files.files], importOptions(form, name));
    const before = form.elements.replace.checked ? await sprites.load(path, { refresh: projectFiles.hasProject() }) : undefined;
    const { data, lost, added } = before ? replaceSpriteSource(before.data, incoming) : { data: incoming, lost: 0, added: 0 };
    const asset = await decodeSpritePages(data);
    try { await sprites.save(path, data, before?.revision); }
    catch (error) { asset.images.forEach((image) => image.close()); throw error; }
    const old = spriteAssets.get(path);
    void characters?.reload(path);
    if (old && exportJob) retiredSprites.push(...old.images);
    else old?.images.forEach((image) => image.close());
    spriteAssets.set(path, asset);
    loadedSprite = { path, clip: asset.clip };
    if (valid && timeline) {
      stopPlayback();
      prepareScene();
      updateTimeline();
    }
    await sequenceEditor.open(path);
    get('sprite-use').disabled = !valid || !timeline;
    get('sprite-use-demo').disabled = !characters;
    if (!projectFiles.hasProject()) download(JSON.stringify(data), 'application/json', path.split('/').at(-1));
    const applied = role && documentKey === projectFiles.documentKey() && workspace === projectFiles.workspaceKey()
      && await characters?.assign(path, role);
    output.value = `${path} · ${asset.clip.frames.length}프레임${applied ? ' · 시연에 적용됨' : ''}${lost || added ? ` · 편집 조정 ${lost} · 새 원본 ${added}` : ''}`;
  } catch (error) {
    output.value = error.message;
  } finally {
    submit.disabled = false;
    cancelSpriteImport.disabled = false;
    form.elements.files.disabled = false;
  }
});
get('sprite-use-demo').addEventListener('click', () => {
  if (loadedSprite) void characters?.assign(loadedSprite.path);
});
get('sprite-use').addEventListener('click', () => {
  if (!valid || !timeline || !loadedSprite) return;
  const at = Math.min(timeline.duration - 1, Math.round(position * 1000));
  const extent = Math.max(...loadedSprite.clip.frames.map(({ width, height }) => Math.max(width, height)));
  source.value = insertStatement(source.value, `cue at=${at}ms visual=sprite sprite=${loadedSprite.path} size=${Math.min(2048, extent)}px lifetime=${Math.ceil(loadedSprite.clip.duration)}ms`);
  source.dispatchEvent(new Event('input'));
});

function setStatus(state, message) {
  status.dataset.state = state;
  get('status-text').textContent = message;
  get('go-to-error').hidden = !diagnostic;
  const related = diagnostic?.related?.at(-1);
  get('go-to-related-error').hidden = !related;
  get('go-to-related-error').title = related ? `${related.path}:${related.line}` : '';
  const correction = sourceFix(source.value, diagnostic);
  const quickFix = get('source-quick-fix');
  quickFix.hidden = !correction;
  if (correction) {
    quickFix.querySelector('[data-fix-before]').textContent = correction.before || '파일 끝';
    quickFix.querySelector('[data-fix-after]').textContent = correction.after;
  }
}

function updatePackHelp() {
  const active = isPackDocument(source.value);
  const hint = get('pack-field-hint');
  const stack = active ? [] : sourceContext(source.value, source.selectionStart);
  const { keys, children } = effectBlockFields(stack.at(-1), stack.at(-2));
  const line = source.value.slice(0, source.selectionStart).split('\n').at(-1);
  const key = /^\s*([\w-]+)\s*=/.exec(line)?.[1];
  const focused = get('source-setting-hint');
  focused.hidden = active || !key || !keys.includes(key);
  if (!focused.hidden) {
    const field = effectField(key, stack.at(-1));
    focused.value = field.choices ? `${key} · ${field.choices.join(', ')}` : field.min != null
      ? `${key} · ${field.min}–${field.max}${field.unit ?? ''}` : key;
  }
  const fields = keys.map((name) => {
    const { unit, min, max, defaultValue } = effectField(name, stack.at(-1));
    const parts = [unit, min !== undefined ? min + '–' + max : '', defaultValue != null ? '기본 ' + defaultValue : ''].filter(Boolean);
    return parts.length ? name + ' (' + parts.join(', ') + ')' : name;
  });
  hint.textContent = active ? packFieldHint(source.value, source.selectionStart) : [...children, ...fields].join(' · ');
  hint.hidden = !hint.textContent;
  get('format-selected-source').disabled = !valid || source.selectionStart === source.selectionEnd;
  const before = source.value.slice(0, source.selectionDirection === 'backward' ? source.selectionStart : source.selectionEnd);
  get('source-position').value = (before.split('\n').length) + '행 ' + (before.length - before.lastIndexOf('\n')) + '열';
  if (!get('source-outline').hidden) updateOutlineSymbol();
}

function syncScroll() {
  get('highlight').scrollTop = source.scrollTop;
  get('highlight').scrollLeft = source.scrollLeft;
  get('gutter').scrollTop = source.scrollTop;
}

function highlightSource() {
  const names = [...statementNames, ...sectionNames];
  const tokenPattern = new RegExp(`//[^\\n]*|(?<=^|[\\n])[ \\t]*#[ \\t][^\\n]*|"[^"\\n]*"|\\b\\w+(?=[ \\t]*=)|[\\$@][\\w.-]+|\\b(?:input|derived|marker)\\.[\\w.-]+|\\b(?:${names.join('|')})\\b|#[\\da-f]{6}\\b|\\b\\d+(?:\\.\\d+)?(?:tiles/s|tiles|ms|Hz|px(?:/s2?)?|deg(?:/s)?|%)?`, 'gim');
  const fragment = document.createDocumentFragment();
  let previous = 0;

  for (const token of source.value.matchAll(tokenPattern)) {
    const value = token[0];
    const span = document.createElement('span');
    if (value.startsWith('//') || /^\s*#[ \t]/.test(value)) span.className = 'syntax-comment';
    else if (/^[\$@]|^(input|derived|marker)\./.test(value)) span.className = 'syntax-reference';
    else if (/^[ \t]*=/.test(source.value.slice(token.index + value.length))) span.className = 'syntax-config';
    else if (names.includes(value)) span.className = 'syntax-keyword';
    else span.className = 'syntax-value';

    span.textContent = value;
    fragment.append(source.value.slice(previous, token.index), span);
    previous = token.index + value.length;
  }

  fragment.append(source.value.slice(previous), '\n');
  get('highlight').replaceChildren(fragment);
  get('gutter').textContent = source.value.split('\n').map((_, index) => index + 1).join('\n');
  syncScroll();
}

function drawWaveform() {
  const context = waveform.getContext('2d');
  const { width, height } = waveform;
  context.clearRect(0, 0, width, height);
  const { left, right } = audition ?? {};
  const report = get('audio-onset-report');
  const plan = auditionPlan();
  const hasAudio = plan?.events.some(({ audio }) => audio !== 'none');
  const status = !plan ? '' : !left?.length ? (hasAudio ? '효과음 트랙 비활성 또는 음소거' : '효과음 트랙 없음')
    : muted ? '미리듣기 음소거' : '';
  report.value = status;
  if (!left?.length || !duration) return;

  const columns = Math.max(1, Math.min(width, Math.round(width * left.length / sampleRate / duration)));
  context.fillStyle = '#244039';
  context.fillRect(0, 6, columns, height - 12);
  context.strokeStyle = '#84ddba';
  context.beginPath();

  for (let column = 0; column < columns; column++) {
    const start = Math.floor(column * left.length / columns);
    const end = Math.ceil((column + 1) * left.length / columns);
    let peak = 0;
    for (let index = start; index < end; index++) peak = Math.max(peak, Math.abs(left[index]), Math.abs(right?.[index] ?? 0));

    const amplitude = Math.min(height / 2, 1 + peak * height * 0.9);
    context.moveTo(column + 0.5, height / 2 - amplitude);
    context.lineTo(column + 0.5, height / 2 + amplitude);
  }

  context.stroke();
  if (get('show-audio-onsets').checked) {
    if (!onsetCache.has(left)) onsetCache.set(left, { onsets: audioOnsets(left, right, sampleRate), landmarks: audioLandmarks(left, right),
      left: auditSound(left, sampleRate),
      ...(right && { right: auditSound(right, sampleRate) }) });
    const { onsets, landmarks, left: metrics, right: stereo } = onsetCache.get(left);
    const sampleTimes = (values) => values.filter((value) => value !== undefined).map((sample) => sample / sampleRate);
    for (const [times, color, from, to] of [[markerSnapTimes, '#DCC4FF', height / 2, height],
      [onsets.map((time) => time / 1000), '#FFD793', 0, height / 2],
      [sampleTimes([landmarks.first, landmarks.last]), '#99E5E2', 0, height],
      [sampleTimes([landmarks.peak]), '#FFC397', 0, height]]) {
      context.strokeStyle = color;
      context.beginPath();
      for (const time of times) {
        const x = Math.floor(time * width / duration) + 0.5;
        context.moveTo(x, from);
        context.lineTo(x, to);
      }
      context.stroke();
    }
    const display = (value) => value > 0 ? (20 * Math.log10(value)).toFixed(1) + ' dBFS' : '−∞ dBFS';
    const point = (sample) => `${(sample * 1000 / sampleRate).toFixed(2)}ms (샘플 ${sample})`;
    const deltas = audioMarkerOffsets(timeline?.markers ?? [], onsets).slice(0, 4).map(({ name, offsetMs }) =>
      `${name} ${offsetMs > 0 ? '+' : ''}${offsetMs}ms`);
    report.value = (status ? status + ' · ' : '') +
      `어택 ${onsets.length}개${onsets.length ? ` · 첫 어택 ${onsets[0]}ms` : ''} · 피크 ${display(Math.max(metrics.peak, stereo?.peak ?? 0))}` +
      ` · RMS ${display(Math.max(metrics.rms, stereo?.rms ?? 0))}${metrics.sharpStart || stereo?.sharpStart ? ' · 급격한 시작' : ''}` +
      (metrics.sharpEnd || stereo?.sharpEnd ? ' · 급격한 종료' : '') +
      (landmarks.first === undefined ? '' : ` · 시작 ${point(landmarks.first)} · 끝 ${point(landmarks.last)} · 최대 ${point(landmarks.peak)}`) +
      (deltas.length ? ' · 마커 대비 ' + deltas.join(', ') : '');
  }
}

get('show-audio-onsets').addEventListener('change', drawWaveform);
get('audio-scrub-play').addEventListener('click', async () => {
  if (!audition?.left?.length || preparingAudio) return;
  synthDetails.stop();
  stopPlayback();
  const request = run;
  const count = Math.round(Number(get('audio-scrub-window').value) * sampleRate / 1000);
  const { left, right } = audition;
  const start = Math.max(0, Math.min(left.length - count, Math.round(position * sampleRate - count / 2)));
  const length = Math.min(count, left.length - start);
  if (!length) return;
  try {
    await resumePreviewAudio();
    if (request !== run) return;
    const buffer = audioContext.createBuffer(right ? 2 : 1, length, sampleRate);
    const fade = Math.max(1, Math.min(Math.round(sampleRate * 0.006), Math.floor(length / 2)));
    for (const [index, input] of [left, right].entries()) {
      if (!input) continue;
      const samples = buffer.getChannelData(index);
      const excerpt = input.subarray(start, start + length);
      samples.set(get('audio-scrub-speaker').checked ? speakerBand(excerpt, sampleRate) : excerpt);
      for (let i = 0; i < fade; i++) {
        const ramp = i / fade;
        samples[i] *= ramp;
        samples[length - i - 1] *= ramp;
      }
    }
    const node = audioContext.createBufferSource();
    player = node;
    node.buffer = buffer;
    node.connect(volume);
    node.onended = () => {
      node.disconnect();
      if (player === node) player = undefined;
    };
    node.start();
  } catch {
    if (request === run) {
      audioStatus.textContent = '선택한 구간을 재생할 수 없습니다.';
      audioStatus.hidden = false;
    }
  }
});

const sampleAttackCache = new WeakMap();

function selectedSample() {
  const event = timeline?.events.find(({ id, audio }) => id.split(':')[0] === String(selectedCue) && audio === 'sample');
  const asset = event && audioAssets.get(event.sample);
  return asset && { event, asset };
}

function updateSampleTrim() {
  const data = valid && selectedSample();
  const panel = get('sample-trim');
  panel.hidden = !data;
  if (!data) return;
  const { event, asset } = data;
  const length = Math.ceil(asset.samples.length * 1000 / asset.rate);
  const positionControl = get('sample-position');
  positionControl.max = length;
  if (positionControl.dataset.sample !== event.sample) {
    positionControl.dataset.sample = event.sample;
    positionControl.value = event.sampleStart ?? 0;
  }
  const position = positionControl.valueAsNumber;
  const start = event.sampleStart ?? 0;
  const end = Math.min(length, event.sampleEnd ?? length);
  const readOnly = event.component || activeVariant !== 'base' && !event.name;
  get('sample-set-start').disabled = Boolean(readOnly) || position >= end;
  get('sample-set-end').disabled = Boolean(readOnly) || position <= start;
  get('sample-position-value').value = `${position}ms · ${start}–${end}ms${asset.left ? ' · Stereo' : ''}`;
  const { main } = sampleChannels(event, asset);
  const window = sampleWindow(event, asset);
  const attacks = get('sample-attacks');
  const key = [event.sample, event.sampleChannels, window.start, window.end].join(' ');
  if (attacks.dataset.window !== key || attacks.asset !== asset) {
    const before = attacks.value;
    if (!sampleAttackCache.has(asset)) sampleAttackCache.set(asset, new Map());
    const cache = sampleAttackCache.get(asset);
    const channel = event.sampleChannels ?? 'mono';
    if (!cache.has(channel)) cache.set(channel, detectSampleAttacks(main, asset.rate, 16));
    const candidates = cache.get(channel).filter(({ frame }) => frame >= window.start && frame < window.end);
    attacks.replaceChildren(...candidates.map(({ frame, at }) => new Option(`${at.toFixed(1)}ms · ${frame}`, String(frame))));
    if ([...attacks.options].some(({ value }) => value === before)) attacks.value = before;
    attacks.dataset.window = key;
    attacks.asset = asset;
  }
  const contactMarker = get('sample-contact-marker');
  const markers = timeline.markers ?? [];
  const selection = contactMarker.value;
  const cueKey = `${event.id}:${event.name}:${event.sample}:${event.sync ?? ''}`;
  const pointKey = markers.map(({ name, timeMs }) => `${name}:${timeMs}`).join(',');
  if (contactMarker.dataset.markers !== pointKey) {
    contactMarker.replaceChildren(...markers.map(({ name, timeMs }) => new Option(`${name} · ${timeMs}ms`, name)));
    if (markers.some(({ name }) => name === selection)) contactMarker.value = selection;
    contactMarker.dataset.markers = pointKey;
  }
  if (contactMarker.dataset.cue !== cueKey) {
    const bound = event.sync?.replace(/^@|^marker\./, '');
    const closest = bound || markers.reduce((best, next) => !best || Math.abs(next.timeMs - event.time) < Math.abs(best.timeMs - event.time) ? next : best, undefined)?.name;
    if (closest && markers.some(({ name }) => name === closest)) contactMarker.value = closest;
    contactMarker.dataset.cue = cueKey;
  }
  get('sample-align-contact').disabled = Boolean(readOnly) || event.sampleLoop || !attacks.options.length || !markers.length;
  get('sample-contact-report').value = event.sampleContact == null ? '' : `타격 기준 ${event.sampleContact}ms · WAV를 트리밍해도 연결된 마커에 맞춥니다.`;
  const form = get('sample-loop-editor');
  form.hidden = !event.sampleLoop;
  if (!form.hidden) {
    const { elements } = form;
    const fields = { start: window.loopIn, end: window.loopOut, fade: window.crossfade, phase: event.sampleLoopPhase ?? 0, exitPhase: event.sampleExitPhase ?? 0 };
    for (const [name, value] of Object.entries(fields)) {
      const field = elements[name];
      field.disabled = Boolean(readOnly);
      if (document.activeElement !== field) field.value = String(value);
    }
    form.querySelector('button[type=submit]').disabled = Boolean(readOnly);
    elements.start.min = window.start;
    elements.start.max = window.end - 2;
    elements.end.max = window.end;
    elements.fade.max = Math.floor(window.length / 2);
    const seam = inspectLoop(main, window.loopIn, window.loopOut, asset.rate, window.crossfade);
    const invalid = !window.sustain && (event.sampleLoopIn != null || event.sampleLoopOut != null);
    get('sample-loop-report').value = invalid ? '반복 지점이 WAV 범위를 벗어났습니다.' : seam
      ? `${window.loopOut - window.loopIn - window.crossfade} 샘플 · 경계 차이 ${(100 * seam.jump).toFixed(1)}% · 에너지 차이 ${seam.energyDeltaDb.toFixed(1)} dB · 위상 ${seam.correlation.toFixed(2)}${seam.clickRisk ? ' · 클릭 발생 가능' : ''}` : '';
  }
  const stats = waveformStats(main, Math.min(main.length, Math.floor(start * asset.rate / 1000)),
    Math.min(main.length, Math.ceil(end * asset.rate / 1000)));
  const level = stats.rms > 0 ? (20 * Math.log10(stats.rms)).toFixed(1) : '−∞';
  get('sample-diagnostics').value = `RMS ${level} dBFS · Peak ${(stats.peak * 100).toFixed(1)}% · DC ${(stats.dc * 100).toFixed(2)}% · Clip ${stats.clipped}`;
  const canvas = get('sample-waveform');
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const x = (time) => time * width / Math.max(1, length);
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#244039';
  context.fillRect(x(start), 0, x(end - start), height);
  const fade = window.crossfade * 1000 / asset.rate;
  const loopEnd = window.loopOut * 1000 / asset.rate;
  const loopStart = window.loopIn * 1000 / asset.rate;
  if (window.sustain) {
    context.fillStyle = '#325955';
    context.fillRect(x(loopStart), 0, x(loopEnd - loopStart), height);
  }
  context.fillStyle = '#4c416b';
  context.fillRect(x(loopEnd - fade), 0, x(fade), height);
  context.strokeStyle = '#84ddba';
  context.beginPath();
  const channel = asset.left ?? asset.samples;
  if (!waveformPeaks.has(asset)) {
    const peaks = new Float32Array(width);
    for (let column = 0; column < width; column++) {
      const from = Math.floor(column * channel.length / width);
      const to = Math.ceil((column + 1) * channel.length / width);
      for (let index = from; index < to; index++) peaks[column] = Math.max(peaks[column], Math.abs(channel[index]), Math.abs(asset.right?.[index] ?? 0));
    }
    waveformPeaks.set(asset, peaks);
  }
  const peaks = waveformPeaks.get(asset);
  for (let column = 0; column < width; column++) {
    const peak = peaks[column];
    context.moveTo(column + 0.5, height / 2 - peak * height / 2);
    context.lineTo(column + 0.5, height / 2 + peak * height / 2);
  }
  context.stroke();
  context.fillStyle = '#faf0ff';
  context.fillRect(Math.min(width - 1, x(position)), 0, 1, height);
}

function screenEffectStrength(control = 'screen-effect-level') {
  return reducedMotion.matches ? 0 : get(control).valueAsNumber / 100;
}

function previewCamera(plan, time = position, enabled = true, aspect) {
  const strength = enabled ? screenEffectStrength() : 0;
  let key;
  if (!transparent && strength) {
    const scene = characters?.scene();
    const track = cameraAt(plan, time * 1000, { aspect });
    if (!scene || scene.cameraMode === 'track') {
      key = track;
    } else {
      key = { x: 0, y: 0, scale: scene.scale, angle: 0, color: '#FFFFFF', opacity: 0 };
      if (scene.cameraMode === 'follow') {
        const actor = scene.cast.find(({ name }) => name === scene.cameraTarget);
        const joint = actor.socket && plan.joints?.get(actor.socket);
        const motion = joint && plan.motionByName.get(joint.motion);
        const route = plan.motionByName?.get('demo_route');
        const travel = route && motionPoseAt(route, time * 1000);
        const aim = actor.role === 'target' ? plan.flight?.landing ?? previewScene.impact : {
          x: previewScene.origin.x + (travel?.x ?? 0), y: previewScene.origin.y + (travel?.y ?? 0),
        };
        const point = motion ? motionPoint(motion, time * 1000, joint, previewScene.anchors) : aim;
        key.x = point.x + actor.x - plan.width / 2;
        key.y = point.y + actor.y - plan.height / 2;
      }
    }
  }
  return { strength, key, scale: key ? 1 + (key.scale / 100 - 1) * strength : 1 };
}

function drawPreview(canvas, plan, time = position, focus = 'all', profile = get('preview-profile').value,
  flash = Number(get('flash-effect-level').value) / 100, lensAspect = canvas.width / canvas.height, lockedCamera) {
  const screen = focus === 'all' || focus === 'camera';
  const camera = lockedCamera ?? previewCamera(plan, time, screen, lensAspect);
  const shake = screen ? screenEffectStrength('shake-effect-level') : 0;
  const outline = transparent && get('contrast-outline').checked;
  const target = camera.key || outline ? previewBuffer : canvas;
  if (target !== canvas) {
    if (target.width !== canvas.width) target.width = canvas.width;
    if (target.height !== canvas.height) target.height = canvas.height;
  }
  const view = camera.key ? { x: camera.key.x * camera.strength, y: camera.key.y * camera.strength,
    scale: camera.scale, angle: (camera.key.angle ?? 0) * camera.strength,
    lens: { ...camera.key, focusBlur: (camera.key.focusBlur ?? 0) * camera.strength } } : undefined;
  const onlyVisual = { camera: 'none', audio: 'none', afterimage: 'afterimage', flash: 'flash' }[focus];
  const projectView = Boolean(view && plan.worldField);
  let stats;
  if (projectView) drawPreviewBackground(target, time);
  else stats = drawPreviewScene(target, plan, shake, time, view, onlyVisual, profile, false, flash, canvas === terrain);
  if (outline) {
    const context = canvas.getContext('2d');
    const color = get('preview-background').value === 'light' ? '#142033' : '#BBF6F0';
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.filter = `drop-shadow(0px 0px 3px ${color}) drop-shadow(0px 0px 2px ${color})`;
    context.drawImage(target, 0, 0);
    context.restore();
  }
  if (camera.key) {
    const context = canvas.getContext('2d');
    const { width, height } = canvas;
    const { key, scale, strength } = camera;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    const clear = characters?.scene()?.background === 'none';
    if (clear) context.clearRect(0, 0, width, height);
    else {
      context.fillStyle = '#131427';
      context.fillRect(0, 0, width, height);
    }
    context.imageSmoothingEnabled = false;
    const x = width * ((1 - scale) / 2 - key.x / plan.width * scale * strength);
    const y = height * ((1 - scale) / 2 - key.y / plan.height * scale * strength);
    context.save();
    if (view.angle) {
      context.translate(width / 2, height / 2);
      context.rotate(view.angle * Math.PI / 180);
      context.translate(-width / 2, -height / 2);
    }
    context.drawImage(target, x, y, width * scale, height * scale);
    context.restore();
    if (projectView) stats = drawPreviewScene(canvas, plan, shake, time, view, onlyVisual, profile, projectView, flash, canvas === terrain);
    if (clear) context.globalCompositeOperation = 'source-atop';
    context.fillStyle = key.color;
    context.globalAlpha = key.opacity / 100 * strength;
    context.fillRect(0, 0, width, height);
    context.restore();
  }
  return stats;
}

const previewBackdrops = new WeakMap();
function drawPreviewBackground(canvas, time) {
  if (!localBackground || get('preview-background').value !== 'local') {
    const still = previewScene.waterLighting || ['camera-stage', 'depth-stage', 'range-top', 'bridge', 'mine', 'puzzle',
      'terrain', 'targets', 'crowd'].includes(previewScene.scene);
    if (!still) { drawSampleScene(canvas, previewScene, origin, time); return; }
    let cached = previewBackdrops.get(previewScene);
    if (cached?.width !== canvas.width || cached?.height !== canvas.height) {
      cached = document.createElement('canvas');
      cached.width = canvas.width;
      cached.height = canvas.height;
      drawSampleScene(cached, previewScene, origin, time);
      previewBackdrops.set(previewScene, cached);
    }
    const context = canvas.getContext('2d');
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(cached, 0, 0);
    context.restore();
    return;
  }
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  const scale = Math.max(width / localBackground.width, height / localBackground.height);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = '#161822';
  context.fillRect(0, 0, width, height);
  context.drawImage(localBackground, (width - localBackground.width * scale) / 2, (height - localBackground.height * scale) / 2,
    localBackground.width * scale, localBackground.height * scale);
  context.restore();
}

function drawPreviewScene(canvas, plan, screenStrength, time, view, onlyVisual, profile, projectView, flash, inspectCast) {
  const scene = characters?.scene();
  const clear = transparent || scene?.background === 'none';
  if (!clear && !projectView) drawPreviewBackground(canvas, time);
  function paintActors(context, transformed = false) {
    const milliseconds = time * 1000;
    const localFloor = get('local-background-floor').valueAsNumber;
    const floor = get('preview-background').value === 'local' && Number.isFinite(localFloor) ? Math.min(plan.height, localFloor) : undefined;
    const positions = demoCastPositions(plan, previewScene, milliseconds, floor);
    const { caster, target, impact, casterPhase } = positions;
    context.save();
    if (!transformed) {
      context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
      if (projectView) projectWorldView(context, plan, view);
    }
    if (floor !== undefined && get('show-origin').checked) {
      context.save();
      context.setLineDash([4, 3]);
      context.strokeStyle = '#89f3d6';
      context.beginPath();
      context.moveTo(0, floor);
      context.lineTo(plan.width, floor);
      context.stroke();
      context.restore();
    }
    if (scene) {
      let inspection;
      if (inspectCast) {
        inspection = context.getTransform();
        if (view && !projectView) {
          inspection.translateSelf(plan.width / 2, plan.height / 2).rotateSelf(view.angle)
            .scaleSelf(view.scale, view.scale).translateSelf(-plan.width / 2 - view.x, -plan.height / 2 - view.y);
        }
      }
      characters.paintCast(context, positions, inspection);
    } else {
      characters.paint(context, 'target', target.x, target.y, milliseconds, demoPhase(milliseconds, impact));
      if (effect.name === 'prism_repeater' && characters.usingDefault('caster')) {
        caster.x -= 15;
        if (floor === undefined) caster.y = Math.min(plan.height - 5, positions.anchors.caster.y + 28);
      }
      characters.paint(context, 'caster', caster.x, caster.y, milliseconds, casterPhase);
    }
    context.restore();
  }
  const stats = drawCueEffects(canvas, plan, time * 1000, { transparent: clear, sprites: spriteAssets,
    shake: screenStrength, flashStrength: flash, showZones: get('show-zones').checked,
    showAreas: get('show-areas').checked, view, onlyVisual, projectView, profile,
    drawCast: !transparent && scene ? (context) => paintActors(context, true) : undefined,
    ...(previewScene.scene === 'camera-stage' && !transparent && { drawHUD(context) {
      context.fillStyle = '#172038';
      context.fillRect(16, 15, 98, 8);
      context.fillStyle = '#A9E7AD';
      context.fillRect(17, 16, 80, 6);
      context.fillStyle = '#E9F9E3';
      context.fillRect(17, 16, 80, 1);
    } }) });
  if (!transparent && characters && !scene) paintActors(canvas.getContext('2d'));
  if (plan.attack && get('attack-phases').elements.positions.checked) {
    const context = canvas.getContext('2d');
    context.save();
    context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
    if (projectView) projectWorldView(context, plan, view);
    context.lineWidth = 1;
    context.setLineDash([3, 3]);
    for (const { before, current, target } of attackTargetPositions(plan.attack, time * 1000)) {
      context.strokeStyle = '#F9CA84';
      context.beginPath();
      context.moveTo(before.x, before.y);
      context.lineTo(current.x, current.y);
      context.stroke();
      context.strokeRect(before.x - 3, before.y - 3, 6, 6);
      context.fillStyle = '#9AF2D9';
      context.fillRect(current.x - 2, current.y - 2, 4, 4);
      context.fillText(target, current.x + 6, current.y - 3);
    }
    context.restore();
  }
  if (get('show-origin').checked) {
    const context = canvas.getContext('2d');
    const sprite = plan.events.find((event) => event.id.startsWith(`${selectedCue}:`) && event.visual === 'sprite'
      && event.time <= time * 1000 && event.time + (event.visualDuration ?? event.activeFor) > time * 1000);
    context.save();
    context.setTransform(canvas.width / plan.width, 0, 0, canvas.height / plan.height, 0, 0);
    if (projectView) projectWorldView(context, plan, view);
    const path = plan.flight && plan.motionByName.get(effect.flight.motion)?.poses;
    if (path?.length) {
      context.beginPath();
      context.moveTo(path[0].x, path[0].y);
      for (const { x, y } of path.slice(1)) context.lineTo(x, y);
      context.strokeStyle = '#a3e9ffb0';
      context.lineWidth = 0.65;
      context.setLineDash([2, 3]);
      context.stroke();
      context.setLineDash([]);
    }
    for (const [label, point, color] of [['원점', previewScene.origin, '#ffffff'], ['발생 위치', previewScene.impact, '#ffe09f'],
      ...(plan.flight ? [['실제 착탄', plan.flight.landing, '#a3e9ff']] : []),
      ...(sprite ? [['스프라이트 피벗', sprite, '#b9f2ce']] : [])]) {
      const { x, y } = point;
      context.lineWidth = 2;
      context.strokeStyle = color;
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(x - 6, y);
      context.lineTo(x + 6, y);
      context.moveTo(x, y - 6);
      context.lineTo(x, y + 6);
      context.stroke();
      context.font = '9px system-ui';
      context.fillText(label, x + 7, y - 4);
    }
    context.restore();
  }
  return stats;
}

function updatePeak() {
  const index = Math.round(position * sampleRate);
  let peak = 0;
  if (!muted && audition?.left) {
    for (let i = Math.max(0, index - 441); i < Math.min(audition.left.length, index + 441); i++) {
      peak = Math.max(peak, Math.abs(audition.left[i]), Math.abs(audition.right?.[i] ?? 0));
    }
    peak *= previewVolume;
  }
  get('peak-meter').value = peak;
  get('peak-value').textContent = peak ? `${(20 * Math.log10(peak)).toFixed(1)} dBFS` : '−∞ dBFS';
}

get('low-band-check').addEventListener('click', () => {
  if (!timeline || preparingAudio) return;
  const output = get('low-band-results');
  const rate = 11025;
  const mixer = mixTimelineChannels(timeline, rate, audioAssets, { includeGroupStems: true });
  const overlaps = lowBandOverlap(mixer.groupStems ?? new Map(), rate);
  output.value = overlaps.length ? overlaps.slice(0, 5).map(({ startMs, endMs, stems }) =>
    `${Math.round(startMs)}–${Math.round(endMs)}ms · ${stems.map(({ name }) => name).join(', ')}`).join(' | ')
    : '160Hz 아래 대역에서 큰 신호가 겹치는 버스 구간이 없습니다.';
});

get('sound-palette-review').addEventListener('click', () => {
  if (!timeline || preparingAudio) return;
  const result = get('sound-palette-report');
  result.replaceChildren();
  const rate = 11025;
  const events = timeline.events.filter(({ audio, mute }) => audio !== 'none' && !mute);
  const measurements = new Map();
  const inspect = (event) => {
    if (measurements.has(event)) return measurements.get(event);
    const wave = voicePreviewSamples(event, rate, audioAssets);
    const compact = speakerBand(wave, rate);
    const { peak, highShare } = auditSound(wave, rate);
    const onset = audioOnsets(wave, null, rate, { threshold: Math.max(.007, peak * .18) })[0];
    const metrics = { peak, highShare, onset, small: auditSound(compact, rate).rms, fingerprint: soundFingerprint(wave, rate) };
    measurements.set(event, metrics);
    return metrics;
  };
  const add = (summary) => {
    const item = document.createElement('li');
    item.textContent = summary;
    result.append(item);
  };
  const groups = new Map([['fx', '스킬'], ['ambience', '환경'], ['ui', 'UI'], ['voice', '음성'], ['music', '음악']]);
  for (const [group, name] of groups) {
    const samples = [...new Map(events.filter(({ audioGroup }) => audioGroup === group).map((event) => [event.name ?? event.audio, event])).values()].slice(0, 10);
    for (const event of samples) {
      const { peak, onset, highShare, small } = inspect(event);
      add(`${name} · ${event.name ?? event.audio} · 어택 ${onset === undefined ? '—' : Math.round(onset) + 'ms'} · 피크 ${Math.round(peak * 100)}% · 고역 ${Math.round(highShare * 100)}% · 소형 스피커 RMS ${Math.round(small * 100)}%`);
    }
  }
  const cues = new Map();
  for (const event of events) {
    const key = event.name ?? event.id.split(':')[0];
    if (!cues.has(key)) cues.set(key, []);
    cues.get(key).push(event);
  }
  const repeated = [...cues.values()].sort((a, b) => b.length - a.length)[0]?.slice(0, 48) ?? [];
  if (repeated.length > 1) {
    let previous;
    const close = [];
    for (const event of repeated) {
      const { fingerprint } = inspect(event);
      if (previous && compareTimbre(previous, fingerprint) < .12) close.push(Math.round(event.time + (event.delay ?? 0)));
      previous = fingerprint;
    }
    add(`${repeated[0].name ?? repeated[0].audio} · ${repeated.length}회 검사 · 음색이 가까운 연속 재생 ${close.length}회${close.length ? ' · ' + close.slice(0, 12).join(', ') + 'ms' : ''}`);
  }
  if (!result.children.length) add('측정할 소리가 없습니다.');
});

get('sound-meter-review').addEventListener('click', () => {
  if (!timeline || preparingAudio) return;
  const mix = mixTimelineChannels(timeline, sampleRate, audioAssets, { includeGroupStems: true });
  const readings = [['전체', mix], ...mix.groupStems ?? []];
  if (selectedCue !== undefined) readings.unshift(['선택 레이어', mixTimelineChannels(timeline, sampleRate, audioAssets, { solo: selectedCue })]);
  const db = (value) => value > 0 ? (20 * Math.log10(value)).toFixed(1) : '−∞';
  get('sound-meter-report').replaceChildren(...readings.map(([name, track]) => {
    const point = soundMeter(track, sampleRate);
    const row = document.createElement('li');
    row.textContent = `${name} · RMS ${db(point.audibleRms)} dBFS · 피크 ${db(point.peak)} dBFS · 4배 트루피크 ${db(point.truePeak)} dBTP`;
    return row;
  }));
});

get('sound-contact-check').addEventListener('click', () => {
  const output = get('sound-contact-result');
  const layer = timeline?.events.find(({ audio, id }) => audio !== 'none' && id.split(':')[0] === String(selectedCue));
  if (preparingAudio || !layer) { output.value = '오디오 레이어를 선택하세요.'; return; }
  const named = get('sample-contact-marker').value;
  const marker = layer.sampleContact != null && timeline.markers?.find(({ name }) => name === named);
  const frames = checkAudioContact(timeline, layer, marker ? marker.timeMs : layer.time, effect.timeline.fps ?? 60, audioAssets);
  output.value = `영상 ${frames.frame}프레임 · ${frames.visualMs.toFixed(2)}ms` + (frames.audioMs === undefined ? ' · 인접 어택 없음'
    : ` · 오디오 ${frames.audioMs.toFixed(2)}ms · 오차 ${frames.errorMs.toFixed(2)}ms`);
});

function render() {
  paintEditingLayer();
  let phase = '지형 미리보기';
  const metrics = get('effect-metrics');
  const scene = characters?.scene();
  const customBackdrop = !timeline && !transparent && scene?.background !== 'none' && localBackground && get('preview-background').value === 'local';
  const legacyCanvas = customBackdrop ? previewBuffer : terrain;
  if (customBackdrop) {
    if (legacyCanvas.width !== terrain.width) legacyCanvas.width = terrain.width;
    if (legacyCanvas.height !== terrain.height) legacyCanvas.height = terrain.height;
    drawPreviewBackground(terrain, position);
  }
  const legacyTransparent = Boolean(transparent || customBackdrop || scene?.background === 'none');
  const showActor = !characters?.overrides('caster');
  get('audio-diagnostics').hidden = !timeline;
  const depthPanel = get('depth-inspector');
  depthPanel.hidden = !timeline?.spatial;
  if (!depthPanel.hidden && depthPanel.open) readDepthCoordinates();
  const clockReview = get('camera-clock-review');
  clockReview.hidden = !timeline?.cameraTrack;
  if (!clockReview.hidden) {
    const { visual, motion, wall } = presentationClocks(timeline, position * 1000);
    clockReview.value = '조작 ' + Math.round(wall) + 'ms · 시각 ' + Math.round(visual) + 'ms · 모션 ' + Math.round(motion) + 'ms';
  }
  if (timeline) {
    const weatherComparison = Boolean(comparingWeather && timeline.weatherScene && comparisonTimeline);
    const focus = comparisonTimeline && !weatherComparison ? comparisonFocus : 'all';
    const { active, total, particles, omittedParticles, culled, precipitation } =
      drawPreview(terrain, timeline, position, focus, weatherComparison ? 'authored' : undefined);
    const locked = comparisonTimeline && get('compare-camera-lock').checked ? previewCamera(timeline, position, true) : undefined;
    const companion = comparisonTimeline && drawPreview(get('comparison-canvas'), comparisonTimeline,
      Math.max(0, Math.min(comparisonTimeline.duration / 1000, comparisonTime(position))), focus, weatherComparison ? 'economy' : undefined,
      undefined, undefined, locked);
    flightDetails.paint(position * 1000, spriteAssets);
    scoreDetails.paint(position * 1000);
    actorDetails.paint(position * 1000);
    const particleMetric = particles == null ? '' : ` · 파편 ${particles}/${particles + omittedParticles}`;
    const rms = audition.rms ? `${(20 * Math.log10(audition.rms)).toFixed(1)} dBFS` : '−∞ dBFS';
    const weatherCount = precipitation === undefined ? '' : ' · 날씨 입자 ' + precipitation + (weatherComparison ? ' / ' + companion.precipitation : '');
    const stats = `시각 ${active}/${total}${particleMetric}${weatherCount}${culled ? ` · 화면 밖 ${culled}` : ''} · 최대 동시 발음 ${audition.voices}/${timeline.voiceLimit} · 생략 ${audition.dropped} · 합친 반복음 ${audition.merged ?? 0} · 보정 전 피크 ${Math.round(audition.peak * 100)}% · RMS ${rms} · 초과 샘플 ${audition.clipped ?? 0}`;
    if (metrics.value !== stats) metrics.value = stats;
    phase = timeline.loop ? '반복 타임라인' : '이펙트 타임라인';
  } else if (storm) {
    drawStorm(legacyCanvas, effect, storm, position, { transparent: legacyTransparent, screenStrength: screenEffectStrength(),
      demo: scene ? undefined : characters, showActor: !scene });
    if (position < storm.first) phase = '전하 축적';
    else if (position < storm.last + 0.16) phase = '광역 낙뢰';
    else phase = position < storm.lastArrival + effect.pulse.duration / 1000 ? '지면 전류' : '잔광';
  } else if (effect?.cinematic) {
    drawCinematic(legacyCanvas, effect, position, origin, { transparent: legacyTransparent, screenStrength: screenEffectStrength(), showActor });
    const { windup, hitstop } = effect.cinematic;
    const elapsed = position * 1000 - windup;
    const travel = pulseDuration(effect.pulse, origin) * 1000 - effect.pulse.duration;
    phase = elapsed < 0 ? '충전' : elapsed <= hitstop ? '타격' : elapsed < hitstop + travel ? '지형 전파' : '잔향';
  } else {
    drawTerrain(legacyCanvas, effect?.pulse, position, origin, { transparent: legacyTransparent, showActor });
  }
  if (customBackdrop) {
    const context = terrain.getContext('2d');
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(previewBuffer, 0, 0);
    context.restore();
  }
  if (!timeline && (!storm || customBackdrop || scene) && !transparent && effect && characters) {
    const context = terrain.getContext('2d');
    const target = Math.max(0, Math.min(ground.length - 1, origin + (origin + 4 < ground.length ? 4 : -4)));
    const milliseconds = position * 1000;
    const action = effect.cinematic?.windup ?? 160;
    const pose = demoPhase(milliseconds, action);
    context.save();
    context.setTransform(terrain.width / 360, 0, 0, terrain.height / 200, 0, 0);
    const targetPoint = { x: target * tile + 6, y: ground[target] };
    const caster = { x: origin * tile + 6, y: ground[origin] };
    if (scene) {
      characters.paintCast(context, { caster, target: targetPoint, anchors: { caster, target: targetPoint },
        time: milliseconds, action, impact: action + 110, casterPhase: pose }, context.getTransform());
    } else {
      characters.paint(context, 'target', targetPoint.x, targetPoint.y, milliseconds, demoPhase(milliseconds, action + 110));
      characters.paint(context, 'caster', caster.x, caster.y, milliseconds, pose);
    }
    context.restore();
  }
  const badge = get('stage-phase');
  if (badge.textContent !== phase) badge.textContent = phase;
  scrub.value = String(position);
  const captions = activeCaptions(timeline, position * 1000);
  const caption = get('scene-caption');
  const text = captions.map(({ speaker, text }) => speaker ? speaker + ' · ' + text : text).join('  ');
  if (caption.value !== text) caption.value = text;
  caption.hidden = !text;
  if (captions.length) caption.dataset.position = captions[0].position;
  get('time').value = `${position.toFixed(2)} / ${duration.toFixed(2)}초`;
  if (document.activeElement !== get('timeline-position')) get('timeline-position').value = Math.round(position * 1000);
  get('tracks').style.setProperty('--progress', duration ? `${100 * position / duration}%` : '0%');
  updatePeak();
  if (get('audio-buses').open) groupMeters.update(auditionPosition());
  reference.sync(position, playing && !reverse);
}

function readDepthCoordinates() {
  if (!timeline?.spatial) return;
  const { projection, tracks } = timeline.spatial;
  const age = position * 1000;
  const active = timeline.events.find((event) => event.spaceTrack && age >= event.time && age < event.time + event.activeFor);
  const frame = active && spatialPlacement(timeline, active, age - active.time, age);
  const mode = projection.mode === 'perspective' ? '원근 투영' : '평행 투영';
  const rows = [mode, '트랙 단위 ' + (projection.heightUnit ?? 'px'), '앵커 ' + (Object.keys(tracks).join(', ') || '—')];
  if (frame) {
    const units = projection.pixelsPerUnit ?? 100;
    const output = engineStageCoordinates('unity', frame.source, units);
    rows.push('미리보기 ' + frame.x.toFixed(1) + ', ' + frame.y.toFixed(1) + ' px',
      'Unity XY ' + output.x.toFixed(2) + ', ' + output.y.toFixed(2) + ' · 깊이 ' + output.depth.toFixed(2) + ' · 높이 ' + output.height.toFixed(2));
  }
  get('depth-coordinates').value = rows.join(' · ');
}

get('depth-inspector').addEventListener('toggle', ({ currentTarget }) => { if (currentTarget.open) readDepthCoordinates(); });

async function measurePreview() {
  if (!valid || !timeline) return;
  stopPlayback();
  const plan = timeline;
  const end = duration;
  const button = get('measure-preview');
  const output = get('performance-results');
  button.disabled = true;
  output.value = '미리보기 프레임 측정 중';
  const measures = [];
  const canvas = document.createElement('canvas');
  canvas.width = terrain.width;
  canvas.height = terrain.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const sampleCount = 36;
  const minimumSamples = 6;
  const targetMilliseconds = 1500;
  try {
    for (const [profile, name] of [['authored', '원본'], ['balanced', '균형'], ['economy', '경량']]) {
      const samples = [];
      let peak = 0;
      let culled = 0;
      drawPreview(canvas, plan, position, 'all', profile);
      const deadline = performance.now() + targetMilliseconds;
      for (let index = 0; index < sampleCount; index++) {
        if (index % 6 === 0) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (!valid || timeline !== plan) {
            output.value = '이펙트가 변경되어 측정을 종료했습니다.';
            return;
          }
        }
        const from = performance.now();
        const time = (index * 13 % sampleCount) * end / sampleCount;
        const { active, culled: excluded = 0 } = drawPreview(canvas, plan, time, 'all', profile);
        context.getImageData(0, 0, 1, 1);
        samples.push(performance.now() - from);
        peak = Math.max(peak, active);
        culled += excluded;
        if (samples.length >= minimumSamples && performance.now() >= deadline) break;
      }
      samples.sort((a, b) => a - b);
      const p95 = samples[Math.ceil(samples.length * 0.95) - 1];
      measures.push(`${name} p95 ${p95.toFixed(2)}ms · ${samples.length}프레임 · 레이어 최대 ${peak} · 화면 밖 평균 ${(culled / samples.length).toFixed(1)}`);
    }
    let bytes = 0;
    for (const { images } of spriteAssets.values()) for (const image of images) bytes += image.width * image.height * 4;
    for (const asset of audioAssets.values()) for (const key of ['bytes', 'samples', 'left', 'right']) bytes += asset[key]?.byteLength ?? 0;
    output.value = measures.concat(`현재 에셋 메모리 추정 ${(bytes / 1048576).toFixed(1)} MiB`).join('\n');
  } catch (error) {
    output.value = error.message;
  } finally {
    button.disabled = false;
  }
}

let particleReviewPlan;
const particleTraceForm = get('particle-review-trace');

function selectedParticleEvent() {
  const id = get('particle-review-event').value;
  return timeline?.events.find((event) => event.id === id && event.visual === 'particles');
}

function refreshParticleTrace() {
  const event = selectedParticleEvent();
  particleTraceForm.elements.gravity.value = event?.gravity ?? 0;
  particleTraceForm.elements.apply.disabled = !event || !effect?.cues.some(({ name, component }) => name === event.name && !component);
  get('particle-review-steps').replaceChildren();
}

function refreshParticleReview() {
  if (particleReviewPlan === timeline) return;
  particleReviewPlan = timeline;
  const events = timeline?.events.filter(({ visual }) => visual === 'particles') ?? [];
  const review = get('particle-review');
  review.hidden = events.length === 0;
  const select = get('particle-review-event');
  const previous = select.value;
  const limit = events.slice(0, 160);
  select.replaceChildren(...limit.map((event) => new Option((event.name ?? '파티클') + ' · ' + Math.round(event.time) + 'ms', event.id)));
  if (limit.some(({ id }) => id === previous)) select.value = previous;
  get('particle-review-counts').value = events.length > limit.length ? '처음 160개 발생 표시' : '';
  get('particle-review-contacts').replaceChildren();
  refreshParticleTrace();
}

get('particle-review-event').addEventListener('change', refreshParticleTrace);
particleTraceForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const selected = selectedParticleEvent();
  if (!selected) return;
  const trace = particleTrace({ ...selected, direction: (selected.direction ?? 0) + (selected.facingOffset ?? 0) },
    particleTraceForm.elements.index.valueAsNumber - 1);
  const kinds = { birth: '방출', force: '힘', collision: '충돌', expired: '종료' };
  const stride = Math.max(1, Math.ceil(trace.filter(({ kind }) => kind === 'force').length / 16));
  const display = trace.filter(({ kind }, index) => kind !== 'force' || index % stride === 0);
  get('particle-review-steps').replaceChildren(...display.map(({ kind, at, x, y, force, surface }) => {
    const row = document.createElement('li');
    const detail = kind === 'force' ? ' · ' + force.x.toFixed(1) + ', ' + force.y.toFixed(1) + ' px/s²'
      : surface ? ' · ' + surface : '';
    row.textContent = (selected.time + at).toFixed(1) + 'ms · ' + kinds[kind] + ' · (' + x.toFixed(1) + ', ' + y.toFixed(1) + ')' + detail;
    return row;
  }));
  particleTraceForm.elements.status.value = trace.length ? trace.length + '개 지점 추적' : '존재하는 입자 번호를 선택하세요.';
});
particleTraceForm.elements.apply.addEventListener('click', () => {
  const selected = selectedParticleEvent();
  const cue = effect?.cues.find(({ name, component }) => selected?.name === name && !component);
  const value = particleTraceForm.elements.gravity;
  if (!cue || !Number.isFinite(value.valueAsNumber) || !value.reportValidity()) return;
  try {
    applyEffectEdit(writeStatementSetting(source.value, cue.line, 'gravity', value.value + 'px/s2'));
    particleTraceForm.elements.status.value = '레이어 중력 변경 적용됨';
  } catch (error) { particleTraceForm.elements.status.value = error.message; }
});

get('particle-review-run').addEventListener('click', () => {
  const event = selectedParticleEvent();
  if (!event) return;
  const wall = position * 1000;
  const impact = impactAt(timeline, wall);
  const matches = visibilityAt(timeline, impact.time, timeline.camera, wall, undefined,
    { countParticles: true, profile: get('preview-profile').value });
  const frame = matches.visible.find(({ event: item }) => item.id === event.id);
  const report = particleReport(event, frame?.age ?? impact.time - event.time);
  const drawn = frame ? frame.particlePoints?.length ?? frame.event.amount ?? 17 : 0;
  get('particle-review-counts').value = `방출 ${report.emitted}/${report.amount} · 활성 입자와 파편 ${report.live} · 렌더 ${drawn} · 접촉 ${report.contacts.length}`;
  get('particle-review-contacts').replaceChildren(...report.contacts.slice(0, 12).map(({ x, y, at, hit, particle, force }) => {
    const row = document.createElement('li');
    row.textContent = `${(event.time + at).toFixed(2)}ms · 입자 ${particle + 1} · 접촉 ${hit} · 발생점 기준 (${x.toFixed(1)}, ${y.toFixed(1)}) px · 충격 ${force.toFixed(1)}`;
    return row;
  }));
});

function updateTimeline() {
  refreshParticleReview();
  const cinematic = effect?.cinematic;
  const visualDuration = timeline ? timeline.duration / 1000 : storm?.duration ?? (cinematic ? cinematicDuration(effect, origin) : effect ? pulseDuration(effect.pulse, origin) : 0);
  duration = Math.max(visualDuration, (samples?.length ?? 0) / sampleRate);
  if (previewSpan?.hi > duration) {
    previewSpan = undefined;
    get('preview-range').querySelector('output').value = '';
  }
  position = Math.min(position, duration);
  scoreDetails.update(timeline?.music, position * 1000);
  actorDetails.update(timeline, spriteAssets, effect);
  scrub.max = String(duration);
  get('timeline-position').max = String(Math.round(duration * 1000));
  drawTimeRuler();
  const tracks = get('tracks');
  tracks.style.setProperty('--effect-duration', duration ? `${100 * visualDuration / duration}%` : '0%');
  tracks.toggleAttribute('data-cinematic', Boolean(cinematic));
  tracks.toggleAttribute('data-storm', Boolean(storm));
  get('stage-frame').toggleAttribute('data-storm', Boolean(storm));
  get('impact-marker').hidden = !cinematic;
  if (cinematic) {
    tracks.style.setProperty('--impact', `${100 * cinematic.windup / 1000 / duration}%`);
    tracks.style.setProperty('--charge', `${100 * cinematic.windup / 1000 / visualDuration}%`);
  }
  const marks = [...new Set(storm?.strikes.map(({ time }) => time) ?? [])].slice(0, 160).map((time) => {
    const marker = document.createElement('i');
    marker.style.left = `${100 * time / duration}%`;
    return marker;
  });
  get('cue-markers').replaceChildren(...marks);
  markerSnapTimes = drawLayerTracks({ tracks: get('layer-tracks'), markers: get('marker-track'), cues: effect ? variantCues(effect, activeVariant) : [],
    differences: timeline && comparisonTimeline && comparisonRows(timeline, comparisonTimeline),
    timeline, duration, selection: cueSelection, sprites: spriteClipMap(spriteAssets), audioAssets, onCue: selectCue, seek: seekTime,
    onDuel(index) {
      get('beam-duel-review').open = true;
      updateBeamDuelForm(index);
      get('beam-duel-editor').elements.sample.focus();
    },
    onCueEdit: activeVariant === 'base' ? dragCueTime : undefined,
    keyframes: effect?.clocks?.length ? undefined : effect?.keyframes,
    onKeyEdit: activeVariant === 'base' ? dragCueKey : undefined,
    folders: closedTrackFolders, onFolder(folder) {
      if (closedTrackFolders.has(folder)) closedTrackFolders.delete(folder);
      else closedTrackFolders.add(folder);
      updateTimeline();
      [...get('layer-tracks').querySelectorAll('.track-folder')].find((item) => item.dataset.folder === folder)?.focus();
    },
    onGroup(indexes) {
      selectCue(indexes[0], false, false, indexes);
    },
    onMarker(name, time) {
      get('motion-markers').open = true;
      get('motion-marker-name').value = name;
      showMarkerTime();
      seekTime(time, false);
    },
    onCamera(index, time) {
      selectedCameraIndex = index;
      get('camera-editor').open = true;
      get('camera-time-status').value = '';
      showCameraTime();
      seekTime(time, false);
    },
  });
  showCameraTime();
  showParameterTrace();
  if (get('authoring-review').open) updateAuthoring();
  drawWaveform();
  render();
  if (get('frame-review').open) updateFrameReview();
}

function updateAuthoring() {
  const { motion, track } = pathPanel.elements;
  const selected = motion.value;
  motion.replaceChildren(...(effect?.motions ?? []).map(({ name }) => new Option(name, name)));
  if ([...motion.options].some(({ value }) => value === selected)) motion.value = selected;
  for (const id of ['authoring-dependencies', 'authoring-resources']) get(id).replaceChildren();
  if (valid && effect) {
    const { spritePaths, castPaths, soundPaths } = mediaReferences(effect);
    const modules = new Set();
    function addModules(text) {
      for (const { path } of componentImports(text)) {
        if (modules.has(path)) continue;
        modules.add(path);
        if (componentSources.has(path)) addModules(componentSources.get(path));
      }
    }
    addModules(source.value);
    const resources = [
      ...[...modules].sort().map((path) => `구성요소 · ${path}`),
      ...[...spritePaths].sort().map((path) => `${castPaths.has(path) ? '시연 캐릭터' : '스프라이트'} · ${path}`),
      ...(effect.demoScenes ?? []).map(({ name, background }) => `장면 배경 · ${name} · ${background === 'none' ? '투명' : '내장 무대'}`),
      ...[...soundPaths].sort().map((path) => `오디오 · ${path}`),
    ];
    const list = (id, values) => get(id).replaceChildren(...values.map((value) => {
      const li = document.createElement('li');
      li.textContent = value;
      return li;
    }));
    list('authoring-dependencies', [...markerDependencies(effect)].map(([name, bindings]) => `${name} · ${bindings.join(', ')}`));
    list('authoring-resources', resources);
  }
  track.disabled = !motion.value;
  updatePathKeys();
}

function updatePathKeys() {
  const { motion, track, key, x, y } = pathPanel.elements;
  const selected = key.value;
  const rows = (effect?.[track.value] ?? []).filter((row) => row.motion === motion.value && !row.component && Number.isFinite(row.x) && Number.isFinite(row.y));
  key.replaceChildren(...rows.map((row) => new Option(row.sync ?? `${row.at}ms`, row.line)));
  if (rows.some(({ line }) => String(line) === selected)) key.value = selected;
  const row = rows.find(({ line }) => line === Number(key.value));
  x.value = row?.x ?? '';
  y.value = row?.y ?? '';
  for (const control of [key, x, y, pathPanel.querySelector('button')]) control.disabled = !row;
  pathView.update(rows);
}

function commitPathKey(row, point) {
  if (!valid || !row || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
  const length = (value) => `${Number(value.toFixed(3))}px`;
  const updated = writeStatementSetting(writeStatementSetting(source.value, row.line, 'x', length(point.x)), row.line, 'y', length(point.y));
  try {
    editorSpec(updated);
    source.value = updated;
    source.dispatchEvent(new Event('input'));
  } catch (error) {
    get('authoring-readout').value = error.message;
    updatePathKeys();
  }
}

function commitFlightSettings(line, fields) {
  if (!valid || !Number.isInteger(line)) throw new Error('편집할 flight 코드가 없습니다.');
  let updated = source.value;
  for (const [key, value] of Object.entries(fields)) updated = writeStatementSetting(updated, line, key, value);
  editorSpec(updated);
  source.value = updated;
  source.dispatchEvent(new Event('input'));
}

get('authoring-review').addEventListener('toggle', () => {
  if (get('authoring-review').open) updateAuthoring();
});
for (const name of ['motion', 'track', 'key']) pathPanel.elements[name].addEventListener('change', updatePathKeys);
pathPanel.addEventListener('submit', (event) => {
  event.preventDefault();
  const { key, x, y } = pathPanel.elements;
  commitPathKey({ line: Number(key.value) }, { x: x.valueAsNumber, y: y.valueAsNumber });
});
get('authoring-measure').addEventListener('click', () => {
  const x = get('authoring-pivot-x').valueAsNumber;
  const y = get('authoring-pivot-y').valueAsNumber;
  const result = timeline && Number.isFinite(x) && Number.isFinite(y) && motionReadout(timeline, pathPanel.elements.motion.value, position * 1000, { x, y });
  const point = (values) => `${values.x.toFixed(1)}, ${values.y.toFixed(1)}`;
  get('authoring-readout').value = result ? [`피벗 ${point(result)} · 차이 ${point(result.offset)} px`,
    `발 접점 ${point(result.foot)} · 루트 변위 ${point(result.root)} px`,
    ...result.trails.map(({ name, count, gap }) => `${name ?? '잔상'} ${count}개 · 평균 간격 ${gap.toFixed(1)} px`)].join(' | ') : '모션과 기준점을 선택하세요.';
});
get('authoring-reference').addEventListener('change', async (event) => {
  referencePixels = undefined;
  const file = event.target.files[0];
  get('authoring-diff-view').hidden = true;
  if (!file) return;
  const status = get('authoring-diff-status');
  try {
    if (file.size > 16_000_000) throw new RangeError('16 MB 이하의 PNG를 선택하세요.');
    const bitmap = await createImageBitmap(file);
    if (event.target.files[0] !== file) { bitmap.close(); return; }
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 200;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingEnabled = false;
    if (bitmap.width * 200 !== bitmap.height * 360) { bitmap.close(); throw new RangeError('9:5 비율의 전체 프레임 PNG를 선택하세요.'); }
    context.drawImage(bitmap, 0, 0, 360, 200);
    bitmap.close();
    referencePixels = context.getImageData(0, 0, 360, 200).data;
    status.value = file.name;
  } catch (error) {
    status.value = error.message;
  }
});
get('authoring-diff').addEventListener('click', () => {
  const status = get('authoring-diff-status');
  if (!referencePixels || !timeline) { status.value = '효과와 비교 PNG를 선택하세요.'; return; }
  const canvas = get('authoring-diff-view');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  drawCueEffects(canvas, timeline, position * 1000, { transparent: true, sprites: spriteAssets, shake: false });
  const current = context.getImageData(0, 0, canvas.width, canvas.height);
  const output = context.createImageData(canvas.width, canvas.height);
  const tolerance = get('authoring-tolerance').valueAsNumber || 0;
  const result = comparePixels(current.data, referencePixels, output.data, Math.min(255, Math.max(0, tolerance)));
  context.putImageData(output, 0, 0);
  canvas.hidden = false;
  status.value = `${result.changed.toLocaleString()} / ${result.count.toLocaleString()} px · 평균 차이 ${result.average.toFixed(2)}`;
});

function updateFrameReview() {
  const list = get('frame-review-list');
  const backgrounds = get('background-review-list');
  backgrounds.hidden = !valid || !timeline || !get('compare-backgrounds').checked;
  backgrounds.replaceChildren();
  if (!valid || !timeline) {
    list.replaceChildren();
    return;
  }
  if (!get('camera-aspect-list').hidden) updateCameraAspects();
  const frameStep = 1 / (effect?.timeline?.fps ?? 30);
  const [width, height] = get('frame-review-shape').value.split(':').map(Number);
  const flash = get('frame-review-low-flash').checked ? 0 : undefined;
  const times = [...new Set([-2, -1, 0, 1, 2].map((offset) => Math.max(0, Math.min(duration, position + offset * frameStep))))];
  list.replaceChildren(...times.map((time) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button subtle frame-review-card';
    button.setAttribute('aria-current', String(time === position));
    for (const plan of [timeline, ...(comparisonTimeline ? [comparisonTimeline] : [])]) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const at = plan === timeline ? time : comparisonTime(time);
      drawReviewAspect(canvas, plan, Math.min(plan.duration / 1000, Math.max(0, at)), comparisonTimeline ? comparisonFocus : 'all', flash);
      button.append(canvas);
    }
    const label = document.createElement('span');
    const clipped = clippedCameraFeatures(timeline, time * 1000, width / height);
    label.textContent = `${Math.round(time * 1000)}ms` + (clipped.length ? ' · 잘림 ' + clipped.join(', ') : '');
    button.append(label);
    button.addEventListener('click', () => {
      seekTime(time, false);
      for (const card of list.children) card.setAttribute('aria-current', String(card === button));
    });
    return button;
  }));
  if (!backgrounds.hidden) {
    for (const [label, fill, flashStrength] of [['밝은 배경', '#ECE9DF', 1], ['어두운 배경', '#161922', 1],
      ['패턴 배경', '#55596B', 1], ['저섬광', '#242A34', 0]]) {
      const figure = document.createElement('figure');
      figure.className = 'frame-review-card';
      const canvas = document.createElement('canvas');
      canvas.width = 144;
      canvas.height = 80;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (label === '패턴 배경') {
        const colors = ['#737C86', '#444C64', '#806A78', '#57706F'];
        for (let row = 0; row < 10; row++) for (let col = 0; col < 18; col++) {
          ctx.fillStyle = colors[(row * 5 + col * 3 + Math.floor(col * row / 7)) % colors.length];
          ctx.fillRect(col * 8, row * 8, 8, 8);
        }
      }
      const layer = document.createElement('canvas');
      layer.width = canvas.width;
      layer.height = canvas.height;
      drawCueEffects(layer, timeline, position * 1000, { transparent: true, sprites: spriteAssets, shake: 0, flashStrength });
      ctx.drawImage(layer, 0, 0);
      const caption = document.createElement('figcaption');
      caption.textContent = label;
      figure.append(canvas, caption);
      backgrounds.append(figure);
    }
  }
}

function clippedCameraFeatures(plan, time, aspect) {
  if (!plan.cameraTrack) return [];
  const impact = impactAt(plan, time);
  const features = visibilityAt(plan, impact.time, plan.camera, time).visible.map(({ event }) => event)
    .filter(({ priority, space }) => priority >= 70 && space !== 'screen');
  return [...new Set(cameraFraming(plan, time, aspect, features).filter(({ clipped }) => clipped).map(({ name }) => name))];
}

const cameraReviewBuffer = document.createElement('canvas');
function drawReviewAspect(canvas, plan, time = position, focus = 'all', flash) {
  if (!plan.cameraTrack) return drawPreview(canvas, plan, time, focus, undefined, flash);
  const aspect = canvas.width / canvas.height;
  const crop = cameraViewport(plan, aspect);
  cameraReviewBuffer.width = plan.width * 2;
  cameraReviewBuffer.height = plan.height * 2;
  drawPreview(cameraReviewBuffer, plan, time, focus, undefined, flash, aspect);
  const context = canvas.getContext('2d');
  context.drawImage(cameraReviewBuffer, crop.x * 2, crop.y * 2, crop.width * 2, crop.height * 2, 0, 0, canvas.width, canvas.height);
}

function updateCameraAspects() {
  const output = get('camera-aspect-list');
  if (!timeline) { output.replaceChildren(); return; }
  output.replaceChildren(...[['16:9', 160, 90], ['4:3', 128, 96], ['9:16', 90, 160]].map(([label, width, height]) => {
    const figure = document.createElement('figure');
    figure.className = 'frame-review-card';
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    drawReviewAspect(canvas, timeline);
    const aspect = width / height;
    const context = canvas.getContext('2d');
    context.save();
    context.strokeStyle = '#D9F2DC';
    context.setLineDash([3, 3]);
    context.strokeRect(5, 5, width - 10, height - 10);
    context.restore();
    const clipped = clippedCameraFeatures(timeline, position * 1000, aspect);
    const caption = document.createElement('figcaption');
    caption.textContent = label + (clipped.length ? ' · 잘림 ' + clipped.join(', ') : '');
    figure.append(canvas, caption);
    return figure;
  }));
}

get('compare-camera-aspects').addEventListener('click', () => {
  const output = get('camera-aspect-list');
  output.hidden = !output.hidden;
  if (!output.hidden) updateCameraAspects();
});

function spriteClipMap(assets) {
  return Object.fromEntries([...assets].map(([path, { clip }]) => [path, clip]));
}

function maskPaths(effect) {
  const cues = effect?.cues ?? [];
  const paths = new Set(cues.filter(({ target }) => target === 'mask').flatMap(({ sprite, maskWith }) => [sprite, maskWith].filter(Boolean)));
  for (const { areaStencil } of cues) if (areaStencil) paths.add(areaStencil);
  const named = new Map(cues.map((cue) => [cue.name, cue]));
  for (const { cue, overrides } of effect?.variants ?? []) {
    const original = named.get(cue);
    if (overrides.areaStencil) paths.add(overrides.areaStencil);
    if ((overrides.target ?? original?.target) === 'mask') {
      for (const path of [overrides.sprite ?? original?.sprite, overrides.maskWith ?? original?.maskWith]) if (path) paths.add(path);
    }
  }
  return paths;
}

function spriteMaskMap(effect, assets) {
  const masks = {};
  for (const path of maskPaths(effect)) {
    const asset = assets.get(path);
    if (!asset) continue;
    const { clip, images } = asset;
    if (!maskCache.has(clip)) {
      const frame = clip.frames[0];
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 48 / Math.max(frame.width, frame.height));
      canvas.width = Math.max(1, Math.round(frame.width * scale));
      canvas.height = Math.max(1, Math.round(frame.height * scale));
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (frame.flipX) context.setTransform(-1, 0, 0, 1, canvas.width, 0);
      context.drawImage(images[frame.page], frame.x, frame.y, frame.width, frame.height, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const channel = (index) => Array.from({ length: canvas.width * canvas.height }, (_, i) => data[i * 4 + index]);
      maskCache.set(clip, { width: canvas.width, height: canvas.height,
        alpha: channel(3), red: channel(0), green: channel(1), blue: channel(2),
        luma: Array.from({ length: canvas.width * canvas.height }, (_, i) =>
          Math.round(data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722)) });
    }
    masks[path] = maskCache.get(clip);
  }
  return masks;
}

function updateComparison() {
  const motionComparison = comparingMotion && timeline?.motions?.length;
  const weatherComparison = Boolean(comparingWeather && timeline?.weatherScene);
  const alternate = activeVariant === 'base' ? alternateVariant ?? effect.variants?.[0]?.name : 'base';
  const preset = motionComparison ? undefined : effect.presets?.find(({ name }) => name === comparisonPreset)
    ?? (alternate === undefined ? effect.presets?.[0] : undefined);
  const variant = motionComparison ? activeVariant : preset?.variant ?? alternate;
  const stationary = previewScene.rootMotion === 'inPlace';
  const alternateScene = motionComparison ? { ...previewScene, rootMotion: stationary ? 'authored' : 'inPlace' }
    : preset && effect.flight && !gameEvent?.flightContacts ? { ...previewScene, flightContacts: sampleScene(effect, origin, preset.inputs).flightContacts }
      : previewScene;
  comparisonTimeline = weatherComparison ? timeline : timeline && (motionComparison || comparing && variant != null)
    ? withVoiceCaptions(planTimeline(effect, alternateScene, preset ? preset.inputs : inputValues, {
      variant, spriteClips: spriteClipMap(spriteAssets), spriteMasks: spriteMaskMap(effect, spriteAssets),
    }), audioAssets) : undefined;
  get('flash-effect-field').hidden = ![timeline, comparisonTimeline].some((plan) => plan?.events.some(({ visual }) => ['flash', 'hitwash'].includes(visual)));
  get('comparison-stage').hidden = !comparisonTimeline;
  get('primary-variant-label').hidden = !comparisonTimeline;
  get('stage-frame').toggleAttribute('data-compare', Boolean(comparisonTimeline));
  get('compare-variant').setAttribute('aria-pressed', String(Boolean(comparing && comparisonTimeline)));
  get('compare-motion').setAttribute('aria-pressed', String(Boolean(motionComparison && comparisonTimeline)));
  get('compare-weather').setAttribute('aria-pressed', String(weatherComparison));
  get('primary-variant-label').textContent = weatherComparison ? '원본 밀도' : motionComparison ? (stationary ? '제자리' : '이동') : activeVariant === 'base' ? '기본' : activeVariant;
  get('comparison-label').textContent = weatherComparison ? '경량 밀도' : motionComparison ? (stationary ? '이동' : '제자리') : preset?.name ?? (variant === 'base' ? '기본' : variant ?? '');
  get('compare-preset-field').hidden = !comparing || !effect.presets?.length;
  const listener = get('compare-audio');
  listener.options[0].textContent = `왼쪽 · ${get('primary-variant-label').textContent}`;
  listener.options[1].textContent = `오른쪽 · ${get('comparison-label').textContent}`;
  updateComparisonFocus();
  updateComparisonAlignment();
  updatePreviewZoom();
}

function updateComparisonAlignment() {
  const field = get('compare-alignment');
  const selected = field.value;
  const offsets = new Map();
  if (comparisonTimeline) {
    const clips = spriteClipMap(spriteAssets);
    const firstByName = (plan) => {
      const first = new Map();
      for (const { name, cue, timeMs } of runtimeMarkers(plan, clips)) {
        const key = cue ? `${cue}.${name}` : `@${name}`;
        if (!first.has(key)) first.set(key, timeMs);
      }
      return first;
    };
    const base = firstByName(timeline);
    const compare = firstByName(comparisonTimeline);
    for (const [name, time] of base) if (compare.has(name)) offsets.set(name, (compare.get(name) - time) / 1000);
  }
  field.replaceChildren(new Option('같은 타임라인 시간', ''), new Option('같은 진행률', 'progress'),
    ...[...offsets].map(([name, offset]) => new Option(`${name} · ${Math.round(offset * 1000)}ms`, name)));
  if (selected === 'progress' || offsets.has(selected)) field.value = selected;
  comparisonOffset = offsets.get(field.value) ?? 0;
  get('compare-alignment-field').hidden = !comparisonTimeline;
  get('compare-camera-field').hidden = !comparisonTimeline;
}

function comparisonRate() {
  return comparisonTimeline && get('compare-alignment').value === 'progress' ? comparisonTimeline.duration / timeline.duration : 1;
}

function comparisonTime(time) {
  return time * comparisonRate() + comparisonOffset;
}

function updateComparisonFocus() {
  get('compare-focus-field').hidden = !comparisonTimeline;
  get('compare-audio-field').hidden = !comparisonTimeline || !['all', 'audio'].includes(comparisonFocus);
}

function auditionPlan() {
  if (!comparisonTimeline) return timeline;
  if (!['all', 'audio'].includes(comparisonFocus)) return undefined;
  return get('compare-audio').value === 'right' ? comparisonTimeline : timeline;
}

function auditionPosition() {
  return comparisonTimeline && auditionPlan() === comparisonTimeline ? comparisonTime(position) : position;
}

function updateAudition() {
  const plan = auditionPlan();
  const hasSolo = soloCue !== undefined || soloGroup !== undefined || auditionFolder;
  const fallback = !hasSolo && previewFallbackSound(plan);
  const fallbackControl = get('preview-fallback-audio');
  get('preview-fallback-field').hidden = !fallback;
  if (fallback && fallbackControl.checked) {
    audition = mixTimelineChannels(fallback, sampleRate, audioAssets);
    return;
  }
  const options = { solo: soloCue, group: soloGroup };
  const mix = (input) => {
    if (auditionFolder) {
      const cues = variantCues(effect, input === comparisonTimeline ? alternateVariant : activeVariant);
      const enabled = new Set(cues.flatMap(({ folder }, index) =>
        folder === auditionFolder || folder?.startsWith(auditionFolder + '/') ? [String(index)] : []));
      input = { ...input, events: input.events.filter(({ id }) => enabled.has(id.split(':')[0])) };
    }
    return mixTimelineChannels(input, sampleRate, audioAssets, options);
  };
  if (plan && comparisonTimeline && get('compare-level').checked) {
    const length = timeline.duration / 1000;
    const left = hasSolo ? mix(timeline) : mixStats;
    const right = alignComparisonAudio(mix(comparisonTimeline), comparisonOffset, length, sampleRate, comparisonRate());
    audition = plan === comparisonTimeline ? matchComparisonAudio(right, left, sampleRate) : matchComparisonAudio(left, right, sampleRate);
    return;
  }
  if (timeline && !plan) {
    audition = { left: new Float32Array(0), right: null, voices: 0, dropped: 0, peak: 0 };
  } else if (plan === comparisonTimeline && plan) {
    audition = alignComparisonAudio(mix(plan), comparisonOffset, timeline.duration / 1000, sampleRate, comparisonRate());
  } else {
    audition = timeline && hasSolo ? mix(timeline) : mixStats;
  }
}

get('preview-fallback-audio').addEventListener('change', () => {
  stopPlayback();
  updateAudition();
  drawWaveform();
  updateControls();
  render();
});

function showAuditionNotice() {
  const plan = auditionPlan();
  const notice = plan && plan === comparisonTimeline ? comparisonNotice : sampleNotice;
  audioStatus.textContent = notice;
  audioStatus.hidden = !notice;
}

function prepareScene(draft = effect, nextOrigin = origin, fetchSprites = true) {
  const nextStorm = draft.storm ? planStorm(draft, nextOrigin) : undefined;
  const cues = variantCues(draft, activeVariant);
  const folders = [...new Set((cues ?? []).flatMap(({ folder }) => folder
    ? folder.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/')) : []))];
  if (!folders.includes(auditionFolder)) auditionFolder = '';
  const auditionPicker = get('audition-folder');
  auditionPicker.replaceChildren(new Option('전체', ''), ...folders.map((name) => new Option(name)));
  auditionPicker.value = auditionFolder;
  auditionPicker.disabled = !folders.length;
  const triggers = [...new Set((cues ?? []).map(({ when }) => when).filter((name) => name !== 'any'))];
  if (!triggers.includes(previewEvent)) previewEvent = '';
  const triggerPicker = get('preview-event');
  triggerPicker.replaceChildren(new Option('전체', ''), ...triggers.map((name) => new Option(name)));
  triggerPicker.value = previewEvent;
  triggerPicker.disabled = !triggers.length;
  get('preview-material').disabled = !cues?.some(({ material }) => material !== 'any');
  get('preview-material').value = previewMaterial;
  const nextPreview = sceneFromGameEvent(gameEvent, { ...sampleScene(draft, nextOrigin, inputValues), event: previewEvent, material: previewMaterial });
  if (previewPlacement) nextPreview.impact = previewPlacement;
  const nextTimeline = draft.timeline ? withVoiceCaptions(planTimeline(draft, nextPreview, inputValues, {
    variant: activeVariant, spriteClips: spriteClipMap(spriteAssets), spriteMasks: spriteMaskMap(draft, spriteAssets),
  }), audioAssets) : undefined;
  const mix = nextTimeline ? mixTimelineChannels(nextTimeline, sampleRate, audioAssets) : {
    left: nextStorm ? synthesizeStorm(draft, nextStorm.strikes, sampleRate) : synthesizeEffect(draft, sampleRate),
  };
  effect = draft;
  origin = nextOrigin;
  storm = nextStorm;
  timeline = nextTimeline;
  previewScene = nextPreview;
  updateAttackForm();
  updateBeamDuelForm();
  ({ left: samples, right: rightSamples } = mix);
  mixStats = mix;
  const placement = timeline ? previewScene.impact : { x: origin * tile + 6, y: ground[origin] };
  get('position-x').value = placement.x;
  get('position-y').value = placement.y;
  const flightStats = get('flight-preview-stats');
  flightStats.hidden = !timeline?.flight;
  if (timeline?.flight) {
    const { launch, end, landing } = timeline.flight;
    flightStats.value = `비행 ${Math.round(end - launch)}ms · 착탄 (${landing.x.toFixed(1)}, ${landing.y.toFixed(1)}) px`;
  }
  flightDetails.update(timeline, draft.flight, previewScene);
  updateComparison();
  updateAudition();
  scheduleBusMeters();
  loadAudioAssets(++audioLoad);
  if (fetchSprites) loadSprites(++spriteLoad);
}

function refreshPreview(fetchSprites = true) {
  stopPlayback();
  prepareScene(effect, origin, fetchSprites);
  restoreDemoCharacters();
  updateTimeline();
  showMarkerTime();
  updateControls();
}

async function loadSprites(generation) {
  const eventPaths = (plan) => (plan?.events ?? []).flatMap(({ sprite, segments }) => [sprite, ...(segments ?? []).map((span) => span.sprite)]);
  const paths = [...new Set([...eventPaths(timeline), ...eventPaths(comparisonTimeline),
    ...(timeline?.motions ?? []).map(({ sprite }) => sprite), ...maskPaths(effect)].filter(Boolean))];
  const missing = paths.filter((path) => !spriteAssets.has(path));
  preparingSprites = Boolean(missing.length);
  get('sprite-errors').value = '';
  if (!preparingSprites) return;
  const results = await Promise.allSettled(missing.map(async (path) => {
    const { data } = await sprites.load(path, { refresh: batchMode });
    const loaded = await decodeSpritePages(data);
    if (generation === spriteLoad) spriteAssets.set(path, loaded);
    else for (const image of loaded.images) image.close();
  }));
  if (generation !== spriteLoad) return;
  preparingSprites = false;
  const unavailable = missing.filter((_, i) => results[i].status === 'rejected');
  if (unavailable.length) get('sprite-errors').value = `스프라이트를 열 수 없습니다 · ${unavailable.join(', ')}`;
  if (results.some(({ status }) => status === 'fulfilled')) prepareScene(effect, origin, false);
  updateTimeline();
  updateControls();
}

async function loadAudioAssets(generation) {
  const samplePaths = (plan) => new Set((plan?.events ?? []).filter(({ audio }) => audio !== 'none')
    .flatMap(({ audio, sample, sampleBlend, textureSample }) => [
      ...(audio === 'sample' ? [sample, sampleBlend?.near, sampleBlend?.far] : []), textureSample,
    ].filter(Boolean)));
  const primary = samplePaths(timeline);
  const secondary = samplePaths(comparisonTimeline);
  const paths = [...new Set([...primary, ...secondary])].filter((path) => !audioAssets.has(path));
  preparingAudio = paths.length > 0;
  sampleNotice = '';
  comparisonNotice = '';
  showAuditionNotice();
  if (!preparingAudio) return;
  const results = await Promise.allSettled(paths.map(async (path) => {
    const data = await loadPackAudio(path);
    if (generation === audioLoad) audioAssets.set(path, data);
  }));
  if (generation !== audioLoad) return;
  const missing = paths.filter((_, index) => results[index].status === 'rejected');
  const unavailable = (set) => missing.some((path) => set.has(path))
    ? `WAV 파일을 열 수 없습니다 · ${missing.filter((path) => set.has(path)).join(', ')}` : '';
  sampleNotice = unavailable(primary);
  comparisonNotice = unavailable(secondary);
  showAuditionNotice();
  preparingAudio = false;
  timeline = withVoiceCaptions(timeline, audioAssets);
  comparisonTimeline = withVoiceCaptions(comparisonTimeline, audioAssets);
  mixStats = mixTimelineChannels(timeline, sampleRate, audioAssets);
  ({ left: samples, right: rightSamples } = mixStats);
  updateAudition();
  scheduleBusMeters();
  updateTimeline();
  updateControls();
}

function showPreviewFrame() {
  const cinematic = effect?.cinematic;
  startAtBeginning = Boolean(cinematic || timeline);
  const poster = previewEvent ? undefined : examples[effect?.name]?.poster;
  position = timeline ? Math.min(timeline.duration - 1, poster ?? (timeline.events[0]?.time ?? 0) + 75) / 1000
    : storm?.poster ?? (cinematic ? (cinematic.windup + cinematic.hitstop) / 1000 + 0.115 : 0);
  updateTimeline();
  updateControls();
}

function updateControls() {
  get('audio-scrub-play').disabled = preparingAudio || !audition?.left?.length;
  const playable = valid || Boolean(effect && !document.body.hasAttribute('data-pack'));
  play.disabled = !playable || preparingAudio || preparingSprites;
  saveAudio.disabled = !valid || preparingAudio || !samples?.length;
  synthDetails.update(!valid || preparingAudio ? undefined : timeline?.events.find(({ id, audio }) => id.startsWith(selectedCue + ':') && audio !== 'none'),
    audioAssets, Boolean(effect?.cues?.[selectedCue] && !effect.cues[selectedCue].component));
  get('save-audio-recipe').disabled = saveAudio.disabled || !timeline;
  scrub.disabled = !playable;
  get('timeline-position').disabled = !playable;
  get('undo-source').disabled = !editHistory.canUndo();
  get('save-expanded-source').hidden = !valid || !hasComponents(source.value);
  get('redo-source').disabled = !editHistory.canRedo();
  get('save-timing').hidden = !timeline;
  get('save-timing').disabled = !valid || preparingAudio || preparingSprites;
  get('camera-editor').hidden = !valid || !effect?.cameraKeys?.[selectedCameraIndex];
  get('timeline-edit').hidden = !valid || !effect?.cues?.length || activeVariant !== 'base';
  get('edit-cue-values').hidden = cueSelection.size < 2;
  get('frame-review').hidden = !valid || !timeline;
  get('cue-count').value = `${cueSelection.size}개 선택`;
  get('loop-preview').disabled = !valid;
  get('loop-preview').setAttribute('aria-pressed', String(loopEnabled()));
  get('reverse-preview').disabled = !valid;
  get('reverse-preview').setAttribute('aria-pressed', String(reverse));
  get('position-x').disabled = !valid;
  get('position-y').disabled = !valid || !timeline;
  get('show-zones-field').hidden = !timeline?.zones?.length;
  get('show-areas-field').hidden = !timeline?.areaPhases?.some(({ damageArea, visualArea }) => damageArea || visualArea);
  get('compare-weather').hidden = !timeline?.weatherScene;
  get('compare-motion').hidden = !valid || !timeline?.motions?.length;
  get('contrast-outline').disabled = !transparent || !timeline;
  get('previous-frame').disabled = !valid;
  get('next-frame').disabled = !valid;
  get('effect-color').disabled = !valid || activeVariant !== 'base' || !explicitColor();
  const missingSprite = timeline?.events.some(({ visual, sprite, segments }) => visual === 'sprite' && !spriteAssets.has(sprite)
    || segments?.some(({ sprite: replacement }) => replacement && !spriteAssets.has(replacement)))
    || timeline?.motions?.some(({ sprite }) => sprite && !spriteAssets.has(sprite))
    || [...maskPaths(effect)].some((path) => path && !spriteAssets.has(path));
  get('export-assets').disabled = !valid || preparingAudio || preparingSprites || Boolean(missingSprite);
  get('template-bundle').disabled = !valid || !timeline;
  get('sprite-use').disabled = !valid || !timeline || !loadedSprite;
  play.classList.toggle('playing', playing);
  get('play-label').textContent = playing ? '일시정지' : startAtBeginning ? (reverse ? '끝에서 재생' : '처음부터 재생') : '재생';
  updateSampleTrim();
}

function explicitColor() {
  return /^[ \t]*[^/\n]*?\bcolor=(#[\da-f]{6})\b/im.exec(source.value)?.[1];
}

const basicFields = ['at', 'target', 'offsetX', 'offsetY', 'visual', 'audio', 'size', 'color', 'gain'];
const visualFields = ['visual', 'sprite', 'size', 'color', 'opacity', 'blend', 'count', 'lifetime'];
const audioFields = ['audio', 'sample', 'gain', 'pitch', 'pan', 'audioGroup', 'mute'];
const timingFields = ['at', 'lifetime', 'every', 'onState', 'onPhase', 'stopWithState', 'sync', 'delay', 'attack', 'release', 'cooldown'];

function showLayerList(cues) {
  const list = get('layer-list');
  const focused = list.contains(document.activeElement) && document.activeElement.dataset.cue;
  list.replaceChildren(...cues.map((cue, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button subtle compact';
    button.dataset.cue = index;
    const dot = document.createElement('span');
    const kind = cueKind(cue);
    dot.className = `layer-kind ${kind === 'audio' ? 'sound-dot' : kind === 'visual' ? 'effect-dot' : kind}`;
    dot.setAttribute('aria-hidden', 'true');
    button.append(dot, cueName(cue, index));
    button.addEventListener('click', (event) => selectCue(index, !event.shiftKey, event.shiftKey));
    item.append(button);
    return item;
  }));
  setCueSelection(list, cueSelection);
  if (focused !== false) list.querySelector(`[data-cue="${focused}"]`)?.focus({ preventScroll: true });
}

function showCueProperties() {
  const panel = get('layer-panel');
  const selector = get('cue-picker');
  const container = get('cue-properties');
  const advanced = get('cue-advanced');
  const cues = valid ? variantCues(effect, activeVariant) ?? [] : [];
  panel.hidden = !cues.length;
  get('layer-list-panel').hidden = !cues.length;
  if (!cues.length) {
    get('layer-list').replaceChildren();
    get('cue-segments').replaceChildren();
    return;
  }
  selectedCue = Math.min(selectedCue, cues.length - 1);
  for (const index of cueSelection) if (index >= cues.length) cueSelection.delete(index);
  if (!cueSelection.size) cueSelection.add(selectedCue);
  showLayerList(cues);
  selector.replaceChildren(...cues.map((cue, index) => new Option(cueName(cue, index), index)));
  selector.value = String(selectedCue);
  const cue = cues[selectedCue];
  get('apply-cue-selection-field').hidden = cueSelection.size < 2;
  showCueSegments(cue);
  const variants = [...new Set((effect.variants ?? []).map(({ name }) => name))];
  const picker = get('variant-picker');
  picker.replaceChildren(new Option('기본', 'base'), ...variants.map((name) => new Option(name)));
  picker.value = activeVariant;
  get('compare-variant').disabled = !variants.length && !effect.presets?.length;
  get('variant-create-panel').hidden = !cue.name || Boolean(cue.component);
  const solo = get('solo-layer');
  solo.disabled = cue.audio === 'none';
  solo.setAttribute('aria-pressed', String(soloCue === selectedCue));
  const muteLayer = get('mute-layer');
  muteLayer.disabled = cue.audio === 'none' || Boolean(cue.component) || (activeVariant !== 'base' && !cue.name);
  muteLayer.setAttribute('aria-pressed', String(Boolean(cue.mute)));
  const group = get('cue-group').value;
  const kind = cueKind(cue);
  const basic = basicFields.filter((key) => !(key === 'gain' && kind === 'visual')
    && !(['size', 'color'].includes(key) && kind === 'audio'));
  const visibleAudio = cue.audio === 'sample'
    ? [...audioFields, 'sampleChannels', 'sampleLoop', 'sampleCrossfade', 'sampleRepeat']
    : audioFields.filter((field) => field !== 'sample');
  if (['force', 'fire', 'frost', 'lightning'].includes(cue.audio)) visibleAudio.push('soundStage', 'drive');
  if (['step', 'breakage', 'mechanism'].includes(cue.audio)) visibleAudio.push('soundMaterial', 'surfaceState', 'takeCount', 'takeSpread');
  if (cue.audio === 'step') visibleAudio.push('footwear', 'stepPhase', 'stepSpeed', 'stepWeight');
  if (['breakage', 'mechanism'].includes(cue.audio)) visibleAudio.push('contactForce');
  if (cue.audio === 'mechanism') visibleAudio.push('propAction');
  if (cue.sampleLoop) visibleAudio.push('sampleLoopIn', 'sampleLoopOut', 'sampleLoopFade', 'sampleReleaseAt', 'sampleResume');
  if (cue.audioDistance || cue.audioSpace || cue.occlusion) visibleAudio.push('audioDistance', 'farGain', 'farCutoff', 'farWidth', 'spatialPan', 'audioSpace', 'reverbSend', 'occlusion');
  const visibleVisual = cue.visual === 'afterimage' ? [...visualFields, 'motion', 'echoMode', 'echoCount', 'echoGap', 'echoDistance', 'echoLife',
    'echoTint', 'echoEndTint', 'echoEndScale', 'echoFade']
    : cue.visual === 'flame' ? [...visualFields, 'flameLength', 'flameWidth', 'flameBend', 'breathCone', 'breathTipWidth', 'breathDensity']
      : cue.visual === 'weather' ? [...visualFields, 'weatherKind', 'weatherCount', 'weatherSpeed', 'weatherWind',
        'weatherGust', 'weatherGustPeriod', 'weatherEdgeFade', 'weatherDensity', 'weatherAccumulation']
        : cue.visual === 'smear' ? [...visualFields, 'motion', 'smearWindow', 'smearStretch'] : visualFields;
  const common = { visual: visibleVisual, audio: visibleAudio, timing: timingFields }[group] ?? basic;
  const focused = document.activeElement?.dataset.field;
  const scoped = cueFields(group).filter(({ key }) => (key !== 'onState' || effect.states?.length) && (key !== 'onPhase' || effect.phases?.length) &&
    (key !== 'stopWithState' || effect.states?.length || effect.phases?.length));
  const fields = new Map(scoped.map((field) => {
    const label = document.createElement('label');
    const control = document.createElement(field.choices ? 'select' : 'input');
    if (field.choices) {
      control.replaceChildren(...field.choices.map((choice) => new Option(choice, choice)));
    } else if (['color', 'echoTint', 'echoEndTint'].includes(field.key) && !String(cue[field.key]).startsWith('$')) {
      control.type = 'color';
    } else if (field.min !== undefined && !String(cue[field.key]).startsWith('$')) {
      control.type = 'number';
      control.min = field.min;
      control.max = field.max;
      control.step = field.integer ? '1' : 'any';
    }
    control.dataset.field = field.key;
    const value = cue[field.key];
    control.value = value == null ? '' : field.key === 'partials' && Array.isArray(value)
      ? value.map(([ratio, amount, decay]) => ratio + ':' + amount + '%:' + decay + 'ms').join('/') : formatInputValue(value);
    control.disabled = Boolean(cue.component) || activeVariant !== 'base' && !cue.name;
    label.append(`${field.key}${field.unit ? ` (${field.unit})` : ''}`, control);
    control.addEventListener('change', () => {
      if (!control.value || !control.reportValidity()) return;
      const suffix = control.type === 'number' ? field.unit ?? '' : '';
      if (cueSelection.size > 1 && get('apply-cue-selection').checked) {
        const rows = [...cueSelection].map((index) => cues[index]);
        if (rows.some((item) => item.component || activeVariant !== 'base' && !item.name)) {
          get('cue-values-status').value = '직접 작성한 레이어를 선택하세요.';
          return;
        }
        let updated = source.value;
        const value = control.value + suffix;
        const edits = rows.map((row) => ({ row, override: activeVariant === 'base' ? row
          : effect.variants.find(({ name, cue: target }) => name === activeVariant && row.name === target) }));
        edits.sort((a, b) => (b.override?.line ?? 0) - (a.override?.line ?? 0));
        for (const { row, override } of edits) {
          updated = override ? writeStatementSetting(updated, override.line, field.key, value)
            : insertStatement(updated, `variant name=${activeVariant} cue=${row.name} ${field.key}=${value}`);
        }
        try {
          editorSpec(updated);
          source.value = updated;
          source.dispatchEvent(new Event('input'));
        } catch (error) {
          status.value = error.message;
        }
      } else editVariantCue(cue, field.key, control.value + suffix);
    });
    return [field.key, label];
  }));
  container.replaceChildren(...common.map((key) => fields.get(key)).filter(Boolean));
  const more = [...fields].filter(([key]) => !common.includes(key));
  advanced.replaceChildren(...more.map(([, label]) => label));
  get('advanced-fields').hidden = !more.length;
  if (focused && fields.has(focused)) fields.get(focused).lastElementChild.focus({ preventScroll: true });
  showVariantDiff();
  showCueAuthoring(cue);
  showKeyframes(cue);
  updateSampleTrim();
}

function showCueSegments(cue) {
  const container = get('cue-segments');
  const segments = (effect.segments ?? []).filter((segment) => segment.cue === cue.name);
  container.replaceChildren(...segments.map((segment) => {
    const label = document.createElement('label');
    const enabled = document.createElement('input');
    enabled.type = 'checkbox';
    enabled.checked = segment.active;
    enabled.disabled = Boolean(segment.component);
    enabled.addEventListener('change', () => editCue(segment, 'active', String(enabled.checked)));
    label.append(`${segment.at}–${segment.at + segment.length}ms`, enabled);
    return label;
  }));
  get('split-layer').disabled = !cue.name || Boolean(cue.component) || cueSelection.size !== 1;
}

function showVariantDiff() {
  const variant = activeVariant === 'base' ? alternateVariant ?? effect.variants?.[0]?.name : activeVariant;
  const differences = get('variant-differences');
  differences.hidden = !variant || (activeVariant === 'base' && !comparing);
  const list = get('variant-diff');
  list.replaceChildren();
  if (differences.hidden) return;
  const base = effect.cues[selectedCue];
  const row = effect.variants.find(({ name, cue }) => name === variant && cue === base.name);
  for (const [key, value] of Object.entries(row?.overrides ?? {})) {
    if (value === base[key]) continue;
    const item = document.createElement('li');
    item.textContent = `${key} · ${base[key] ?? '—'} → ${value}`;
    list.append(item);
  }
  for (const clock of (effect.clocks ?? []).filter((clock) => clock.variant === variant)) {
    const item = document.createElement('li');
    item.textContent = `${clock.channel} · ${clock.at}–${clock.at + clock.length}ms · ${clock.rate}%`;
    list.append(item);
  }
  if (!list.childElementCount) {
    const empty = document.createElement('li');
    empty.textContent = '선택한 레이어에 변경 없음';
    list.append(empty);
  }
}

function editVariantCue(cue, key, value) {
  editVariantCueSettings(cue, { [key]: value });
}

function editVariantCueSettings(cue, fields) {
  const entries = Object.entries(fields);
  let updated = source.value;
  if (activeVariant === 'base') {
    if (cue.component) return;
    for (const [key, value] of entries) updated = writeStatementSetting(updated, cue.line, key, value);
  } else {
    if (cue.component || !cue.name) return;
    const row = effect.variants.find(({ name, cue: target }) => name === activeVariant && target === cue.name);
    if (row) {
      if (row.component) return;
      for (const [key, value] of entries) updated = writeStatementSetting(updated, row.line, key, value);
    } else {
      const assignment = entries.map(([key, value]) => `${key}=${value}`).join(' ');
      updated = insertStatement(updated, `variant name=${activeVariant} cue=${cue.name} ${assignment}`);
    }
  }
  if (source.value === updated) return;
  try { editorSpec(updated); } catch (error) {
    get('cue-authoring-status').value = status.value = error.message;
    return false;
  }
  source.value = updated;
  source.dispatchEvent(new Event('input'));
  return true;
}

function bindingLookup() {
  return resolveParameters(effect, inputValues, previewScene);
}

function showCueAuthoring(cue = variantCues(effect, activeVariant)[selectedCue]) {
  const editable = Boolean(cue && !cue.component && (activeVariant === 'base' || cue.name));
  const placement = get('edit-cue-placement').elements;
  const anchors = new Set([...Object.keys(previewScene?.anchors ?? {}), ...(effect?.joints ?? []).map(({ name }) => name)]);
  placement.anchor.replaceChildren(new Option('선택', ''), ...[...anchors].map((name) => new Option(name)));
  placement.anchor.value = anchors.has(cue?.anchor) ? cue.anchor : '';
  placement.attach.disabled = !editable || !anchors.size;
  placement.mode.disabled = !editable;
  if (!editable) placement.mode.value = 'scene';
  const { field, parameter, bind, defaults, freeze } = get('edit-cue-binding').elements;
  const previous = field.value;
  const fields = cueFields().filter(({ key, min, choices, defaultValue }) => key !== 'at' &&
    (min != null || choices || typeof defaultValue === 'boolean' || /^color$|Tint$|Color$/.test(key)));
  field.replaceChildren(...fields.map(({ key }) => new Option(key)));
  field.value = fields.some(({ key }) => key === previous) ? previous : 'size';
  const key = field.value;
  const names = editable ? [...Object.keys(effect.inputs ?? {}), ...(effect.derived ?? []).map(({ name }) => name)] : [];
  let lookup;
  try { lookup = editable && bindingLookup(); } catch { /* An invalid scene cannot supply parameter values. */ }
  const candidates = lookup ? names.flatMap((name) => {
    const edges = effect.inputs?.[name]?.type === 'vector' ? ['.x', '.y'] : [''];
    return edges.map((suffix) => '$' + name + suffix).filter((reference) => {
      try { resolveFields({ [key]: reference }, lookup); return true; } catch { return false; }
    });
  }) : [];
  const current = parameter.value;
  parameter.replaceChildren(...candidates.map((candidate) => new Option(candidate.slice(1), candidate)));
  if (candidates.includes(cue?.[key])) parameter.value = cue[key];
  else if (candidates.includes(current)) parameter.value = current;
  field.disabled = !editable;
  bind.disabled = parameter.disabled = !candidates.length;
  defaults.disabled = !editable || effectField(key).defaultValue == null;
  freeze.disabled = !lookup || typeof cue?.[key] !== 'string' || !parameterReference.test(cue[key]);
}

get('edit-cue-binding').elements.field.addEventListener('change', () => { if (valid) showCueAuthoring(); });
get('edit-cue-binding').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!valid) return;
  const cue = variantCues(effect, activeVariant)[selectedCue];
  const { field, parameter } = event.currentTarget.elements;
  const key = field.value;
  const action = event.submitter?.name;
  const message = get('cue-authoring-status');
  try {
    const row = effectField(key);
    const value = action === 'bind' ? parameter.value : action === 'freeze'
      ? resolveFields({ [key]: cue[key] }, bindingLookup())[key] : row.defaultValue;
    if (value == null || value === '') return;
    const encoded = typeof value === 'number' ? value + (row.unit ?? '') : String(value);
    if (editVariantCueSettings(cue, { [key]: encoded })) message.value = key + ' 적용됨';
  } catch (error) { message.value = error.message; }
});

get('edit-cue-placement').addEventListener('submit', (event) => {
  event.preventDefault();
  const cue = valid && variantCues(effect, activeVariant)[selectedCue];
  const anchor = event.currentTarget.elements.anchor.value;
  if (cue && anchor && editVariantCueSettings(cue, { target: 'attached', anchor })) get('cue-authoring-status').value = anchor + ' 적용됨';
});

function selectVariant(name, preset) {
  activeVariant = name;
  activePreset = preset;
  if (name !== 'base') alternateVariant = name;
  refreshPreview();
  showCueProperties();
  showPresets();
}

function showPresets() {
  get('preset-editor').hidden = !valid || !timeline;
  const list = get('preset-picker');
  const presets = effect?.presets ?? [];
  list.replaceChildren(new Option('선택', ''), ...presets.map(({ name }) => new Option(name)));
  list.value = activePreset ?? '';
  list.disabled = !presets.length;
  const compare = get('compare-preset');
  compare.replaceChildren(new Option('자동', ''), ...presets.map(({ name }) => new Option(name)));
  compare.value = comparisonPreset ?? '';
  const selected = presets.find(({ name }) => name === activePreset);
  const other = presets.find(({ name }) => name === comparisonPreset);
  const differences = Object.entries(effect?.inputs ?? {}).flatMap(([name, input]) => {
    const left = formatInputValue(selected?.inputs[name] ?? inputValues[name] ?? input.default);
    const right = formatInputValue(other?.inputs[name] ?? input.default);
    return left === right ? [] : [name + ' · ' + left + ' / ' + right];
  });
  const values = get('preset-values');
  values.value = differences.join('\n');
  values.hidden = !differences.length;
}

function showKeyframes(cue) {
  const container = get('keyframes');
  const form = get('add-keyframe');
  form.hidden = !cue.name || Boolean(cue.component);
  const units = Object.fromEntries(cueFields().map(({ key, unit }) => [key, unit ?? '']));
  const rows = (effect.keyframes ?? []).filter((key) => key.cue === cue.name).map((key) => {
    const row = document.createElement('label');
    const select = document.createElement('input');
    select.type = 'checkbox';
    select.dataset.keyLine = key.line;
    select.disabled = Boolean(key.component);
    select.setAttribute('aria-label', `${key.property} · ${key.at}ms 선택`);
    const field = document.createElement('input');
    field.type = ['color', 'coreColor'].includes(key.property) ? 'color' : 'number';
    if (field.type === 'number') field.step = 'any';
    field.value = key.value;
    field.disabled = Boolean(key.component);
    field.addEventListener('change', () => {
      if (field.value) editCue(key, 'value', field.value + (units[key.property] ?? ''));
    });
    row.append(select, `${key.property} · ${key.at}ms · ${key.ease}`, field);
    return row;
  });
  container.replaceChildren(...rows);
  get('edit-keyframes').hidden = form.hidden || !rows.length;
}

get('edit-keyframes').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!valid) return;
  const { shift, delta, ease } = event.currentTarget.elements;
  const message = event.currentTarget.querySelector('output');
  const lines = new Set([...get('keyframes').querySelectorAll('[data-key-line]:checked')].map((row) => Number(row.dataset.keyLine)));
  const selected = (effect.keyframes ?? []).filter(({ line, component }) => lines.has(line) && !component).sort((a, b) => b.line - a.line);
  if (!selected.length) { message.value = '키프레임을 선택하세요.'; return; }
  try {
    let updated = source.value;
    for (const row of selected) {
      if (shift.valueAsNumber) updated = writeStatementSetting(updated, row.line, 'at', `${row.at + shift.valueAsNumber}ms`);
      if (delta.valueAsNumber && typeof row.value === 'number') {
        const value = row.value + delta.valueAsNumber;
        updated = writeStatementSetting(updated, row.line, 'value', value + (effectField(row.property).unit ?? ''));
      }
      if (ease.value) updated = writeStatementSetting(updated, row.line, 'ease', ease.value);
    }
    editorSpec(updated);
    source.value = updated;
    source.dispatchEvent(new Event('input'));
    message.value = `${selected.length}개 키 적용`;
  } catch (error) { message.value = error.message; }
});

function editCue(cue, key, value) {
  if (cue.component) return;
  source.value = writeStatementSetting(source.value, cue.line, key, value);
  source.dispatchEvent(new Event('input'));
}

function selectCue(index, seek, extend = false, group) {
  if (!extend) cueSelection.clear();
  if (extend && cueSelection.has(index) && cueSelection.size > 1) cueSelection.delete(index);
  else cueSelection.add(index);
  if (group) for (const member of group) cueSelection.add(member);
  selectedCue = cueSelection.has(index) ? index : [...cueSelection].at(-1);
  get('layer-panel').open = true;
  showCueProperties();
  setCueSelection(get('layer-tracks'), cueSelection);
  if (seek && timeline) {
    const event = timeline.events.find(({ id }) => id.startsWith(`${index}:`));
    if (event) seekTime(event.time / 1000, false);
  }
  render();
  updateControls();
  rememberDocument();
}

function setCodeOpen(open) {
  get('source-panel').hidden = !open;
  get('toggle-code').setAttribute('aria-expanded', String(open));
  if (open) syncScroll();
  else setCodeFocus(false);
}

let foldedBlocks = new Set();
let usedSymbol;
let outlineSource;
let outlineSymbols;
let usedSpritePath;

function updateOutlineSymbol() {
  if (outlineSource !== source.value) {
    outlineSource = source.value;
    outlineSymbols = effectSymbols(outlineSource);
  }
  usedSymbol = symbolAt(outlineSource, source.selectionStart, outlineSymbols);
  get('source-definition').disabled = !usedSymbol;
  get('source-usages').disabled = !usedSymbol;
  get('source-rename-symbol').hidden = !usedSymbol;
  try { usedSpritePath = spriteReferenceAt(outlineSource, source.selectionStart); }
  catch { usedSpritePath = undefined; }
  const spriteLink = get('source-open-sprite');
  spriteLink.hidden = !usedSpritePath;
  spriteLink.title = usedSpritePath ?? '';
}

get('source-open-sprite').addEventListener('click', () => {
  if (!usedSpritePath) return;
  get('sprite-panel').open = true;
  void sequenceEditor.open(usedSpritePath);
});

function refreshOutline({ usages = false } = {}) {
  const panel = get('source-outline');
  const folded = get('source-folded-preview');
  if (panel.hidden && !foldedBlocks.size) {
    folded.hidden = true;
    return;
  }
  const nodes = sourceOutline(source.value);
  foldedBlocks = new Set(nodes.filter(({ id, end }) => end && foldedBlocks.has(id)).map(({ id }) => id));
  folded.hidden = !foldedBlocks.size;
  folded.textContent = folded.hidden ? '' : foldedSource(source.value, nodes, foldedBlocks);
  if (panel.hidden) return;
  updateOutlineSymbol();
  get('source-unfold').disabled = !foldedBlocks.size;
  const listing = get('source-outline-list');
  const entries = usages && usedSymbol ? usedSymbol.references.map(({ line, start, end }) => ({
    label: '행 ' + line + ' · ' + source.value.split('\n')[line - 1].trim(), line, start: start + 1, end: end + 1,
  })) : nodes.map((node) => ({
    label: [node.type, node.name].filter(Boolean).join(' '), line: node.start, node,
  }));
  listing.replaceChildren(...entries.map(({ label, line, start, end, node }) => {
    const item = document.createElement('li');
    if (node) {
      item.style.paddingInlineStart = Math.min(node.depth, 6) * 8 + 'px';
      const fold = document.createElement('button');
      fold.type = 'button';
      fold.className = 'button subtle compact';
      fold.disabled = !node.end;
      fold.textContent = foldedBlocks.has(node.id) ? '▸' : '▾';
      fold.setAttribute('aria-label', label);
      fold.setAttribute('aria-expanded', String(!foldedBlocks.has(node.id)));
      fold.addEventListener('click', () => {
        if (foldedBlocks.has(node.id)) foldedBlocks.delete(node.id);
        else foldedBlocks.add(node.id);
        rememberDocument();
        refreshOutline();
      });
      item.append(fold);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button subtle compact';
    button.textContent = label;
    button.addEventListener('click', () => jumpToCode(line, start, end));
    item.append(button);
    return item;
  }));
}

get('source-outline-toggle').addEventListener('click', (event) => {
  const panel = get('source-outline');
  panel.hidden = !panel.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
  refreshOutline();
});
get('source-folded-preview').addEventListener('dblclick', () => source.focus({ preventScroll: true }));
get('source-folded-preview').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') source.focus({ preventScroll: true });
});
get('source-unfold').addEventListener('click', () => {
  foldedBlocks.clear();
  get('source-folded-preview').hidden = true;
  refreshOutline();
  rememberDocument();
});
get('source-definition').addEventListener('click', () => {
  if (usedSymbol) jumpToCode(usedSymbol.line, usedSymbol.start + 1, usedSymbol.end + 1);
});
get('source-usages').addEventListener('click', () => {
  refreshOutline({ usages: true });
  get('source-symbol-status').value = (usedSymbol?.references.length ?? 0) + '곳에서 사용';
});
get('source-rename-symbol').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!valid || !usedSymbol) return;
  const name = event.currentTarget.elements.name.value;
  const symbol = usedSymbol;
  const status = get('source-symbol-status');
  try {
    const text = renameEffectSymbol(source.value, symbol, name);
    if (text === source.value) return;
    editorSpec(text);
    const saved = symbol.kind === 'marker' ? await projectFiles.renameLinkedSources(text,
      (other, path) => renameComponentMarkerReferences(other, path, symbol.name, name)) : false;
    if (saved === null) return;
    if (!saved) {
      source.value = text;
      source.dispatchEvent(new Event('input'));
    }
    status.value = symbol.name + ' → ' + name;
  } catch (error) { status.value = error.message; }
});

function setCodeFocus(enabled) {
  document.querySelector('.layout').classList.toggle('code-focused', enabled);
  get('source-focus').setAttribute('aria-pressed', String(enabled));
}

function showSourceRange(start, end) {
  source.setSelectionRange(start, end);
  const before = source.value.slice(0, start);
  const lineHeight = Number.parseFloat(getComputedStyle(source).lineHeight);
  source.scrollTop = Math.max(0, (before.split('\n').length - 1) * lineHeight - source.clientHeight / 3);
  const column = before.length - before.lastIndexOf('\n') - 1;
  const characterWidth = Number.parseFloat(getComputedStyle(source).fontSize) * .61;
  if (column * characterWidth > source.clientWidth || column * characterWidth < source.scrollLeft) {
    source.scrollLeft = Math.max(0, column * characterWidth - source.clientWidth / 3);
  }
  syncScroll();
  updatePackHelp();
}

function jumpToCode(line, column = 1, endColumn = column) {
  if (foldedBlocks.size) {
    for (const block of sourceOutline(source.value)) {
      if (block.start <= line && line <= block.end) foldedBlocks.delete(block.id);
    }
    rememberDocument();
  }
  setCodeOpen(true);
  source.focus({ preventScroll: true });
  showSourceRange(offsetAt(source.value, line, column), offsetAt(source.value, line, endColumn));
  refreshOutline();
}

function findSource(direction = 0) {
  const needle = get('source-query').value;
  const matches = [];
  if (needle) {
    for (let index = source.value.indexOf(needle); index >= 0; index = source.value.indexOf(needle, index + needle.length)) {
      matches.push(index);
    }
  }
  const found = direction < 0
    ? matches.findLastIndex((index) => index < source.selectionStart)
    : matches.findIndex((index) => index >= source.selectionStart + (direction > 0 ? 1 : 0));
  const chosen = found >= 0 ? found : direction < 0 ? matches.length - 1 : 0;
  get('source-match').value = !needle ? '' : matches.length ? (chosen + 1) + ' / ' + matches.length : '일치 없음';
  if (matches.length) showSourceRange(matches[chosen], matches[chosen] + needle.length);
}

function setSourceSearch(open) {
  get('source-search').hidden = !open;
  get('source-find').setAttribute('aria-expanded', String(open));
  if (open) {
    const selected = source.value.slice(source.selectionStart, source.selectionEnd);
    const query = get('source-query');
    if (selected && !selected.includes('\n')) query.value = selected;
    query.select();
    query.focus();
    findSource();
  } else source.focus({ preventScroll: true });
}

function showParameterTrace() {
  const values = timeline?.parameterValues;
  const details = get('parameter-details');
  details.hidden = !values;
  if (!values || !details.open) return;
  const sources = { input: '편집값', default: '기본값', scene: '게임 이벤트', formula: '계산식' };
  const inputRows = Object.entries(values).map(([name, { value, from, formula }]) =>
    `${name} = ${formatInputValue(value)} · ${sources[from]}${formula ? ` (${formula})` : ''}`);
  const bindingRows = (timeline.parameterBindings ?? []).map(({ cue, field, input, value }) => `${cue}.${field} ← ${input} = ${formatInputValue(value)}`);
  get('parameter-values').textContent = [...inputRows, ...bindingRows].join('\n');
}

function showInputs() {
  const fields = document.createDocumentFragment();
  const groups = new Map();
  const status = get('preview-input-status');
  const dependencies = new Set(Object.values(effect.inputs ?? {}).flatMap((input) => input.visibleWhen ? [input.visibleWhen.name] : []));
  status.value = '';
  const restore = (group) => {
    const previous = inputValues;
    const preset = activePreset;
    inputValues = Object.fromEntries(Object.entries(inputValues).filter(([name]) => !Object.hasOwn(effect.inputs, name) ||
      group !== undefined && (effect.inputs[name].group ?? '') !== group));
    activePreset = undefined;
    try {
      refreshPreview(false);
      showPresets();
      showInputs();
    } catch (error) {
      inputValues = previous;
      activePreset = preset;
      status.value = error.message;
    }
  };
  const resetButton = (label, group) => {
    const button = document.createElement('button');
    button.className = 'button subtle compact input-reset';
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => restore(group));
    return button;
  };
  for (const [name, input] of Object.entries(effect.inputs ?? {})) {
    if (input.private || input.binding) continue;
    if (input.visibleWhen && String(inputValues[input.visibleWhen.name] ?? effect.inputs[input.visibleWhen.name].default) !== input.visibleWhen.value) continue;
    let current;
    try { current = readInputValue(input, inputValues[name] ?? input.default, false); }
    catch { current = input.default; }
    const group = input.group;
    if (group && !groups.has(group)) {
      const section = document.createElement('fieldset');
      const heading = document.createElement('legend');
      heading.textContent = group;
      section.append(heading);
      groups.set(group, section);
      fields.append(section);
    }
    const section = groups.get(group) ?? fields;
    const range = input.type === 'range';
    const vector = input.type === 'vector';
    const compound = ['palette', 'curve', 'theme'].includes(input.type);
    const values = range || vector ? [...current] : [compound ? formatInputValue(current) : current];
    const controls = [];
    const outputs = [];
    const updateDisplay = () => {
      for (const [index, control] of controls.entries()) {
        if (input.type === 'boolean') control.checked = values[index];
        else control.value = String(values[index]);
        if (range) {
          control.min = String(index ? values[0] : input.min);
          control.max = String(index ? input.max : values[1]);
        }
        if (outputs[index]) {
          outputs[index].min = control.min;
          outputs[index].max = control.max;
          outputs[index].value = String(values[index]);
        }
      }
    };
    for (let index = 0; index < values.length; index++) {
      const label = document.createElement('label');
      const metadata = [name, '기본값 ' + formatInputValue(input.default) + (input.unit ? ' ' + input.unit : ''), input.description]
        .filter(Boolean).join(' · ');
      label.title = metadata;
      const control = document.createElement(input.type === 'choice' ? 'select' : 'input');
      control.setAttribute('aria-description', metadata);
      const numeric = !input.type || input.type === 'integer' || range || vector;
      if (input.type === 'choice') control.replaceChildren(...input.choices.map((choice) => new Option(choice, choice)));
      else if (input.type === 'boolean') control.type = 'checkbox';
      else if (input.type === 'color') control.type = 'color';
      else if (compound) control.type = 'text';
      else {
        control.type = 'range';
        control.min = String(input.axisMin?.[index] ?? input.min);
        control.max = String(input.axisMax?.[index] ?? input.max);
        control.step = String(!range ? input.step ?? (input.type === 'integer' ? 1 : 'any') : 'any');
      }
      const title = (input.label ?? name) + (range ? (index ? ' 상한' : ' 하한') : vector ? (index ? ' Y' : ' X') : '');
      const row = document.createElement('div');
      row.className = 'parameter-row';
      const exact = numeric ? document.createElement('input') : undefined;
      controls.push(control);
      outputs.push(exact);
      label.append(title, control);
      row.append(label);
      if (exact) {
        exact.type = 'number';
        exact.setAttribute('aria-description', metadata);
        exact.step = control.step;
        exact.setAttribute('aria-label', `${title} 정확한 값${input.unit ? ` (${input.unit})` : ''}`);
        row.append(exact, input.unit ?? '');
      }
      section.append(row);
      const update = (event) => {
        if (!valid) return;
        const editor = event.currentTarget;
        if (numeric && (!Number.isFinite(editor.valueAsNumber) || !editor.checkValidity())) {
          status.value = editor.validationMessage || '유효한 숫자를 입력하세요.';
          updateDisplay();
          return;
        }
        const previous = inputValues[name];
        const before = values[index];
        values[index] = input.type === 'boolean' ? editor.checked : numeric ? editor.valueAsNumber : editor.value;
        if (values[index] === before) return;
        try {
          inputValues[name] = readInputValue(input, range || vector ? [...values] : values[0]);
          refreshPreview(false);
          activePreset = undefined;
          get('preset-picker').value = '';
          status.value = '';
          if (dependencies.has(name)) showInputs();
        } catch (error) {
          if (previous === undefined) delete inputValues[name];
          else inputValues[name] = previous;
          values[index] = before;
          status.value = error.message;
        }
        updateDisplay();
      };
      control.addEventListener('change', update);
      if (numeric || input.type === 'color') control.addEventListener('input', update);
      exact?.addEventListener('change', update);
    }
    updateDisplay();
  }
  for (const [group, section] of groups) section.append(resetButton('그룹 기본값', group));
  if (fields.childElementCount) fields.append(resetButton('모두 기본값'));
  get('preview-inputs').replaceChildren(fields);
  const color = explicitColor();
  if (color) get('effect-color').value = color;
}

function stopPlayback() {
  run++;
  playing = false;
  cancelAnimationFrame(animation);
  player?.stop();
  player = undefined;
  updateControls();
  reference.sync(position, false);
}

function compile(newDocument = false) {
  stopPlayback();
  highlightSource();
  updatePackHelp();
  get('add-pack-version').hidden = true;

  const previousPack = document.body.hasAttribute('data-pack');
  try {
    const text = source.value;
    const packMode = isPackDocument(text);
    document.body.toggleAttribute('data-pack', packMode);
    if (newDocument && previousPack && !packMode) packWorkspace.clear();
    if (packMode || hasComponents(text)) {
      const missing = (packMode ? packDependencies : missingComponentPaths)(text, (path) => componentSources.get(path));
      if (missing.length) {
        valid = false;
        setStatus('ready', '구성요소 불러오는 중');
        updateControls();
        return Promise.all(missing.map(async (path) => [path, await projectFiles.readComponent(path)]))
          .then((files) => {
            if (source.value !== text) return;
            for (const [path, content] of files) componentSources.set(path, content);
            return compile(newDocument);
          }).catch((error) => {
            if (source.value !== text) return;
            diagnostic = error instanceof SpecError ? error : undefined;
            const held = !newDocument && previousPack && packWorkspace.hold(error.message);
            setStatus('error', held ? error.message + ' · 이전 정상 프리뷰 표시 중' : error.message);
            updateControls();
          });
      }
    }
    if (packMode) {
      const pack = parsePack(text, (path) => componentSources.get(path));
      valid = true;
      diagnostic = undefined;
      effect = timeline = storm = comparisonTimeline = undefined;
      audioLoad++;
      spriteLoad++;
      play.disabled = true;
      get('export-assets').disabled = true;
      get('template-bundle').disabled = true;
      get('format-source').hidden = false;
      get('add-pack-version').hidden = !packVersionPreview(text);
      get('save-expanded-source').hidden = true;
      get('undo-source').disabled = !editHistory.canUndo();
      get('redo-source').disabled = !editHistory.canRedo();
      projectFiles.updateFilename(pack.name + '.gspec');
      get('effect-title').textContent = examples[pack.name]?.title ?? pack.name;
      get('effect-description').textContent = examples[pack.name]?.description ?? '팩에서 개별 자산과 시퀀스를 재생합니다.';
      setStatus('ready', '팩 컴파일 완료');
      updateExamples();
      return packWorkspace.open(pack, newDocument);
    }
    const parsed = editorSpec(text);
    if (previousPack) packWorkspace.clear();
    const changed = newDocument === true || parsed.name !== effect?.name;
    const nextOrigin = changed ? (parsed.storm || parsed.timeline ? stormOrigin : defaultOrigin) : origin;
    if (changed) {
      inputValues = {};
      selectedCue = 0;
      selectedCameraIndex = undefined;
      cueSelection.clear();
      cueSelection.add(0);
      soloCue = undefined;
      soloGroup = undefined;
      previewLoop = undefined;
      previewSpan = undefined;
      get('preview-range').querySelector('output').value = '';
      reverse = false;
      comparing = false;
      comparingMotion = false;
      comparisonPreset = undefined;
      comparisonFocus = 'all';
      get('compare-focus').value = 'all';
      get('compare-audio').value = 'left';
      get('compare-camera-lock').checked = false;
      previewPlacement = undefined;
      activeVariant = 'base';
      activePreset = undefined;
      alternateVariant = undefined;
      previewMaterial = examples[parsed.name]?.material ?? '';
      previewEvent = '';
      gameEvent = undefined;
      get('game-event-input').value = '';
    }
    if (!parsed.variants?.some(({ name }) => name === activeVariant)) activeVariant = 'base';
    if (!parsed.variants?.some(({ name }) => name === alternateVariant)) alternateVariant = undefined;
    const preset = parsed.presets?.find(({ name }) => name === activePreset);
    if (!preset || preset.variant !== activeVariant ||
        Object.entries(preset.inputs).some(([name, value]) => formatInputValue(inputValues[name]) !== formatInputValue(value))) {
      activePreset = undefined;
    }
    prepareScene(parsed, nextOrigin);
    valid = true;
    restoreDemoCharacters();
    diagnostic = undefined;
    get('format-source').hidden = false;
    projectFiles.updateFilename(`${effect.name}.gspec`);
    get('effect-title').textContent = examples[effect.name]?.title ?? effect.name;
    get('effect-description').textContent = examples[effect.name]?.description ?? '이펙트와 소리를 코드로 정의하고 타임라인에서 확인합니다.';
    updateExamples();
    setStatus('ready', '컴파일 완료');
    showInputs();
    if (changed) showPreviewFrame();
    else updateTimeline();
  } catch (error) {
    valid = false;
    diagnostic = error instanceof SpecError ? error : undefined;
    get('format-source').hidden = true;
    const message = error instanceof SpecError ? `${error.line}:${error.column} · ${error.message}` : error.message;
    const held = !newDocument && previousPack && packWorkspace.hold(message);
    if (held) document.body.toggleAttribute('data-pack', true);
    setStatus('error', effect || held ? `${message} · 이전 정상 프리뷰 표시 중` : message);
    get('example-copy').disabled = true;
    if (document.body.hasAttribute('data-pack')) {
      if (!held) packWorkspace.clear();
      get('undo-source').disabled = !editHistory.canUndo();
      get('redo-source').disabled = !editHistory.canRedo();
      return;
    }
  }

  showCueProperties();
  setCueSelection(get('layer-tracks'), cueSelection);
  showMotionMarkers();
  showComponents();
  showPresets();
  showMixer();
  updateControls();
}

function showComponents() {
  const panel = get('component-editor');
  const markers = valid ? effect?.markers ?? [] : [];
  panel.hidden = !markers.length;
  if (panel.hidden) return;
  const markerSelect = get('component-marker');
  const currentMarker = markerSelect.value;
  markerSelect.replaceChildren(...markers.map(({ name }) => new Option(name, name)));
  if (markers.some(({ name }) => name === currentMarker)) markerSelect.value = currentMarker;
  const anchors = [...(effect.joints ?? [])].map(({ name }) => new Option(name, name));
  get('component-anchor').replaceChildren(new Option('기본 위치', ''), ...anchors);
  filterComponents();
}

function filterComponents() {
  const picker = get('component-picker');
  const previous = picker.value;
  const terms = get('component-search').value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const options = builtInComponents.map(([name, title, tags]) => [examplePath(name).slice(1), title, tags])
    .concat(projectFiles.componentFiles().map((path) => [path, path, '프로젝트']));
  picker.replaceChildren(...options.filter((entry) => terms.every((term) => entry.join(' ').toLowerCase().includes(term)))
    .map(([path, label]) => new Option(label, path)));
  if ([...picker.options].some(({ value }) => value === previous)) picker.value = previous;
  get('attach-component').querySelector('button[type="submit"]').disabled = !picker.options.length;
  if (get('component-editor').open) void showComponentContract();
}

let componentContractRequest = 0;
async function showComponentContract() {
  const picker = get('component-picker');
  const output = get('component-contract');
  const anchor = get('component-anchor');
  const path = picker.value;
  const request = ++componentContractRequest;
  const previous = anchor.value;
  const joints = effect?.joints ?? [];
  const fill = (allowed) => {
    anchor.replaceChildren(new Option('기본 위치', ''), ...joints.filter(({ name }) => !allowed.length || allowed.includes(name))
      .map(({ name }) => new Option(name, name)));
    if ([...anchor.options].some(({ value }) => value === previous)) anchor.value = previous;
  };
  if (!path) { output.value = ''; fill([]); return; }
  try {
    const contract = componentContract(componentSources.get(path) ?? await projectFiles.readComponent(path));
    if (request !== componentContractRequest || picker.value !== path) return;
    fill(contract.anchors);
    anchor.required = contract.needsAnchor;
    output.value = [
      contract.inputs.length && '입력 ' + contract.inputs.join(', '),
      contract.markers.length && '출력 마커 ' + contract.markers.join(', '),
      contract.anchors.length && '호환 부착점 ' + contract.anchors.join(', '),
    ].filter(Boolean).join('\n');
  } catch (error) {
    if (request !== componentContractRequest) return;
    anchor.required = false;
    fill([]);
    output.value = error.message;
  }
}

get('component-search').addEventListener('input', filterComponents);
get('component-picker').addEventListener('change', showComponentContract);
get('component-editor').addEventListener('toggle', () => { if (get('component-editor').open) void showComponentContract(); });
get('attach-component').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!valid) return;
  const form = event.currentTarget;
  const path = form.elements.component.value;
  const marker = form.elements.marker.value;
  const anchor = form.elements.anchor.value;
  const values = form.elements.values.value.trim();
  const status = get('component-status');
  if (!path || !marker) return;
  const before = source.value;
  try {
    const aliases = new Set(componentImports(before).map(({ alias }) => alias));
    let index = 1;
    while (aliases.has('part_' + index)) index++;
    if (values && /\s/.test(values)) throw new Error('입력값은 공백 없이 이름:값,이름:값 형식으로 입력하세요.');
    const declaration = 'use path=' + path + ' as=part_' + index + ' sync=@' + marker + (anchor ? ' anchor=' + anchor : '') +
      (values ? ' inputs=' + values : '');
    const next = insertStatement(before, declaration);
    let missing;
    while ((missing = missingComponentPaths(next, (name) => componentSources.get(name))).length) {
      const loaded = await Promise.all(missing.map(async (name) => [name, await projectFiles.readComponent(name)]));
      if (source.value !== before) return;
      for (const [name, content] of loaded) componentSources.set(name, content);
    }
    editorSpec(next);
    source.value = next;
    source.dispatchEvent(new Event('input'));
    status.value = '연결됨 · ' + path;
  } catch (error) {
    status.value = error.message;
  }
});

function showMotionMarkers() {
  const selector = get('motion-marker-name');
  const selected = selector.value;
  const markers = valid ? [...(effect.markers ?? []), ...(effect.motionMarks ?? [])] : [];
  get('motion-markers').hidden = !markers.length;
  selector.replaceChildren(...markers.map(({ name }) => new Option(name)));
  if (markers.some(({ name }) => name === selected)) selector.value = selected;
  showMarkerTime();
}

function showMarkerTime() {
  const selected = effect?.markers?.find(({ name }) => name === get('motion-marker-name').value);
  const derived = effect?.motionMarks?.find(({ name }) => name === get('motion-marker-name').value);
  const field = get('motion-marker-time');
  const computed = selected && effect?.flight?.land === '@' + selected.name;
  const bound = Boolean(derived || computed || selected?.sync || (typeof selected?.at === 'string' && parameterReference.test(selected.at)));
  field.disabled = bound;
  get('edit-motion-marker').querySelector('button[type="submit"]').disabled = bound;
  field.value = bound ? timeline?.markers?.find(({ name }) => name === (selected ?? derived).name)?.timeMs ?? '' : selected?.at ?? '';
  get('motion-marker-status').value = computed ? '궤적과 속도로 계산한 착탄 시간입니다.'
    : derived ? `${derived.motion}의 ${derived.motionEvent} 지점에서 계산합니다.` : selected?.sync ? `${selected.sync}에서 이어지는 마커입니다.`
      : bound ? selected.at + ' 파라미터를 조절하세요.' : '';
}

function showMixer() {
  const buses = get('audio-buses');
  const form = get('edit-bus');
  buses.hidden = !valid || !timeline?.events.some(({ audio }) => audio !== 'none');
  const group = form.elements.group.value;
  const current = effect?.buses?.find(({ audioGroup }) => group === audioGroup);
  form.elements.gain.value = current?.gain ?? 100;
  form.elements.mute.checked = current?.mute ?? false;
  get('solo-group').setAttribute('aria-pressed', String(soloGroup === group));
}

function scheduleBusMeters() {
  const open = get('audio-buses').open;
  const plan = open ? auditionPlan() : undefined;
  groupMeters.plan(plan, sampleRate, audioAssets, auditionPosition);
}

function loopEnabled() {
  return Boolean(previewSpan) || (previewLoop ?? Boolean(timeline?.loop));
}

function seekTime(seconds, snap = true) {
  if ((!valid && !effect) || !Number.isFinite(seconds)) return;
  stopPlayback();
  startAtBeginning = false;
  position = snap ? snapTimelineTime(seconds) : snapPlayhead(seconds, duration);
  updateControls();
  render();
}

function snapTimelineTime(seconds, tolerance) {
  const audio = get('timeline-audio-snap').checked && samples?.length;
  if (audio && !snapPeaks.has(samples)) snapPeaks.set(samples, audioPeaks(samples, rightSamples, sampleRate));
  return snapPlayhead(seconds, duration, { frame: get('timeline-snap').checked, fps: effect?.timeline?.fps ?? 60,
    markerTimes: get('timeline-marker-snap').checked ? markerSnapTimes : [], audioTimes: audio ? snapPeaks.get(samples) : [], tolerance });
}

function resumePreviewAudio() {
  if (!audioContext) {
    audioContext = new AudioContext();
    volume = audioContext.createGain();
    volume.gain.value = muted ? 0 : previewVolume;
    volume.connect(audioContext.destination);
  }
  return audioContext.resume();
}

async function togglePlayback() {
  synthDetails.stop();
  if (play.disabled) return;
  if (playing) {
    stopPlayback();
    return;
  }

  const loop = loopEnabled();
  const lo = previewSpan?.lo ?? 0;
  const endpoint = Math.min(duration, previewSpan?.hi ?? (loop && timeline?.loop ? timeline.duration / 1000 : duration));
  const period = endpoint - lo;
  if (period <= 0) return;
  const direction = reverse ? -1 : 1;
  const rate = Number(get('preview-rate').value);
  if (startAtBeginning || position < lo || position > endpoint || (reverse ? position <= lo + .001 : position >= endpoint - .001)) position = reverse ? endpoint : lo;
  startAtBeginning = false;
  playing = true;
  const currentRun = ++run;
  updateControls();
  showAuditionNotice();

  let audioStart;
  if (audition.left.length) try {
    await resumePreviewAudio();
    if (currentRun !== run) return;

    const startIndex = Math.round(lo * sampleRate);
    const length = loop || reverse ? Math.max(1, Math.round(period * sampleRate)) : audition.left.length;
    const offset = reverse ? Math.max(0, length / sampleRate - (position - lo)) : position - lo;
    if (offset < length / sampleRate) {
      const buffer = audioContext.createBuffer(audition.right ? 2 : 1, length, sampleRate);
      for (const [index, input] of [audition.left, audition.right].entries()) {
        if (!input) continue;
        const channel = input.subarray(startIndex, startIndex + length);
        if (reverse) {
          const output = buffer.getChannelData(index);
          for (let i = 0; i < channel.length; i++) output[length - i - 1] = channel[i];
        } else buffer.copyToChannel(channel, index);
      }
      player = audioContext.createBufferSource();
      player.buffer = buffer;
      player.loop = loop;
      player.playbackRate.value = rate;
      player.connect(volume);
      const when = audioContext.currentTime;
      player.start(when, offset);
      audioStart = when;
    }
  } catch {
    if (currentRun !== run) return;
    audioStatus.textContent = '브라우저에서 오디오를 재생할 수 없습니다. WAV로 저장해 들을 수 있습니다.';
    audioStatus.hidden = false;
  }

  const start = performance.now();
  const from = position;
  const frame = (now) => {
    const elapsed = audioStart === undefined ? (now - start) / 1000 : Math.max(0, audioContext.currentTime - audioStart);
    const time = from + direction * rate * elapsed;
    position = loop ? lo + (((time - lo) % period) + period) % period : Math.max(0, Math.min(duration, time));
    render();
    if (!loop && (reverse ? position <= 0 : position >= duration)) stopPlayback();
    else animation = requestAnimationFrame(frame);
  };

  animation = requestAnimationFrame(frame);
}

function download(data, type, filename) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function outputName() {
  return [effect.name, activeVariant === 'base' ? '' : activeVariant, activePreset, previewMaterial, previewEvent,
    ...(previewScene?.rootMotion === 'inPlace' ? ['in-place'] : [])].filter(Boolean).join('--');
}

function updateExportCast() {
  const { sceneCast, channels } = get('export-form').elements;
  const previous = sceneCast.value;
  const scenes = timeline?.demoScenes?.filter(({ cast }) => cast.length) ?? [];
  sceneCast.replaceChildren(new Option('효과만', ''), ...scenes.map(({ name }) => new Option(name)));
  if (scenes.some(({ name }) => name === previous)) sceneCast.value = previous;
  sceneCast.closest('label').hidden = !scenes.length;
  sceneCast.disabled = !scenes.length || channels.value === 'audio';
  return sceneCast;
}

function exportLayout(suffix = '') {
  const values = new FormData(get('export-form'));
  const width = Number(values.get('width'));
  const height = Number(values.get('height'));
  const pivot = timeline ? previewScene.origin : { x: origin * tile + 6, y: ground[origin] };
  const channels = values.get('channels');
  const sceneCast = values.get('sceneCast');
  if (!['both', 'visual', 'audio'].includes(channels)) throw new RangeError('Choose visual, audio, or both output channels.');
  const pivotValue = (key, fallback) => {
    const raw = values.get(key);
    const value = raw === '' ? fallback : Number(raw);
    if (!Number.isInteger(value) || Math.abs(value) > 4096) throw new RangeError('Pivot coordinates must be integers from -4096 to 4096.');
    return value;
  };
  const authoredFrames = values.get('frameTimesMs')?.trim();
  const audioOnly = channels === 'audio';
  const clip = audioOnly ? {} : motionExport(timeline, values.get('clipTiming') === 'on' && !authoredFrames);
  const renderProfile = values.get('renderProfile');
  if (!['authored', 'balanced', 'economy'].includes(renderProfile)) throw new RangeError('Choose a known render profile.');
  const layout = layoutFrames({
    name: [outputName(), channels === 'both' ? '' : channels, sceneCast && `cast-${sceneCast}`, suffix].filter(Boolean).join('--'), width, height, duration,
    fps: Number(values.get('fps')), mode: values.get('mode'), trim: values.get('trim') === 'on',
    padding: Number(values.get('padding')), alphaThreshold: Number(values.get('alphaThreshold')), matte: values.get('matte')?.trim() || undefined,
    measure: values.get('measure') === 'on', audioOnly,
    frameTimesMs: authoredFrames ? authoredFrames.split(',').map((time) => time.trim() ? Number(time) : NaN) : clip.frameTimesMs,
    pivot: { x: pivotValue('pivotX', Math.round(pivot.x / (timeline?.width ?? 360) * width)),
      y: pivotValue('pivotY', Math.round(pivot.y / (timeline?.height ?? 200) * height)) },
  });
  if (renderProfile !== 'authored') layout.renderProfile = renderProfile;
  if (timeline) layout.selection = { variant: activeVariant, material: previewMaterial || null, event: previewEvent || null,
    ...(activePreset && { preset: activePreset }), ...(previewScene.rootMotion === 'inPlace' && { rootMotion: 'inPlace' }),
    ...(sceneCast && { sceneCast }) };
  if (timeline) layout.director = directorExport([timeline], values.get('bakeCamera') === 'on');
  if (clip.motionClip) Object.assign(layout, { motionClip: clip.motionClip, loop: clip.loop });
  return layout;
}

async function describeExport() {
  if (exportJob) return;
  updateExportCast();
  get('export-clip-timing').hidden = !effect?.motionclip;
  const version = ++exportPreviewVersion;
  const output = get('export-status');
  const summary = get('export-summary');
  const list = get('export-list');
  list.replaceChildren();
  summary.value = '';
  try {
    const layout = exportLayout();
    const controls = get('export-form').elements;
    const { value: channels } = controls.channels;
    const visual = channels !== 'audio';
    const audio = channels !== 'visual' && Boolean(samples?.length);
    if (!visual && !audio) throw new Error('이 효과에 내보낼 오디오가 없습니다.');
    const listStems = audio && controls.stems.checked;
    const listGroupStems = audio && controls.groupStems.checked;
    const { stemNames = [], groupStemNames = [] } = timeline && (listStems || listGroupStems)
      ? mixTimelineChannels(timeline, sampleRate, audioAssets, { listStems, listGroupStems }) : {};
    const files = visual ? [...(layout.packing ? [`${layout.name}-NN.png`] : layout.pages.map(({ file }) => file)), `${layout.name}.frames.json`] : [];
    if (audio) files.push(`${layout.name}.wav`);
    if (audio && timeline?.music) files.push(`${layout.name}.score.json`);
    if (visual && timeline?.actor) files.push(`${layout.name}.actor.json`);
    if (audio && audioLoopMetadata(timeline, samples, sampleRate, audioAssets)) files.push(`${layout.name}.audio-loop.json`);
    if (audio && controls.vorbis.checked) {
      const encoder = await vorbisEncoder();
      if (version !== exportPreviewVersion || exportJob) return;
      if (!encoder) throw new Error('Ogg Vorbis 내보내기에는 FFmpeg (libvorbis)가 필요합니다.');
      files.push(`${layout.name}.ogg`);
    }
    const selection = layout.selection;
    const archive = `${layout.name}.zip`;
    const destination = projectFiles.outputPath(archive) ?? `브라우저 다운로드 · ${archive}`;
    const director = layout.director;
    const direction = [
      director?.camera && '카메라 ' + (director.camera === 'baked' ? 'PNG와 런타임' : '런타임'),
      director?.lights && '조명 PNG와 런타임', director?.captions && '자막 런타임',
    ].filter(Boolean).join(' · ');
    summary.value = [visual ? `${layout.frames.length}프레임 · ${layout.packing ? '가변 아틀라스' : `PNG ${layout.pages.length}개`} · ${layout.matte ?? '투명 배경'}${layout.version === 2 ? ' · 여백 자르기' : ''}` : '사운드 전용',
      ...(selection ? [`변형 ${selection.variant === 'base' ? '기본' : selection.variant} · 재질 ${selection.material ?? '전체'} · 이벤트 ${selection.event ?? '전체'}`] : []),
      ...(selection?.preset ? [`프리셋 ${selection.preset}`] : []),
      ...(selection?.sceneCast ? [`장면 배역 ${selection.sceneCast}`] : []),
      ...(visual && direction ? [direction] : []),
      `${visual ? `피벗 ${layout.pivot.x}, ${layout.pivot.y}px · ` : ''}전체 WAV ${audio ? '포함' : '없음'} · 레이어 WAV ${stemNames.length}개 · 그룹 WAV ${groupStemNames.length}개`, destination].join('\n');
    if (timeline) {
      const media = mediaReferences(effect);
      if (media.spritePaths.size) {
        output.value = 'ZIP에 포함할 스프라이트 확인 중';
        get('export-run').disabled = true;
      }
      const paths = await runtimeMediaPaths(media, spriteAssets, channels);
      if (version !== exportPreviewVersion || exportJob) return;
      files.push(`${layout.name}.vfx.json`, ...paths, ...stemNames.map((name) => `audio/stems/${name}.wav`),
        ...groupStemNames.map((name) => `audio/groups/${name}.wav`));
    }
    list.append(...files.map((name) => { const item = document.createElement('li'); item.textContent = name; return item; }));
    output.value = '';
    get('export-run').disabled = false;
  } catch (error) {
    if (version !== exportPreviewVersion || exportJob) return;
    output.value = error.message;
    get('export-run').disabled = true;
  }
}

function pruneCurrentDocumentMedia() {
  const { spritePaths, soundPaths } = timeline && valid ? mediaReferences(effect) : { spritePaths: new Set(), soundPaths: new Set() };
  if (loadedSprite) spritePaths.add(loadedSprite.path);
  for (const [path, asset] of spriteAssets) {
    if (spritePaths.has(path)) continue;
    if (exportJob) retiredSprites.push(...asset.images);
    else for (const bitmap of asset.images) bitmap.close();
    spriteAssets.delete(path);
  }
  for (const path of audioAssets.keys()) if (!soundPaths.has(path)) audioAssets.delete(path);
  sprites.retain(spritePaths);
  get('performance-results').value = '';
}

async function runtimeMediaPaths({ spritePaths, soundPaths }, assets, channels) {
  const files = await Promise.all((channels === 'audio' ? [] : [...spritePaths]).map(async (path) => {
    const pages = assets.get(path)?.images ?? (await sprites.load(path)).data.images;
    return pages.map((_, index) => spriteMediaName(path, index));
  }));
  return files.flat().concat(channels === 'visual' ? [] : [...soundPaths].map((path) => `media/wav/${path}`));
}

function spriteMediaName(path, index) {
  return `media/${path.slice(0, -'.sprite.json'.length)}-${index + 1}.png`;
}

async function runtimeMedia(effect, assets, sources, signal, channels) {
  const clips = spriteClipMap(assets);
  const spriteFiles = {};
  const audioFiles = {};
  const files = [];
  const { spritePaths, soundPaths } = mediaReferences(effect);
  for (const path of spritePaths) {
    signal.throwIfAborted();
    const { data } = await sprites.load(path);
    clips[path] ??= resolveSpriteEdit(data.clip, data.edit);
    if (channels !== 'audio') spriteFiles[path] = data.images.map((value, i) => {
      const name = spriteMediaName(path, i);
      files.push({ name, bytes: Uint8Array.from(atob(value), (byte) => byte.charCodeAt(0)) });
      return name;
    });
  }
  for (const path of channels === 'visual' ? [] : soundPaths) {
    let bytes = sources.get(path)?.bytes;
    if (!bytes) {
      ({ bytes } = await loadPackAudio(path, signal));
    }
    const name = `media/wav/${path}`;
    audioFiles[path] = name;
    files.push({ name, bytes: new Uint8Array(bytes) });
  }
  return { spriteClips: Object.fromEntries([...spritePaths].map((path) => [path, clips[path]])), spriteFiles, audioFiles, files };
}

async function exportCurrent({ includeStems, includeGroupStems, keepExisting = false, incremental = false, resumeFrames = false, explainCache = false, suffix = '',
  profile, outputDir, buildSource, includeSources = false }) {
  if (!valid || preparingAudio || preparingSprites || exportJob) throw new Error('이펙트 준비가 끝나지 않았습니다.');
  const output = get('export-status');
  const button = get('export-run');
  const current = { source: source.value, effect, origin, samples, rightSamples, storm, timeline, sprites: new Map(spriteAssets),
    variant: activeVariant, preset: activePreset, inputs: { ...inputValues }, scene: previewScene, audioAssets: new Map(audioAssets) };
  const controls = get('export-form').elements;
  const channels = controls.channels.value;
  const wavFormat = controls.wavFormat.value;
  if (!['pcm16', 'pcm24', 'float32'].includes(wavFormat)) throw new RangeError('Invalid WAV format.');
  const hasAudio = channels !== 'visual' && Boolean(current.samples?.length);
  if (!hasAudio && channels === 'audio') throw new Error('이 효과에 내보낼 오디오가 없습니다.');
  const options = { transparent: true, bakeCamera: controls.bakeCamera.checked, profile: controls.renderProfile.value };
  let cast;
  let members;
  const draw = (canvas, time) => {
    const drawCast = cast && ((context) => paintDemoCast(context, members, cast.assets,
      demoCastPositions(current.timeline, current.scene, time * 1000)));
    if (current.timeline) drawCueEffects(canvas, current.timeline, time * 1000, { ...options, sprites: current.sprites, drawCast });
    else if (current.storm) drawStorm(canvas, current.effect, current.storm, time, options);
    else if (current.effect.cinematic) drawCinematic(canvas, current.effect, time, current.origin, options);
    else drawTerrain(canvas, current.effect.pulse, time, current.origin, options);
  };
  const controller = new AbortController();
  try {
    const layout = exportLayout(suffix);
    const castName = layout.selection?.sceneCast;
    exportJob = controller;
    button.disabled = true;
    if (castName) {
      members = current.timeline.demoScenes?.find(({ name }) => name === castName)?.cast;
      if (!members?.length) throw new Error(`Unknown scene cast: ${castName}`);
      cast = await prepareDemoCast(members, async (path) => (await sprites.load(path)).data, controller.signal);
    }
    const metrics = layout.measure ? { drawCalls: 0, maxFrameMs: 0, maxVoices: 0 } : undefined;
    const measureFrame = metrics && ((milliseconds) => {
      metrics.drawCalls++;
      metrics.maxFrameMs = Math.max(metrics.maxFrameMs, milliseconds);
      if (performance.memory) metrics.jsHeapBytes = Math.max(metrics.jsHeapBytes ?? 0, performance.memory.usedJSHeapSize);
    });
    const trace = buildTrace(current.source, buildSource ?? projectFiles.documentKey(), undefined, (path) => componentSources.get(path),
      { preset: current.preset }, { profile, effect: current.effect, options: { width: layout.width, height: layout.height, fps: layout.fps,
        variant: current.variant, wavFormat, ...(castName && { sceneCast: castName }) } });
    if (cast) trace.media = [...new Set([...trace.media, ...cast.dependencies.map(({ name }) => name)])].sort();
    const traceFiles = await buildGuide(trace, includeSources, (path) => readSourceMedia(path, controller.signal));
    const oggEncoder = controls.vorbis.checked && hasAudio ? await vorbisEncoder(controller.signal) : undefined;
    if (controls.vorbis.checked && hasAudio && !oggEncoder) throw new Error('Ogg Vorbis 내보내기에는 FFmpeg (libvorbis)가 필요합니다.');
    const media = current.timeline ? await runtimeMedia(current.effect, current.sprites, current.audioAssets, controller.signal, channels) : { files: [] };
    const runtime = current.timeline ? serializeRuntime(current.effect, {
      ...current, ...media, channels, spriteMasks: spriteMaskMap(current.effect, current.sprites),
    }) : undefined;
    if (runtime && (runtime.spriteClips || current.timeline.markers?.length)) layout.markers = runtimeMarkers(current.timeline, runtime.spriteClips);
    if (hasAudio) layout.audio = `${layout.name}.wav`;
    if (oggEncoder) layout.oggAudio = `${layout.name}.ogg`;
    const loopMetadata = hasAudio && audioLoopMetadata(current.timeline, current.samples, sampleRate, current.audioAssets);
    if (loopMetadata) {
      layout.audioLoop = `${layout.name}.audio-loop.json`;
      if (runtime) runtime.audioLoop = layout.audioLoop;
      media.files.push({ name: layout.audioLoop, bytes: new TextEncoder().encode(JSON.stringify(loopMetadata, null, 2)) });
    }
    const score = current.timeline?.music;
    const measured = (layout.measure || score && (includeStems || includeGroupStems)) && runtime && hasAudio
      ? mixTimelineChannels(current.timeline, sampleRate, current.audioAssets, { includeStems, includeGroupStems: layout.measure || includeGroupStems }) : undefined;
    if (layout.measure && runtime && hasAudio) {
      metrics.maxVoices = measured.voices;
      runtime.audioMetrics = { onsetsMs: audioOnsets(current.samples, current.rightSamples, sampleRate), sampleRate,
        left: auditSound(current.samples, sampleRate), ...(current.rightSamples && { right: auditSound(current.rightSamples, sampleRate) }),
        mono: stereoFoldReport(current.samples, current.rightSamples), dropped: measured.dropped,
        mix: soundMeter(measured, sampleRate),
        buses: Object.fromEntries([...measured.groupStems].map(([name, track]) => [name, { ...mixedBusStats(track, measured.busLevels[name], sampleRate),
          truePeak: soundMeter(track, sampleRate).truePeak }])) };
      metrics.truePeak = runtime.audioMetrics.mix.truePeak;
    }
    if (runtime && current.timeline.captions?.some(({ voiceCue }) => voiceCue)) runtime.captionTimings = current.timeline.captions;
    if (score && runtime && hasAudio) {
      const name = `${layout.name}.score.json`;
      runtime.scoreFile = name;
      const alignment = scoreAlignment(score, sampleRate, current.samples.length, measured?.stems);
      media.files.push({ name, bytes: new TextEncoder().encode(JSON.stringify({ version: 1, ...score, alignment, ...(layout.oggAudio && { ogg: layout.oggAudio }) }, null, 2)) });
    }
    if (current.timeline?.actor && channels !== 'audio') {
      layout.actor = `${layout.name}.actor.json`;
      runtime.actorFile = layout.actor;
      media.files.push({ name: layout.actor, bytes: new TextEncoder().encode(JSON.stringify({ version: 1, ...current.timeline.actor }, null, 2)) });
    }
    const outputPath = (file) => projectFiles.outputPath(file) ?? file;
    const identity = await buildIdentity(controller.signal);
    let fingerprint;
    let name = outputNameInFolder(`${layout.name}.zip`, outputDir, current.effect.name);
    let checkpoint;
    if (incremental || resumeFrames) {
      fingerprint = await buildFingerprint({ ...identity, source: current.source, sourcePath: trace.source, profile, runtime, layout, channels,
        includeStems, includeGroupStems, wavFormat, oggEncoder }, [...media.files, ...(cast?.dependencies ?? []), ...(includeSources ? traceFiles : [])]);
      if (resumeFrames) checkpoint = frameCheckpoint(fingerprint, controller.signal);
    }
    if (incremental) {
      name = outputNameInFolder(`${layout.name}--${fingerprint.slice(0, 20)}.zip`, outputDir, current.effect.name);
      if (await projectFiles.hasBuild(name, fingerprint, controller.signal)) return { output: outputPath(name), cached: true,
        ...(explainCache && { cacheReason: 'verified-fingerprint' }) };
      media.files.push({ name: 'gspec-build.json', bytes: new TextEncoder().encode(JSON.stringify({ version: 1, fingerprint })) });
    }
    if (hasAudio && current.timeline && (includeStems || includeGroupStems)) {
      const { stems, groupStems } = measured ?? mixTimelineChannels(current.timeline, sampleRate, current.audioAssets, { includeStems, includeGroupStems });
      for (const [directory, tracks] of [['stems', includeStems ? stems : null], ['groups', includeGroupStems ? groupStems : null]]) {
        for (const [name, { left, right }] of tracks ?? []) media.files.push({
          name: `audio/${directory}/${name}.wav`, bytes: new Uint8Array(encodeWav(left, sampleRate, right, wavFormat, loopMetadata?.loop)),
        });
      }
    }
    if (oggEncoder) media.files.push({ name: layout.oggAudio, bytes: await encodeVorbis(encodeWav(current.samples, sampleRate, current.rightSamples), controller.signal) });
    const archive = await exportEffect(layout, draw, {
      audio: hasAudio ? encodeWav(current.samples, sampleRate, current.rightSamples, wavFormat, loopMetadata?.loop) : undefined,
      runtime,
      channels,
      timeline: current.timeline,
      files: [...media.files, ...traceFiles],
      signal: controller.signal,
      identity,
      checkpoint,
      measureFrame,
      progress: (completed, total) => { output.value = `렌더링 ${completed} / ${total}`; },
    });
    try {
      if (!await projectFiles.saveBundle(name, archive, controller.signal, keepExisting)) download(archive, 'application/zip', name.split('/').at(-1));
    } catch (error) {
      if (!fingerprint || error.status !== 412) throw error;
      if (await projectFiles.hasBuild(name, fingerprint, controller.signal)) {
        return { output: outputPath(name), cached: true, ...(explainCache && { cacheReason: 'verified-concurrent-build' }) };
      }
      await projectFiles.saveBundle(name, archive, controller.signal, false);
      return { output: outputPath(name), cached: false, ...(explainCache && { cacheReason: 'rebuilt-invalid-cache' }) };
    }
    if (metrics) {
      metrics.outputBytes = archive.size;
      metrics.estimatedBytes = renderBufferBytes(layout, channels) +
        (current.samples?.byteLength ?? 0) + (current.rightSamples?.byteLength ?? 0);
      if (performance.memory) metrics.jsHeapBytes = Math.max(metrics.jsHeapBytes ?? 0, performance.memory.usedJSHeapSize);
      if (channels !== 'audio') metrics.timing = frameTimingReport(layout);
    }
    return { output: outputPath(name), ...(fingerprint && { cached: false }), ...(metrics && { metrics }),
      ...(explainCache && { cacheReason: fingerprint ? 'no-verified-archive-for-fingerprint' : 'incremental-disabled' }) };
  } finally {
    cast?.close();
    exportJob = undefined;
    for (const image of retiredSprites.splice(0)) image.close();
    button.disabled = false;
  }
}

async function compareExportFrame() {
  if (!valid || !timeline || preparingSprites || preparingAudio) return;
  const status = get('preview-export-check');
  const button = get('compare-export-frame');
  button.disabled = true;
  status.value = '';
  let cast;
  try {
    const plan = timeline;
    updateExportCast();
    const settings = exportLayout();
    const { width, height, fps, alphaThreshold, matte } = settings;
    const selected = settings.frames.findLast(({ timeMs }) => timeMs <= position * 1000) ?? settings.frames[0];
    const layout = layoutFrames({ name: 'frame-check', width, height, fps, duration, mode: 'frames', frameTimesMs: [0], alphaThreshold, matte });
    layout.frames[0].timeMs = selected.timeMs;
    const makeCanvas = () => Object.assign(document.createElement('canvas'), { width, height });
    const preview = makeCanvas();
    drawPreview(preview, plan, selected.timeMs / 1000);
    const options = get('export-form').elements;
    const spriteSnapshot = new Map(spriteAssets);
    const bakeCamera = options.bakeCamera.checked;
    const previewAudio = samples?.length && options.channels.value !== 'visual' ? audioOnsets(samples, rightSamples, sampleRate) : [];
    const audio = previewAudio.length ? encodeWav(samples, sampleRate, rightSamples, options.wavFormat.value) : undefined;
    const scene = previewScene;
    const members = plan.demoScenes?.find(({ name }) => name === settings.selection?.sceneCast)?.cast;
    if (members) {
      cast = await prepareDemoCast(members, async (path) => (await sprites.load(path)).data, new AbortController().signal);
      if (timeline !== plan) return;
    }
    const files = await effectFiles(layout, (canvas, seconds) => {
      const drawCast = cast && ((context) => paintDemoCast(context, members, cast.assets, demoCastPositions(plan, scene, seconds * 1000)));
      drawCueEffects(canvas, plan, seconds * 1000, { transparent: true, bakeCamera, sprites: spriteSnapshot, drawCast });
    }, { audio });
    if (timeline !== plan) return;
    const png = files.find(({ name }) => name === 'frame-check.png');
    const bitmap = await createImageBitmap(new Blob([png.bytes], { type: 'image/png' }));
    const decoded = makeCanvas().getContext('2d');
    decoded.drawImage(bitmap, 0, 0);
    bitmap.close();
    const delta = new Uint8ClampedArray(width * height * 4);
    const left = preview.getContext('2d').getImageData(0, 0, width, height).data;
    const right = decoded.getImageData(0, 0, width, height).data;
    const report = comparePixels(left, right, delta, 2);
    const edge = alphaEdgeReport(left, right);
    const wave = files.find(({ name }) => name === 'frame-check.wav');
    let audioResult = '';
    if (wave) {
      const { samples: mono, left, right, rate } = decodePCM16Wav(wave.bytes.buffer);
      const exported = audioOnsets(left ?? mono, right, rate);
      const differences = previewAudio.flatMap((time, index) => exported[index] === undefined ? [] : [Math.abs(time - exported[index])]);
      audioResult = ` · 오디오 어택 ${previewAudio.length} → ${exported.length}개` +
        (differences.length ? ` · 최대 오프셋 ${Math.max(...differences).toFixed(3)}ms` : '');
    }
    status.value = `${selected.timeMs}ms · 픽셀 ${report.changed.toLocaleString()} / ${report.count.toLocaleString()} 변경` +
      ` · 밝은/어두운 경계 Δ${edge.haloLight}/${edge.haloDark}${audioResult}`;
  } catch (error) { status.value = error.message; }
  finally { cast?.close(); button.disabled = false; }
}

async function runExport(event) {
  event.preventDefault();
  if (get('export-run').disabled) return;
  const status = get('export-status');
  try {
    const controls = event.currentTarget.elements;
    const { output } = await exportCurrent({ includeStems: controls.stems.checked, includeGroupStems: controls.groupStems.checked,
      resumeFrames: controls.resumeFrames.checked });
    status.value = `내보내기 완료 · ${output}`;
  } catch (error) {
    status.value = error.name === 'AbortError' ? '내보내기가 취소되었습니다.' : error.message;
  }
}

async function sourceOperation(job) {
  const text = source.value;
  const isPack = isPackDocument(text);
  const read = (path) => componentSources.get(path);
  if (job.operation === 'lint') {
    if (!isPack && (effect.markerOrders?.length || effect.keyframes?.some(({ formula }) => formula) || effect.cues?.some(({ enabled }) => enabled))) {
      const report = reviewRecipe(effect, job.file);
      if (report.diagnostics.length) {
        const finding = report.diagnostics[0];
        const message = `${finding.path} · ${finding.preset} · ${finding.message} · ${JSON.stringify(finding.inputs)}`;
        return { error: message, diagnostic: { message, line: finding.line, column: finding.column } };
      }
    }
    return {};
  }
  if (job.operation === 'migrate') {
    const after = isPack ? formatPackSource(formatPackBlocks(text)) : formatEffectBlocks(text);
    if (isPack) parsePack(after, read);
    else editorSpec(after);
    return { inspection: { file: job.file, changed: after !== text, before: text, after } };
  }
  if (job.operation === 'fmt') {
    const formatted = isPack ? formatPackSource(formatPackBlocks(text)) : formatEffectBlocks(text);
    if (isPack) parsePack(formatted, read);
    else editorSpec(formatted);
    if (job.checkSource) return { formatChanged: formatted !== text };
    if (job.writeSource && formatted !== text) await projectFiles.writeFormatted(formatted);
    return { formatted: projectFiles.encodedSource(formatted) };
  }
  if (job.operation !== 'inspect') throw new RangeError('Unsupported source operation.');
  if (isPack) {
    const pack = parsePack(text, read);
    const trace = buildTrace(text, job.file, pack, read, {});
    return { inspection: { kind: 'pack', name: pack.name, items: catalogItems(pack), dependencies: [...trace.sources.keys()].slice(1), media: trace.media } };
  }
  const active = editorSpec(text);
  const trace = buildTrace(text, job.file, undefined, read, {}, { effect: active });
  const review = active.timeline ? reviewRecipe(active, job.file) : { schema: recipeSchema(active) };
  return { inspection: { kind: 'effect', name: active.name, timeline: active.timeline, inputs: active.inputs, presets: active.presets, review,
    cues: active.cues?.map(({ name, line, visual, audio, lineage, fieldOrigins }) => ({ name, line, visual, audio, lineage, fieldOrigins })),
    markers: timeline?.markers, dependencies: [...trace.sources.keys()].slice(1), media: trace.media } };
}

if (batchMode) window.gspecExportJob = async (job) => {
  if (job?.levels == null) return exportBatchJob(job);
  try {
    return await exportLevelJobs(job, { exportOne: exportBatchJob, effectName: () => effect.name,
      outputPath: (name) => projectFiles.outputPath(name) ?? name,
      save: async (name, bytes) => {
        if (!await projectFiles.saveBundle(name, bytes)) throw new Error('Level manifests need an open project.');
      } });
  } catch (error) {
    return { error: error.message };
  }
};

async function exportBatchJob(job) {
  await batchStartup;
  const results = [];
  try {
    audioAssets.clear();
    for (const [path, asset] of spriteAssets) if (path.startsWith('sprites/')) {
      for (const image of asset.images) image.close();
      spriteAssets.delete(path);
    }
    if (!job?.file || !await projectFiles.openProjectFile(job.file)) {
      const spelling = typeof job?.file === 'string' && projectFiles.fileSpelling(job.file);
      throw new Error(spelling && spelling !== job.file ? 'Project path casing differs: ' + job.file + ' → ' + spelling : 'Project file not found.');
    }
    if (!valid) {
      const error = get('status-text').textContent;
      if (diagnostic) return { error, diagnostic: { message: diagnostic.message,
        line: diagnostic.line, column: diagnostic.column, endColumn: diagnosticEndColumn(source.value, diagnostic) } };
      throw new Error(error);
    }
    if (sourceCommandMode) return await sourceOperation(job);
    if (job.sceneCast != null && (typeof job.sceneCast !== 'string' || !job.sceneCast || job.channels === 'audio' || job.outfits === true)) {
      throw new TypeError('sceneCast requires a named scene and a visual effect export.');
    }
    if (isPackDocument(source.value)) {
      if (job.sceneCast != null) throw new TypeError('sceneCast requires an effect document.');
      if ([Boolean(job.asset), Boolean(job.sequence), Boolean(job.atlas), Boolean(job.skin), Boolean(job.shaderMaterial), Boolean(job.tileset),
        Boolean(job.environment), Boolean(job.gameKit), job.bundle === true].filter(Boolean).length > 1) {
        throw new RangeError('Select one pack asset, sequence, atlas, material, tileset, environment, game kit, UI skin, or bundle.');
      }
      const pack = parsePack(source.value, (path) => componentSources.get(path));
      const selection = job.asset ? { type: 'asset', name: job.asset }
        : job.sequence ? { type: 'sequence', name: job.sequence } : job.atlas ? { type: 'atlas', name: job.atlas }
          : job.skin ? { type: 'skin', name: job.skin } : job.shaderMaterial ? { type: 'material', name: job.shaderMaterial }
            : job.tileset ? { type: 'tileset', name: job.tileset }
              : job.environment ? { type: 'environment', name: job.environment }
                : job.gameKit ? { type: 'gamekit', name: job.gameKit } : { type: 'bundle' };
      return await savePackExport(pack, selection, {
        scene: { width: 360, height: 200, origin: { x: 84, y: 122 }, impact: { x: 192, y: 105 }, ...job.scene },
        event: job.event, signals: job.signals, inputs: job.inputs, preset: job.preset,
        materialTimeMs: job.materialTimeMs, materialDissolve: job.materialDissolve, materialBackground: job.materialBackground,
        environmentTarget: job.environment, environmentTimeMs: job.environmentTimeMs, environmentPan: job.environmentPan,
        environmentPhase: job.environmentPhase, environmentLighting: job.environmentLighting,
      }, {}, { width: job.width, height: job.height, fps: job.fps, wavFormat: job.wavFormat, stems: job.stems, texture: job.texture,
        incremental: job.incremental === true, bakeCamera: job.bakeCamera, keepExisting: true, profile: job.profile, outputDir: job.outputDir,
        buildSource: job.file, includeSources: job.includeSources === true, explainCache: job.explainCache === true,
        textureFormat: job.textureFormat, textureQuality: job.textureQuality, measure: job.measure === true });
    }
    const preset = job.preset === undefined ? undefined : namedPreset(effect, job.preset);
    const variant = job.variant ?? preset?.variant ?? 'base';
    if (variant !== 'base' && !effect.variants?.some(({ name }) => name === variant)) throw new Error(`Unknown variant: ${variant}`);
    const material = job.material ?? '';
    if (material && !materials.includes(material)) throw new Error(`Unknown material: ${material}`);
    previewMaterial = material;
    previewEvent = job.trigger ?? '';
    gameEvent = job.event ?? undefined;
    if (job.inputs != null && (typeof job.inputs !== 'object' || Array.isArray(job.inputs))) throw new TypeError('Job inputs must be an object.');
    inputValues = { ...preset?.inputs };
    for (const [name, value] of Object.entries(job.inputs ?? {})) {
      const input = (effect.inputs ?? {})[name];
      if (!Object.hasOwn(effect.inputs ?? {}, name)) throw new Error(`Unknown parameter: ${name}`);
      inputValues[name] = readInputValue(input, value, true);
    }
    selectVariant(variant, preset?.name);
    if (job.trigger && previewEvent !== job.trigger) throw new Error(`Unknown trigger: ${job.trigger}`);
    const deadline = performance.now() + 20000;
    while ((preparingSprites || preparingAudio) && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
    if (get('export-assets').disabled || sampleNotice) throw new Error(sampleNotice || get('sprite-errors').value || 'Effect media is unavailable.');
    if (job.outfits === true) {
      const { filename, bytes } = await makeOutfitAtlas(job);
      const name = outputNameInFolder(filename, job.outputDir, effect.name);
      await projectFiles.saveBundle(name, bytes, undefined, true);
      return { output: projectFiles.outputPath(name) ?? name };
    }
    const controls = get('export-form').elements;
    controls.fps.value = job.fps ?? 30;
    controls.mode.value = job.mode ?? 'sheet';
    controls.channels.value = job.channels ?? 'both';
    controls.renderProfile.value = job.renderProfile ?? 'authored';
    const sceneCast = updateExportCast();
    sceneCast.value = job.sceneCast ?? '';
    if (job.sceneCast != null && sceneCast.value !== job.sceneCast) throw new Error(`Unknown scene cast: ${job.sceneCast}`);
    controls.pivotX.value = job.pivot?.x ?? '';
    controls.pivotY.value = job.pivot?.y ?? '';
    controls.trim.checked = job.trim === true;
    controls.measure.checked = job.measure === true;
    controls.bakeCamera.checked = job.bakeCamera === true;
    controls.clipTiming.checked = job.clipTiming !== false;
    controls.padding.value = job.padding ?? 0;
    controls.alphaThreshold.value = job.alphaThreshold ?? 0;
    controls.matte.value = job.matte ?? '';
    if (job.frameTimesMs != null && (!Array.isArray(job.frameTimesMs) || !job.frameTimesMs.length ||
        job.frameTimesMs.some((time) => !Number.isFinite(time)))) throw new TypeError('frameTimesMs must be an array of times.');
    controls.frameTimesMs.value = job.frameTimesMs?.join(',') ?? '';
    controls.wavFormat.value = job.wavFormat ?? 'pcm16';
    controls.vorbis.checked = job.vorbis === true;
    const sizes = job.resolutions ?? [{ width: job.width ?? 360, height: job.height ?? 200 }];
    if (!Array.isArray(sizes) || sizes.length < 1 || sizes.length > 8) throw new RangeError('Specify 1–8 export resolutions.');
    const unique = new Set();
    for (const { width, height } of sizes) {
      if (![width, height].every((value) => Number.isInteger(value) && value >= 16 && value <= 2048)) {
        throw new RangeError('Output dimensions must be integers from 16 to 2048.');
      }
      unique.add(`${width}x${height}`);
    }
    for (const { width, height } of sizes) {
      const resolution = `${width}x${height}`;
      if (!unique.delete(resolution)) continue;
      controls.width.value = width;
      controls.height.value = height;
      results.push(await exportCurrent({ includeStems: job.stems === true, includeGroupStems: job.groupStems === true, keepExisting: true,
        incremental: job.incremental === true, resumeFrames: job.resumeFrames === true, explainCache: job.explainCache === true, suffix: job.resolutions ? resolution : '',
        profile: job.profile, outputDir: job.outputDir, buildSource: job.file, includeSources: job.includeSources === true }));
    }
    return job.resolutions ? { out: results } : results[0];
  } catch (error) {
    return { error: error.message, ...(results.length && { out: results }) };
  }
}

source.addEventListener('input', () => {
  editHistory.record(source.value);
  compile();
  refreshOutline();
});
function formatSource({ selected = false } = {}) {
  if (!valid) return false;
  try {
    const pack = isPackDocument(source.value);
    const formatted = selected ? formatEffectSelection(source.value, source.selectionStart, source.selectionEnd)
      : pack ? formatPackSource(formatPackBlocks(source.value)) : formatEffectBlocks(source.value);
    if (formatted !== source.value) {
      if (pack) parsePack(formatted, (path) => componentSources.get(path));
      else editorSpec(formatted);
      source.value = formatted;
      source.dispatchEvent(new Event('input'));
    }
    return true;
  } catch (error) {
    status.value = error.message;
    return false;
  }
}
get('format-source').addEventListener('click', () => formatSource());
get('format-selected-source').addEventListener('click', () => formatSource({ selected: true }));
get('apply-source-fix').addEventListener('click', () => {
  const correction = sourceFix(source.value, diagnostic);
  if (!correction) return;
  const text = source.value.slice(0, correction.start) + correction.after + source.value.slice(correction.end);
  source.value = text;
  source.setSelectionRange(correction.start, correction.start + correction.after.length);
  source.dispatchEvent(new Event('input'));
});
const recipeReview = get('recipe-review');
const recipeExpanded = get('recipe-expanded');
const recipeReport = get('recipe-report');
const recipeAliases = get('recipe-alias');
const readRecipePart = (path) => componentSources.get(path);
function updateRecipeReview() {
  if (!recipeReview.open) return;
  const usable = valid && timeline && !isPackDocument(source.value);
  get('recipe-expand').disabled = !usable;
  get('recipe-check').disabled = !usable;
  get('recipe-schema').disabled = !usable;
  if (!usable) return;
  const before = recipeAliases.elements.previous.value;
  const imports = componentImports(source.value);
  recipeAliases.hidden = !imports.length;
  recipeAliases.elements.previous.replaceChildren(...imports.map(({ alias }) => new Option(alias)));
  if (imports.some(({ alias }) => alias === before)) recipeAliases.elements.previous.value = before;
  if (!recipeExpanded.hidden) recipeExpanded.textContent = expandedSource(source.value, readRecipePart);
}
recipeReview.addEventListener('toggle', updateRecipeReview);
get('recipe-expand').addEventListener('click', (event) => {
  recipeExpanded.hidden = !recipeExpanded.hidden;
  event.currentTarget.setAttribute('aria-pressed', String(!recipeExpanded.hidden));
  try { updateRecipeReview(); }
  catch (error) { recipeReport.value = error.message; }
});
get('recipe-check').addEventListener('click', () => {
  if (!valid || !timeline) return;
  const details = get('recipe-details');
  details.replaceChildren();
  const add = (text) => {
    const item = document.createElement('li');
    item.textContent = text;
    details.append(item);
  };
  try {
    const audit = reviewRecipe(effect, projectFiles.documentKey());
    const flat = parseSpec(expandedSource(source.value, readRecipePart));
    const compare = compareRecipes(effect, flat, { scene: previewScene, inputs: inputValues, variant: activeVariant,
      spriteClips: spriteClipMap(spriteAssets), assets: audioAssets });
    recipeReport.value = `프리셋 ${audit.checkedPresets}개 · 한계값 ${audit.checkedBounds}개 · 이벤트 ${compare.events ? '일치' : '차이'} · 프레임 ${compare.frames ? '일치' : '차이'} · 오디오 ${compare.audio ? '일치' : '차이'}`;
    for (const finding of audit.diagnostics) add(`${finding.path} · ${finding.line ?? ''}행 · ${finding.preset} · ${finding.message} · ${JSON.stringify(finding.inputs)}`);
    for (const cue of effect.cues ?? []) for (const [key, origin] of Object.entries(cue.fieldOrigins ?? {})) {
      add(`${cue.name}.${key} · ${origin.group} 기본값 · ${origin.line}행`);
    }
  } catch (error) { recipeReport.value = error.message; }
});
get('recipe-schema').addEventListener('click', () => {
  if (valid && timeline) download(JSON.stringify(recipeSchema(effect), null, 2), 'application/json', `${effect.name}.schema.json`);
});
recipeAliases.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!valid) return;
  const { previous, replacement } = recipeAliases.elements;
  try {
    const changed = renameComponentAlias(source.value, previous.value, replacement.value);
    editorSpec(changed);
    applyEffectEdit(changed);
    recipeReport.value = `별칭 ${replacement.value} 적용`;
    updateRecipeReview();
  } catch (error) { recipeReport.value = error.message; }
});
get('format-on-save').addEventListener('change', ({ currentTarget }) => {
  if (!preferences) return;
  preferences.panels.formatOnSave = currentTarget.checked;
  schedulePreferences();
});
get('add-pack-version').addEventListener('click', () => {
  const change = packVersionPreview(source.value);
  if (!valid || !isPackDocument(source.value) || !change) return;
  source.value = change.source;
  source.dispatchEvent(new Event('input'));
});
for (const event of ['keyup', 'click', 'select', 'focus']) source.addEventListener(event, updatePackHelp);
get('parameter-details').addEventListener('toggle', showParameterTrace);
get('save-expanded-source').addEventListener('click', () => {
  if (valid && !isPackDocument(source.value)) download(formatEffectBlocks(expandedSource(source.value, (path) => componentSources.get(path))),
    'text/plain', `${effect.name}.expanded.gspec`);
});
function compareExtractedCues(sourceText, names, componentText) {
  const spriteClips = spriteClipMap(spriteAssets);
  const current = planTimeline(parseSpec(isolateCues(sourceText, names)), previewScene, {}, { spriteClips });
  const reusable = planTimeline(parseSpec(componentText), previewScene, {}, { spriteClips });
  if (!current.events.length || !reusable.events.length) return '현재 장면에서 비교할 이벤트가 없습니다.';
  const shift = current.events[0].time - reusable.events[0].time;
  const signature = ({ name, visual, audio, time, lifetime }, offset = 0) =>
    JSON.stringify([name, visual, audio, Math.round((time + offset) * 1000), lifetime]);
  const scheduleMatches = current.events.length === reusable.events.length &&
    current.events.every((event, index) => signature(event) === signature(reusable.events[index], shift));
  const canvas = document.createElement('canvas');
  canvas.width = 180;
  canvas.height = 100;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const read = (plan, time) => {
    drawCueEffects(canvas, plan, time, { sprites: spriteAssets, transparent: true, shake: false });
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const moments = [...new Set(current.events.slice(0, 8)
    .map(({ time, lifetime }) => time + Math.min(lifetime * 0.37, 90)))];
  let matchingFrames = 0;
  for (const at of moments) {
    const before = read(current, at);
    const after = read(reusable, at - shift);
    if (before.every((value, index) => value === after[index])) matchingFrames++;
  }
  return `이벤트 ${scheduleMatches ? '일치' : '차이 있음'} · 프레임 ${matchingFrames}/${moments.length} 일치`;
}

for (const [id, copy] of [['copy-linked-cues', true], ['extract-component', false]]) {
  get(id).addEventListener('click', async () => {
    const status = get('cue-copy-status');
    try {
      const names = [...cueSelection].map((index) => effect.cues[index]?.name).filter(Boolean);
      const full = expandedSource(source.value, (path) => componentSources.get(path));
      const text = copy ? isolateCues(full, names) : extractComponent(full, names, get('extract-phase').value);
      if (copy && navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(text); status.value = '연결된 코드 복사됨'; return; }
        catch { /* Download the same source if the clipboard is unavailable. */ }
      }
      const report = copy ? '' : ` · ${compareExtractedCues(full, names, text)}`;
      download(text, 'text/plain', `${effect.name}-${copy ? 'selection' : 'component'}.gspec`);
      status.value = '저장됨' + report;
    } catch (error) { status.value = error.message; }
  });
}
for (const [id, action] of [['undo-source', 'undo'], ['redo-source', 'redo']]) {
  get(id).addEventListener('click', () => {
    const text = editHistory[action]();
    if (text === undefined) return;
    const caret = source.selectionStart;
    source.value = text;
    source.setSelectionRange(Math.min(caret, text.length), Math.min(caret, text.length));
    source.dispatchEvent(new Event('input'));
  });
}
get('motion-marker-name').addEventListener('change', showMarkerTime);
get('edit-motion-marker').addEventListener('submit', (event) => {
  event.preventDefault();
  const marker = effect?.markers?.find(({ name }) => name === get('motion-marker-name').value);
  if (get('motion-marker-time').disabled) return;
  const time = get('motion-marker-time').valueAsNumber;
  if (!valid || !marker || !Number.isFinite(time)) return;
  const next = writeStatementSetting(source.value, marker.line, 'at', `${time}ms`);
  try {
    editorSpec(next);
    source.value = next;
    source.dispatchEvent(new Event('input'));
    seekTime(time / 1000, false);
    get('motion-marker-status').value = `${marker.name} · ${time}ms 적용`;
  } catch (error) {
    get('motion-marker-status').value = error.message;
  }
});
function showCameraTime() {
  const key = timeline?.cameraTrack?.find(({ sourceIndex }) => sourceIndex !== undefined && sourceIndex === selectedCameraIndex);
  if (!key) return;
  const authored = effect.cameraKeys[selectedCameraIndex];
  const label = `키 ${selectedCameraIndex + 1}`;
  get('camera-key-name').value = authored.sync ? `${label} · ${authored.sync}` : label;
  const input = get('edit-camera-time').elements.time;
  input.max = String(timeline.duration);
  input.value = key.time;
}
get('edit-camera-time').addEventListener('submit', (event) => {
  event.preventDefault();
  const key = effect?.cameraKeys?.[selectedCameraIndex];
  const time = event.currentTarget.elements.time.valueAsNumber;
  if (!valid || !key || !Number.isFinite(time)) return;
  const marker = key.sync && timeline.markers?.find(({ name }) => name === key.sync.slice(1));
  const value = marker ? Math.round((time - marker.timeMs) * 1e6) / 1e6 : time;
  const next = writeStatementSetting(source.value, key.line, marker ? 'offset' : 'at', `${value}ms`);
  const status = get('camera-time-status');
  try {
    editorSpec(next);
    source.value = next;
    source.dispatchEvent(new Event('input'));
    seekTime(time / 1000, false);
    status.value = `${time}ms 적용`;
  } catch (error) {
    status.value = error.message;
  }
});
get('edit-cue-time').addEventListener('submit', (event) => {
  event.preventDefault();
  const { action, delta } = event.currentTarget.elements;
  if (!valid || activeVariant !== 'base' || !Number.isFinite(delta.valueAsNumber)) return;
  const cues = [...cueSelection].map((index) => effect.cues[index]);
  editCueTime(cues, action.value, delta.valueAsNumber);
});

get('move-cues-to-playhead').addEventListener('click', () => {
  if (!valid || !timeline || activeVariant !== 'base') return;
  const rows = [...cueSelection].map((index) => effect.cues[index]);
  const first = timeline.events.find(({ id }) => cueSelection.has(Number(id.split(':', 1)[0])));
  if (!first || !rows.length || rows.some((row) => !row || row.component || row.onState || row.onPhase || row.field)) {
    get('cue-time-status').value = '현재 타임라인에서 실행되는 직접 작성 큐를 선택하세요.';
    return;
  }
  const target = Math.min(timeline.duration - 0.001, position * 1000);
  if (editCueTime(rows, 'at', target - first.time)) seekTime(target / 1000, false);
});

function dragCueKey(key, start, delta, index) {
  if (!valid || !timeline || activeVariant !== 'base') return;
  const moved = snapTimelineTime((start + key.at + delta) / 1000) * 1000;
  const at = Math.round(Math.max(0, Math.min(timeline.duration - start, moved - start)) * 1000) / 1000;
  const status = get('cue-time-status');
  try {
    const text = writeStatementSetting(source.value, key.line, 'at', at + 'ms');
    editorSpec(text);
    if (text !== source.value) {
      source.value = text;
      source.dispatchEvent(new Event('input'));
    }
    if (!cueSelection.has(index)) selectCue(index);
    seekTime((start + at) / 1000, false);
  } catch (error) {
    get('timeline-edit').open = true;
    status.value = error.message;
  }
}

function dragCueTime(index, key, delta, time) {
  if (!valid || !timeline || activeVariant !== 'base') return;
  const rows = cueSelection.has(index) ? [...cueSelection].map((selected) => effect.cues[selected]) : [effect.cues[index]];
  if (rows.some((row) => !row || row.onState || row.onPhase || row.field || row.component)) return;
  const landing = Math.min(timeline.duration, Math.max(0, time + delta));
  const snapped = snapTimelineTime(landing / 1000) * 1000;
  get('timeline-edit').open = true;
  if (editCueTime(rows, key, snapped - time)) seekTime(snapped / 1000, false);
}

function editCueTime(cues, key, deltaMs) {
  const result = get('cue-time-status');
  try {
    const text = key === 'marker' ? moveSharedMarkers(source.value, effect, cues, deltaMs)
      : editSelectedCues(source.value, cues, effectField(key), deltaMs, { relative: true });
    editorSpec(text);
    source.value = text;
    source.dispatchEvent(new Event('input'));
    result.value = `${cues.length}개 큐에 적용`;
    return true;
  } catch (error) {
    result.value = error.message;
    return false;
  }
}
const batchCueFields = cueFields().filter(({ key }) => ['size', 'opacity', 'spread', 'gain', 'count', 'every', 'offsetX', 'offsetY', 'delay', 'lifetime'].includes(key));
get('edit-cue-values').elements.field.replaceChildren(...batchCueFields.map(({ key, unit }) => new Option(`${key}${unit ? ` (${unit})` : ''}`, key)));
get('edit-cue-values').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!valid || activeVariant !== 'base' || cueSelection.size < 2) return;
  const { field, value, mode } = event.currentTarget.elements;
  const status = get('cue-values-status');
  const rows = [...cueSelection].map((index) => effect.cues[index]);
  try {
    const updated = editSelectedCues(source.value, rows, batchCueFields.find(({ key }) => key === field.value), value.valueAsNumber,
      { relative: mode.value === 'relative', ratio: mode.value === 'ratio' });
    editorSpec(updated);
    source.value = updated;
    source.dispatchEvent(new Event('input'));
    status.value = `${rows.length}개 레이어에 적용`;
  } catch (error) {
    status.value = error.message;
  }
});
get('retime-cues').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!valid || activeVariant !== 'base') return;
  const rows = [...cueSelection].map((index) => effect.cues[index]);
  const status = get('cue-time-status');
  try {
    const { factor, markers } = event.currentTarget.elements;
    const sync = markers.checked ? new Set(rows.map((row) => row.sync)) : new Set();
    if (sync.has(effect.flight?.land) && effect.flight?.land) throw new RangeError('착탄 마커는 투사체 비행 설정으로 이동합니다.');
    const linked = effect.markers.filter(({ name }) => sync.has('@' + name));
    const updated = retimeCues(source.value, rows, factor.valueAsNumber, position * 1000, timeline.duration, { markers: linked });
    editorSpec(updated);
    source.value = updated;
    source.dispatchEvent(new Event('input'));
    status.value = `${rows.length}개 레이어에 적용`;
  } catch (error) {
    status.value = error.message;
  }
});
get('split-layer').addEventListener('click', () => {
  const selected = effect?.cues?.[selectedCue];
  const cursor = position * 1000;
  const belongsToCue = ({ id }) => id.startsWith(`${selectedCue}:`);
  const event = selected?.onState || selected?.onPhase
    ? timeline?.events.findLast((item) => belongsToCue(item) && item.time <= cursor && cursor < (item.stateEnd ?? Infinity))
    : timeline?.events.find(belongsToCue);
  if (!valid || !selected?.name || !event || cueSelection.size !== 1 || activeVariant !== 'base') return;
  const time = Math.round((position * 1000 - event.time) * 1000) / 1000;
  const segments = (effect.segments ?? []).filter(({ cue }) => cue === selected.name);
  const current = segments.length ? segments.find(({ at, length }) => time - at >= 1 && at + length - time >= 1)
    : { at: 0, length: event.activeFor, active: true };
  const status = get('cue-time-status');
  if (!current || time - current.at < 1 || current.at + current.length - time < 1) {
    status.value = '큐 구간의 안쪽에서 위치를 선택하세요.';
    return;
  }
  const duration = (value) => `${Math.round(value * 1000) / 1000}ms`;
  const segment = (at, length) => `segment cue=${selected.name} at=${duration(at)} length=${duration(length)} active=${current.active}`;
  let updated = current.line ? writeStatementSetting(source.value, current.line, 'length', duration(time - current.at))
    : insertStatement(source.value, segment(current.at, time - current.at));
  updated = insertStatement(updated, segment(time, current.at + current.length - time));
  try {
    editorSpec(updated);
    source.value = updated;
    source.dispatchEvent(new Event('input'));
    status.value = `${time}ms에서 구간 분리`;
  } catch (error) {
    status.value = error.message;
  }
});
get('edit-bus').elements.group.addEventListener('change', showMixer);
get('audio-buses').addEventListener('toggle', scheduleBusMeters);
get('edit-bus').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!valid || !timeline) return;
  const { group, gain, mute } = event.currentTarget.elements;
  const current = effect.buses?.find(({ audioGroup }) => group.value === audioGroup);
  if (current) {
    const adjusted = writeStatementSetting(source.value, current.line, 'gain', `${gain.value}%`);
    source.value = writeStatementSetting(adjusted, current.line, 'mute', String(mute.checked));
  } else {
    source.value = insertStatement(source.value, `bus audioGroup=${group.value} gain=${gain.value}% mute=${mute.checked}`);
  }
  source.dispatchEvent(new Event('input'));
  get('bus-status').value = '그룹 믹스 적용';
});
get('solo-group').addEventListener('click', () => {
  const group = get('edit-bus').elements.group.value;
  stopPlayback();
  soloCue = undefined;
  soloGroup = soloGroup === group ? undefined : group;
  updateAudition();
  showMixer();
  showCueProperties();
  drawWaveform();
  render();
});
get('game-event-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!timeline || !valid) return;
  const output = get('game-event-status');
  try {
    const input = get('game-event-input').value.trim();
    const next = input ? JSON.parse(input) : undefined;
    sceneFromGameEvent(next);
    gameEvent = next;
    previewPlacement = undefined;
    refreshPreview();
    output.value = gameEvent ? '게임 이벤트 적용' : '샘플 입력 복원';
  } catch (error) {
    output.value = error.message;
  }
});

const hostInput = get('host-recording');
let hostCasts = [];
hostInput.elements.recording.addEventListener('change', async (event) => {
  const output = hostInput.querySelector('output');
  const file = event.target.files[0];
  hostCasts = [];
  hostInput.elements.cast.replaceChildren();
  hostInput.elements.apply.disabled = true;
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new RangeError('2 MB 이하의 호스트 기록을 선택하세요.');
    const casts = readHostRecording(JSON.parse(await file.text()));
    if (event.target.files[0] !== file) return;
    hostCasts = casts;
    hostInput.elements.cast.replaceChildren(...casts.map(({ id, player, startMs }, index) =>
      new Option(`${player} · ${id} · ${startMs}ms`, String(index))));
    hostInput.elements.apply.disabled = false;
    output.value = `${casts.length}개 시전 기록 · px / ms`;
  } catch (error) {
    if (event.target.files[0] === file) output.value = error.message;
  }
});
hostInput.addEventListener('submit', (event) => {
  event.preventDefault();
  const cast = hostCasts[Number(hostInput.elements.cast.value)];
  if (!cast || !valid || !timeline) return;
  const output = hostInput.querySelector('output');
  const previous = { gameEvent, previewPlacement };
  try {
    gameEvent = cast.event;
    previewPlacement = undefined;
    refreshPreview();
    get('game-event-input').value = JSON.stringify(gameEvent, null, 2);
    seekTime(0, false);
    output.value = `${cast.player} · ${cast.startMs}ms 기록 적용`;
  } catch (error) {
    ({ gameEvent, previewPlacement } = previous);
    refreshPreview(false);
    output.value = error.message;
  }
});
get('host-recording-schema').addEventListener('click', () =>
  download(JSON.stringify(hostRecordingSchema, null, 2), 'application/schema+json', 'gspec-host.schema.json'));

function replayScenes() {
  const workspace = workspacePreferences();
  if (!workspace) return [];
  workspace.replays ??= {};
  const key = projectFiles.documentKey();
  workspace.replays[key] ??= [];
  return workspace.replays[key];
}

function updateAttackForm() {
  const details = get('attack-review');
  const attack = previewScene?.attack;
  details.hidden = !attack;
  if (!attack) return;
  const { elements } = get('attack-phases');
  for (const name of ['start', 'release', 'recovery']) elements[name].value = attack[name];
  elements.contact.value = attack.contacts[0]?.at ?? '';
  elements.contact.disabled = !attack.contacts.length;
}

function applyPreviewEvent(next) {
  const previous = gameEvent;
  sceneFromGameEvent(next);
  try {
    gameEvent = next;
    refreshPreview(false);
    get('game-event-input').value = next ? JSON.stringify(next, null, 2) : '';
  } catch (error) {
    gameEvent = previous;
    refreshPreview(false);
    throw error;
  }
}

get('attack-phases').addEventListener('submit', (event) => {
  event.preventDefault();
  const attack = previewScene?.attack;
  if (!attack) return;
  const { elements } = event.currentTarget;
  const report = event.currentTarget.querySelector('output');
  const start = elements.start.valueAsNumber;
  const release = elements.release.valueAsNumber;
  const recovery = elements.recovery.valueAsNumber;
  const delta = attack.contacts.length ? elements.contact.valueAsNumber - attack.contacts[0].at : 0;
  const next = { ...attack, start, release, recovery,
    contacts: attack.contacts.map((contact) => ({ ...contact, at: contact.at + delta })) };
  try {
    applyPreviewEvent({ ...gameEvent, attack: next });
    report.value = '전투 마커와 접촉 시간 적용됨';
  } catch (error) {
    report.value = error.message;
  }
});
get('attack-phases').elements.reset.addEventListener('click', () => {
  const { attack, ...rest } = gameEvent ?? {};
  try {
    applyPreviewEvent(Object.keys(rest).length ? rest : undefined);
    get('attack-phases').querySelector('output').value = '장면 기본값 적용됨';
  } catch (error) {
    get('attack-phases').querySelector('output').value = error.message;
  }
});
get('attack-phases').elements.positions.addEventListener('change', render);

function updateBeamDuelForm(preferred) {
  const duel = previewScene?.beamDuel;
  get('beam-duel-review').hidden = !duel;
  if (!duel) return;
  const { elements } = get('beam-duel-editor');
  const index = Math.min(duel.samples.length - 1, preferred ?? (Number(elements.sample.value) || 0));
  elements.sample.replaceChildren(...duel.samples.map(({ at }, item) => new Option(`${at} ms`, item)));
  elements.sample.value = index;
  const current = duel.samples[index];
  elements.leftPower.value = current.leftPower;
  elements.rightPower.value = current.rightPower;
  elements.x.value = current.point?.x ?? '';
  elements.y.value = current.point?.y ?? '';
  elements.fade.value = duel.fade;
}

get('beam-duel-editor').elements.sample.addEventListener('change', () => updateBeamDuelForm());
get('beam-duel-editor').addEventListener('submit', (event) => {
  event.preventDefault();
  const duel = previewScene?.beamDuel;
  if (!duel) return;
  const { elements } = event.currentTarget;
  const report = event.currentTarget.querySelector('output');
  try {
    const index = Number(elements.sample.value);
    const { at } = duel.samples[index];
    const hasPoint = Boolean(elements.x.value || elements.y.value);
    const sample = { at, leftPower: elements.leftPower.valueAsNumber, rightPower: elements.rightPower.valueAsNumber,
      ...(hasPoint && { point: { x: elements.x.valueAsNumber, y: elements.y.valueAsNumber } }) };
    const samples = duel.samples.map((key, item) => item === index ? sample : key);
    applyPreviewEvent({ ...gameEvent, beamDuel: { ...duel, samples, fade: elements.fade.valueAsNumber } });
    seekTime(at / 1000, false);
    report.value = '공유 대치점 적용됨';
  } catch (error) {
    report.value = error.message;
  }
});

function showReplayScenes(selected) {
  const { scene, play, remove } = get('replay-scenes').elements;
  const records = replayScenes();
  scene.replaceChildren(new Option('선택', ''), ...records.map(({ label }) => new Option(label)));
  scene.value = records.some(({ label }) => label === selected) ? selected : '';
  play.disabled = remove.disabled = !records.length;
}

get('replay-scenes').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!valid || !timeline) return;
  const { scene, label } = event.currentTarget.elements;
  const records = replayScenes();
  const message = event.currentTarget.querySelector('output');
  try {
    const action = event.submitter?.name;
    const name = action === 'save' ? label.value.trim() : scene.value;
    if (!name) throw new RangeError('저장 이름이나 리플레이를 선택하세요.');
    const index = records.findIndex(({ label }) => label === name);
    if (action === 'save') {
      if (index >= 0) records.splice(index, 1);
      records.unshift({ label: name, gameEvent, inputs: { ...inputValues }, preset: activePreset, variant: activeVariant,
        material: previewMaterial, event: previewEvent, placement: previewPlacement, origin, position,
        characters: characters?.settings(), background: get('preview-background').value });
      records.splice(10);
      showReplayScenes(name);
      label.value = '';
      schedulePreferences();
      message.value = `${name} 저장됨`;
    } else if (index >= 0 && action === 'remove') {
      records.splice(index, 1);
      showReplayScenes();
      schedulePreferences();
      message.value = `${name} 삭제됨`;
    } else if (index >= 0) {
      const record = records[index];
      const nextInputs = Object.fromEntries(Object.entries(effect.inputs ?? {}).map(([key, field]) =>
        [key, readInputValue(field, record.inputs[key] ?? field.default)]));
      const variant = effect.variants?.some(({ name }) => name === record.variant) ? record.variant : 'base';
      const nextScene = sceneFromGameEvent(record.gameEvent,
        { ...sampleScene(effect, record.origin, nextInputs), event: record.event, material: record.material });
      if (record.placement) nextScene.impact = record.placement;
      planTimeline(effect, nextScene, nextInputs, { variant, spriteClips: spriteClipMap(spriteAssets), spriteMasks: spriteMaskMap(effect, spriteAssets) });
      gameEvent = record.gameEvent;
      get('game-event-input').value = gameEvent ? JSON.stringify(gameEvent, null, 2) : '';
      inputValues = nextInputs;
      activePreset = effect.presets?.find(({ name }) => name === record.preset)?.name;
      activeVariant = variant;
      previewMaterial = record.material;
      previewEvent = record.event;
      previewPlacement = record.placement;
      origin = record.origin;
      refreshPreview();
      showInputs();
      seekTime(record.position, false);
      if (record.background) setBackground(record.background);
      if (record.characters && characters) {
        const scope = `${projectFiles.workspaceKey()}:${projectFiles.documentKey()}`;
        await characters.restore(scope, effect.name, record.characters, true);
      }
      message.value = `${name} 적용됨`;
    }
  } catch (error) { message.value = error.message; }
});
get('preview-material').replaceChildren(new Option('전체', ''), ...materials.map((name) => new Option(name)));
for (const [id, setValue] of [['preview-material', (value) => { previewMaterial = value; }],
  ['preview-event', (value) => { previewEvent = value; }]]) {
  get(id).addEventListener('change', (event) => {
    if (!valid || !timeline) return;
    setValue(event.target.value);
    refreshPreview();
  });
}
get('cue-picker').addEventListener('change', (event) => selectCue(Number(event.target.value), true));
get('cue-group').addEventListener('change', showCueProperties);
const fieldQuery = get('cue-field-query');
const fieldMatches = get('cue-field-matches');
fieldQuery.addEventListener('input', () => {
  const term = fieldQuery.value.trim().toLowerCase();
  const rows = term ? cueFields().filter(({ key }) => key.toLowerCase().includes(term)).slice(0, 45) : [];
  fieldMatches.replaceChildren(new Option(rows.length ? '속성 선택' : '검색 결과 없음', ''), ...rows.map(({ key, unit }) => new Option(`${key}${unit ? ' · ' + unit : ''}`, key)));
  fieldMatches.hidden = !term;
});
function revealCueField(key) {
  if (!key) return;
  const group = ['visual', 'audio'].find((entry) => cueFields(entry).some((field) => field.key === key));
  if (group) get('cue-group').value = group;
  showCueProperties();
  const control = get('layer-panel').querySelector(`[data-field="${key}"]`);
  if (!control) return;
  for (let parent = control.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
  control.focus();
}
fieldMatches.addEventListener('change', () => revealCueField(fieldMatches.value));
fieldQuery.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || fieldMatches.hidden || !fieldMatches.options[1]) return;
  event.preventDefault();
  fieldMatches.selectedIndex = 1;
  revealCueField(fieldMatches.value);
});
get('variant-picker').addEventListener('change', (event) => selectVariant(event.target.value));
get('preset-picker').addEventListener('change', (event) => {
  if (!valid || !event.target.value) return;
  const preset = namedPreset(effect, event.target.value);
  inputValues = { ...preset.inputs };
  selectVariant(preset.variant, preset.name);
  showInputs();
  get('preset-status').value = `${preset.name} 적용`;
});
get('create-preset').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!valid || !timeline) return;
  const name = event.currentTarget.elements.name.value;
  const values = Object.entries(inputValues).filter(([key]) => Object.hasOwn(effect.inputs ?? {}, key))
    .map(([key, value]) => key + ':' + formatInputValue(value)).join(',');
  const settings = [`preset name=${name}`, `variant=${activeVariant}`, ...(values ? [`inputs=${values}`] : [])];
  const updated = insertStatement(source.value, settings.join(' '));
  const status = get('preset-status');
  try {
    editorSpec(updated);
    activePreset = name;
    source.value = updated;
    source.dispatchEvent(new Event('input'));
    event.currentTarget.reset();
    status.value = `${name} 저장`;
  } catch (error) {
    status.value = error.message;
  }
});
function refreshComparisonAudition() {
  stopPlayback();
  updateAudition();
  showAuditionNotice();
  scheduleBusMeters();
  drawWaveform();
  updateControls();
  render();
}
function refreshComparison() {
  updateComparison();
  loadSprites(++spriteLoad);
  loadAudioAssets(++audioLoad);
  showVariantDiff();
  refreshComparisonAudition();
}
get('compare-variant').addEventListener('click', () => {
  comparing = !comparing;
  comparingMotion = false;
  comparingWeather = false;
  refreshComparison();
});
get('compare-preset').addEventListener('change', (event) => {
  comparisonPreset = event.target.value || undefined;
  refreshComparison();
  showPresets();
});
get('compare-motion').addEventListener('click', () => {
  comparingMotion = !comparingMotion;
  comparing = false;
  comparingWeather = false;
  refreshComparison();
});
get('compare-weather').addEventListener('click', () => {
  comparingWeather = !comparingWeather;
  comparingMotion = comparing = false;
  refreshComparison();
});
get('compare-alignment').addEventListener('change', () => {
  updateComparisonAlignment();
  refreshComparisonAudition();
});
get('compare-focus').addEventListener('change', (event) => {
  comparisonFocus = event.target.value;
  updateComparisonFocus();
  refreshComparisonAudition();
});
get('compare-audio').addEventListener('change', refreshComparisonAudition);
get('compare-level').addEventListener('change', refreshComparisonAudition);
get('audition-folder').addEventListener('change', (event) => {
  auditionFolder = event.target.value;
  soloCue = soloGroup = undefined;
  refreshComparisonAudition();
  showCueProperties();
  showMixer();
});
get('create-variant').addEventListener('submit', (event) => {
  event.preventDefault();
  const { name: nameField, style } = event.currentTarget.elements;
  const name = nameField.value;
  const cue = effect?.cues?.[selectedCue];
  const status = get('variant-create-status');
  if (!valid || !cue?.name || name === 'base') return;
  try {
    if (effect.variants?.some((row) => row.name === name)) selectVariant(name);
    else {
      const selected = effect.cues.filter((row, index) => cueSelection.has(index) && row.name && row.visual !== 'none');
      const styles = {
        pixel: ['color=#86DCDA', 'blend=normal', 'pixelSnap=true', 'bloom=0px'],
        cartoon: ['color=#FFB17E', 'blend=normal', 'thickness=3px', 'bloom=0px'],
        glow: ['color=#A7A0FF', 'blend=screen', 'bloom=14px', 'opacity=78%'],
      };
      let next = source.value;
      for (const row of style.value && selected.length ? selected : [cue]) {
        const settings = style.value ? [...styles[style.value]] : [];
        if (style.value && row.visual === 'flash') settings.push('flashFallback=outline');
        if (style.value === 'pixel' && ['trail', 'ribbon'].includes(row.visual)) settings.push('ribbonStyle=thin');
        next = insertStatement(next, [`variant name=${name} cue=${row.name}`, ...settings].join(' '));
      }
      editorSpec(next);
      activeVariant = alternateVariant = name;
      source.value = next;
      source.dispatchEvent(new Event('input'));
    }
    event.currentTarget.reset();
    status.value = name + ' 적용';
  } catch (error) {
    status.value = error.message;
  }
});
function downloadProductionJobs(suffix, jobs) {
  const file = projectFiles.savedPath();
  if (!file) throw new Error('GSpec 파일을 프로젝트에 먼저 저장하세요.');
  const settings = jobs.map((job) => ({ file, mode: 'atlas', trim: true, incremental: true,
    width: 360, height: 200, fps: 24, ...job }));
  download(JSON.stringify({ project: '.', jobs: settings }, null, 2), 'application/json', `${effect.name}-${suffix}.jobs.json`);
}
function makeOutfitAtlas(options) {
  const clips = spriteClipMap(spriteAssets);
  const masks = spriteMaskMap(effect, spriteAssets);
  const plans = (effect.outfits ?? []).map(({ name }) => ({ name, origin: previewScene.anchors?.actor ?? previewScene.origin, plan: planTimeline(effect,
    { ...previewScene, outfit: name, equipment: undefined, swatches: undefined }, inputValues,
    { variant: activeVariant, spriteClips: clips, spriteMasks: masks }) }));
  return exportOutfitAtlas(effect, plans, new Map(spriteAssets), options);
}
get('preset-jobs').addEventListener('click', () => {
  const status = get('preset-status');
  try {
    const jobs = (effect.presets ?? []).map(({ name }) => ({ preset: name }));
    if (!jobs.length) throw new Error('저장된 프리셋이 없습니다.');
    downloadProductionJobs('presets', jobs);
    status.value = jobs.length + '개 작업 · 프로젝트 루트에 저장';
  } catch (error) { status.value = error.message; }
});
get('solo-layer').addEventListener('click', () => {
  stopPlayback();
  soloCue = soloCue === selectedCue ? undefined : selectedCue;
  soloGroup = undefined;
  auditionFolder = get('audition-folder').value = '';
  updateAudition();
  drawWaveform();
  showCueProperties();
  showMixer();
  updateControls();
  render();
});
get('mute-layer').addEventListener('click', () => {
  const cue = variantCues(effect, activeVariant)[selectedCue];
  editVariantCue(cue, 'mute', String(!cue.mute));
});
get('key-property').replaceChildren(...keyProperties.map((name) => new Option(name)));
get('key-property').addEventListener('change', (event) => {
  const field = get('add-keyframe').elements.value;
  field.type = ['color', 'coreColor'].includes(event.target.value) ? 'color' : 'number';
});
get('add-keyframe').addEventListener('submit', (event) => {
  event.preventDefault();
  const cue = effect?.cues?.[selectedCue];
  if (!valid || !cue?.name) return;
  const values = new FormData(event.target);
  const property = values.get('property');
  const unit = cueFields().find(({ key }) => key === property)?.unit ?? '';
  source.value = insertStatement(source.value, `key cue=${cue.name} property=${property} at=${values.get('time')}ms value=${values.get('value')}${unit} ease=${values.get('ease')}`);
  source.dispatchEvent(new Event('input'));
});
get('add-impact').addEventListener('click', () => {
  if (!valid || !timeline) return;
  const at = Math.min(timeline.duration - 1, Math.round(position * 1000));
  source.value = insertStatement(source.value, `impact at=${at}ms hold=65ms shake=3px`);
  source.dispatchEvent(new Event('input'));
});
source.addEventListener('scroll', syncScroll);
source.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  const shortcut = (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey;
  const action = shortcut ? { l: 'select', d: 'duplicate' }[event.key.toLowerCase()]
    : event.altKey && !event.ctrlKey && !event.metaKey ? { ArrowUp: 'up', ArrowDown: 'down' }[event.key] : undefined;
  if (action) {
    event.preventDefault();
    const edit = sourceBlockEdit(source.value, source.selectionStart, action);
    if (!edit) return;
    if (action === 'select') {
      showSourceRange(edit.from, edit.to);
      return;
    }
    try {
      if (isPackDocument(edit.source)) parsePack(edit.source, (path) => componentSources.get(path));
      else editorSpec(edit.source);
      source.value = edit.source;
      source.dispatchEvent(new Event('input'));
      jumpToCode(edit.line);
    } catch (error) { status.value = error.message; }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    get('source-find').focus({ preventScroll: true });
    return;
  }
  const { selectionStart: start, selectionEnd: end, selectionDirection: direction, value } = source;
  if (event.key === 'Enter' && !event.shiftKey) {
    const prefix = value.slice(0, start);
    const line = prefix.slice(prefix.lastIndexOf('\n') + 1);
    const padding = /^[ \t]*/.exec(line)[0] + (/\{[ \t]*(?:\/\/.*)?$/.test(line) ? '  ' : '');
    if (!padding) return;
    event.preventDefault();
    source.setRangeText('\n' + padding, start, end, 'end');
    source.dispatchEvent(new Event('input'));
    return;
  }
  if (event.key !== 'Tab') return;
  event.preventDefault();
  const completion = !event.shiftKey && start === end && completionAt(value, start);
  if (completion) source.setRangeText(completion.value, completion.start, completion.end, 'end');
  else {
    const edit = indentSource(value, start, end, event.shiftKey);
    if (value.slice(edit.from, edit.to) === edit.value) return;
    source.setRangeText(edit.value, edit.from, edit.to);
    source.setSelectionRange(edit.start, edit.end, direction);
  }
  source.dispatchEvent(new Event('input'));
});
get('source-find').addEventListener('click', () => setSourceSearch(get('source-search').hidden));
get('source-close-search').addEventListener('click', () => setSourceSearch(false));
get('source-search').addEventListener('submit', (event) => { event.preventDefault(); findSource(1); });
get('source-search').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { event.preventDefault(); setSourceSearch(false); }
  else if (event.key === 'Enter' && event.shiftKey) { event.preventDefault(); findSource(-1); }
});
get('source-previous').addEventListener('click', () => findSource(-1));
get('source-query').addEventListener('input', () => findSource());
get('source-focus').addEventListener('click', () => {
  setCodeFocus(get('source-focus').getAttribute('aria-pressed') !== 'true');
  source.focus({ preventScroll: true });
  syncScroll();
});
get('go-to-error').addEventListener('click', () => {
  if (!diagnostic) return;
  jumpToCode(diagnostic.line, diagnostic.column, diagnosticEndColumn(source.value, diagnostic));
});
get('go-to-related-error').addEventListener('click', async () => {
  const location = diagnostic?.related?.at(-1);
  if (!location) return;
  const opened = location.path.startsWith('examples/')
    ? await projectFiles.openExample('/' + location.path) : await projectFiles.openProjectFile(location.path);
  if (opened) jumpToCode(location.line, 1);
});
get('toggle-code').addEventListener('click', () => {
  setCodeOpen(get('source-panel').hidden);
  if (!get('source-panel').hidden) source.focus({ preventScroll: true });
});
get('cue-to-code').addEventListener('click', () => {
  const cue = effect.cues[selectedCue];
  const override = effect.variants?.find(({ name, cue: target }) => name === activeVariant && target === cue.name);
  const { line } = override ?? cue.component ?? cue;
  jumpToCode(line, 1, source.value.split('\n')[line - 1].length + 1);
});
function selectCueAtCursor() {
  if (!valid || !timeline || document.body.hasAttribute('data-pack')) return;
  const line = source.value.slice(0, source.selectionStart).split('\n').length;
  let commands;
  try { ({ commands } = readSpecCommands(source.value)); }
  catch { return; }
  const statement = commands.findLast((entry) => entry.line <= line && line <= (entry.block?.end ?? entry.end));
  const statementLine = statement?.line;
  const target = effect.variants?.find((row) => row.line === statementLine)?.cue
    ?? effect.keyframes?.find((row) => row.line === statementLine)?.cue;
  const index = effect.cues.findIndex((cue) => !cue.component && cue.line === statementLine ||
    statement?.name === 'use' && cue.component?.line === statementLine || (target && cue.name === target));
  if (index >= 0 && index !== selectedCue) selectCue(index, false);
}
source.addEventListener('click', selectCueAtCursor);
source.addEventListener('keyup', (event) => {
  if (['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) selectCueAtCursor();
});
play.addEventListener('click', togglePlayback);
reset.addEventListener('click', () => {
  source.value = projectFiles.resetText() || example;
  source.dispatchEvent(new Event('input'));
  source.focus();
});
get('example-category').addEventListener('change', () => {
  visibleExamples = examplePageSize;
  updateExamples();
});
get('template-filters').addEventListener('change', async () => {
  visibleExamples = examplePageSize;
  if (get('template-filters').elements.audio.value && !catalogSources.size && !catalogLoading) {
    catalogLoading = (async () => {
      const names = Object.keys(examples);
      for (let start = 0; start < names.length; start += 12) {
        const texts = await Promise.allSettled(names.slice(start, start + 12).map(async (name) => {
          const response = await fetch(examplePath(name));
          if (!response.ok) throw new Error(name);
          return [name, await response.text()];
        }));
        for (const text of texts) if (text.status === 'fulfilled') catalogSources.set(...text.value);
      }
    })().finally(() => { catalogLoading = undefined; updateExamples(); });
  }
  updateExamples();
});
get('template-filters').addEventListener('reset', () => queueMicrotask(() => {
  visibleExamples = examplePageSize;
  updateExamples();
}));
get('example-more').addEventListener('click', () => {
  visibleExamples += examplePageSize;
  updateExamples();
  get('example-picker').focus();
});
get('example-picker').addEventListener('change', async (event) => {
  const name = event.target.value;
  if (!Object.hasOwn(examples, name)) return;
  if (!await projectFiles.openExample(examplePath(name))) updateExamples();
});
get('example-clip-toggle').addEventListener('click', () => {
  if (exampleClipFrame !== undefined) {
    stopExampleClip();
    return;
  }
  const name = projectFiles.exampleName();
  const clip = examples[name]?.clip;
  if (!clip || !timeline || !valid) return;
  const canvas = get('example-clip');
  const context = canvas.getContext('2d');
  const [from, to] = clip;
  const started = performance.now();
  exampleClipName = name;
  canvas.hidden = false;
  get('example-clip-toggle').setAttribute('aria-pressed', 'true');
  const animate = (now) => {
    if (!timeline || !valid || !get('sample-panel').open || projectFiles.exampleName() !== name) {
      stopExampleClip();
      return;
    }
    const end = Math.min(to, timeline.duration);
    const start = Math.min(from, Math.max(0, end - 1));
    const time = start + (now - started) % Math.max(1, end - start);
    context.fillStyle = '#111827';
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawCueEffects(canvas, timeline, time, { sprites: spriteAssets, shake: false });
    exampleClipFrame = requestAnimationFrame(animate);
  };
  exampleClipFrame = requestAnimationFrame(animate);
});
get('sample-panel').addEventListener('toggle', (event) => {
  if (!event.currentTarget.open) stopExampleClip();
});
get('example-connection').addEventListener('click', () => {
  if (!valid || !timeline) return;
  const { origin: at, impact, target, width, height, attack, effectAreas, anchors, anchorTracks, beamDuel, beamHits, beamObstacles,
    domains, domainRoutes, domainPaths, chain, entities, terrainGraph, elementContacts, particleSurfaces, particleForces,
    projection, spaceTracks, spatialContacts, depthActors, surfaceNormal3D, cameraView, cameraCancels } = previewScene;
  const inputs = Object.fromEntries(Object.entries(effect.inputs ?? {})
    .map(([name, field]) => [name, { type: field.type, unit: field.unit ?? '', default: field.default }]));
  const markerNames = (timeline.markers ?? []).map(({ name, timeMs }) => ({ name, timeMs }));
  const connection = { version: 1, effect: effect.name,
    event: { origin: at, ...(impact && { impact }), ...(target && { target }), ...(attack && { attack }), ...(effectAreas && { effectAreas }),
      ...(anchors && { anchors }),
      ...(anchorTracks && { anchorTracks }), ...(beamDuel && { beamDuel }), ...(beamHits && { beamHits }), ...(beamObstacles && { beamObstacles }),
      ...(domains && { domains }), ...(domainRoutes && { domainRoutes }), ...(domainPaths && { domainPaths }),
      ...(chain && { chain, entities }), ...(terrainGraph && { terrainGraph }), ...(elementContacts && { elementContacts }),
      ...(particleSurfaces && { particleSurfaces }), ...(particleForces && { particleForces }),
      ...(projection && { projection, spaceTracks, spatialContacts, depthActors, surfaceNormal3D }),
      ...(cameraView && { cameraView }), ...(cameraCancels && { cameraCancels }),
      worldBounds: { x: 0, y: 0, width, height } },
    inputs, markers: markerNames };
  download(JSON.stringify(connection, null, 2), 'application/json', effect.name + '.connection.json');
});
get('example-copy').addEventListener('click', async () => {
  if (!valid || !effect) return;
  if (timeline) {
    const { spritePaths, soundPaths } = mediaReferences(effect);
    if (spritePaths.size || soundPaths.size || componentImports(source.value).length) {
      await downloadEditableBundle(get('example-copy'));
      return;
    }
  }
  const filename = `${effect.name}-copy.gspec`;
  if (!projectFiles.saveCopy(filename)) download(source.value, 'text/plain', filename);
});
async function downloadEditableBundle(button) {
  if (!valid || !timeline) return;
  const definition = effect;
  const text = source.value;
  const components = new Map(componentSources);
  const folder = definition.name + '-project';
  button.disabled = true;
  try {
    const files = await projectBundleFiles(definition, text, {
      lock: true,
      readComponent: (path) => components.get(path) ?? projectFiles.readComponent(path),
      readSprite: async (path) => (await sprites.load(path)).data,
      readAudio: async (path) => (await loadPackAudio(path)).bytes,
    });
    const entries = files.map(({ name, bytes }) => ({ name: folder + '/' + name, bytes }));
    download(zipFiles(entries), 'application/zip', folder + '.zip');
  } catch (error) {
    setStatus('error', error.message);
  } finally {
    updateExamples();
    updateControls();
  }
}
get('template-bundle').addEventListener('click', (event) => {
  void downloadEditableBundle(event.currentTarget);
});
get('dependency-lock').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const status = get('dependency-lock-status');
  if (file.size > 1_048_576) { status.value = '의존 파일 목록은 최대 1MiB입니다.'; return; }
  const encoder = new TextEncoder();
  try {
    const results = await inspectDependencyLock(JSON.parse(await file.text()), async (path) => {
      if (path === effect.name + '.gspec') return encoder.encode(source.value);
      if (path.endsWith('.gspec')) return encoder.encode(await projectFiles.readComponent(path));
      const endpoint = path.endsWith('.wav') ? 'audio' : path.endsWith('.sprite.json') ? 'sprite' : '';
      if (!endpoint) throw new Error('지원하지 않는 파일입니다.');
      const response = await fetch(`/api/project/${endpoint}?path=${encodeURIComponent(path)}`);
      if (!response.ok) throw new Error('파일을 찾을 수 없습니다.');
      return response.arrayBuffer();
    });
    const differences = results.filter(({ status }) => status !== 'same');
    status.value = differences.length ? differences.map(({ path, status: change }) => `${change === 'changed' ? '변경됨' : '누락'} · ${path}`).join('\n')
      : `${results.length}개 파일 일치`;
  } catch (error) { status.value = error.message; }
  event.target.value = '';
});
scrub.addEventListener('input', () => seekTime(Number(scrub.value)));
get('preview-monochrome').addEventListener('change', ({ currentTarget }) => {
  get('stage-frame').toggleAttribute('data-monochrome', currentTarget.checked);
});
get('timeline-position').addEventListener('change', (event) => {
  seekTime(event.target.valueAsNumber / 1000);
  event.target.value = Math.round(position * 1000);
});
get('timeline-zoom').addEventListener('change', () => {
  applyTimelineZoom();
  rememberDocument();
});
get('tracks').addEventListener('click', (event) => {
  if (!event.target.closest('.track, .time-ruler') || event.target.closest('button')) return;
  const bounds = get('playhead').getBoundingClientRect();
  if (bounds.width) seekTime(duration * (event.clientX - bounds.left) / bounds.width);
});
get('loop-preview').addEventListener('click', () => {
  const resume = playing;
  if (previewSpan) {
    previewSpan = undefined;
    get('preview-range').querySelector('output').value = '';
    previewLoop = false;
    stopPlayback();
    if (resume) togglePlayback();
    return;
  }
  previewLoop = !loopEnabled();
  stopPlayback();
  if (resume) togglePlayback();
});
const rangeEditor = get('preview-range').querySelector('form');
rangeEditor.addEventListener('submit', (event) => {
  event.preventDefault();
  try {
    const { start, end, context } = rangeEditor.elements;
    previewSpan = previewInterval(start.valueAsNumber / 1000, end.valueAsNumber / 1000, context.valueAsNumber / 1000, duration);
    seekTime(previewSpan.lo, false);
    rangeEditor.querySelector('output').value = `${Math.round(previewSpan.lo * 1000)}–${Math.round(previewSpan.hi * 1000)}ms 반복`;
    void togglePlayback();
  } catch (error) { rangeEditor.querySelector('output').value = error.message; }
});
get('preview-range-clear').addEventListener('click', () => {
  previewSpan = undefined;
  rangeEditor.querySelector('output').value = '';
  stopPlayback();
});
get('compare-camera-lock').addEventListener('change', render);
get('reverse-preview').addEventListener('click', () => {
  const resume = playing;
  reverse = !reverse;
  stopPlayback();
  if (resume) togglePlayback();
});
function movePreview(x, y) {
  origin = tileAt(x / 360);
  if (timeline) previewPlacement = { x, y };
  refreshPreview();
}

function editingHandles() {
  if (!spatialEditor || !valid || !timeline) return [];
  return sceneHandles(variantCues(effect, activeVariant), timeline, position * 1000, selectedCue, effect.joints);
}

function paintEditingLayer() {
  const canvas = get('stage-edit-layer');
  canvas.hidden = !spatialEditor || !valid || !timeline;
  if (canvas.hidden) return;
  canvas.width = terrain.width;
  canvas.height = terrain.height;
  const context = canvas.getContext('2d');
  context.scale(canvas.width / timeline.width, canvas.height / timeline.height);
  const camera = previewCamera(timeline);
  const handles = editingHandles();
  for (const handle of handles) {
    const moving = handlePointer?.handle.name === handle.name && handlePointer.point;
    const point = moving || handle.point;
    const { x, y } = projectPreviewPoint(point, timeline, handle.screen ? undefined : camera);
    context.beginPath();
    context.arc(x, y, 3.8, 0, Math.PI * 2);
    context.fillStyle = handle.readonly ? '#f5dca1' : '#9bf4de';
    context.fill();
    context.strokeStyle = '#132135';
    context.stroke();
    context.font = '8px system-ui';
    context.strokeText(handle.name, x + 6, y - 5);
    context.fillText(handle.name, x + 6, y - 5);
  }
  canvas.dataset.handles = String(handles.length);
}

function editingPoint(event, screen = false) {
  const bounds = terrain.getBoundingClientRect();
  const point = { x: timeline.width * (event.clientX - bounds.left) / bounds.width, y: timeline.height * (event.clientY - bounds.top) / bounds.height };
  return unprojectPreviewPoint(point, timeline, screen ? undefined : previewCamera(timeline));
}

get('stage-handles').addEventListener('click', (event) => {
  spatialEditor = !spatialEditor;
  handlePointer = undefined;
  event.currentTarget.setAttribute('aria-pressed', String(spatialEditor));
  get('stage-edit-result').value = '';
  paintEditingLayer();
});
get('stage').addEventListener('pointerdown', (event) => {
  if (!spatialEditor || !valid || !timeline || event.button) return;
  const handle = editingHandles().map((entry) => {
    const point = editingPoint(event, entry.screen);
    return { entry, point, distance: Math.hypot(entry.point.x - point.x, entry.point.y - point.y) };
  }).filter(({ distance }) => distance <= 9).sort((a, b) => a.distance - b.distance)[0];
  if (!handle) return;
  stopPlayback();
  handlePointer = { handle: handle.entry, start: handle.point, point: handle.entry.point, id: event.pointerId, source: source.value };
  event.preventDefault();
  if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
});
get('stage').addEventListener('pointermove', (event) => {
  const drag = handlePointer;
  if (drag?.id !== event.pointerId || drag.handle.readonly) return;
  const point = editingPoint(event, drag.handle.screen);
  drag.point = { x: drag.handle.point.x + point.x - drag.start.x, y: drag.handle.point.y + point.y - drag.start.y };
  paintEditingLayer();
});
get('stage').addEventListener('pointercancel', () => { handlePointer = undefined; paintEditingLayer(); });
get('stage').addEventListener('pointerup', (event) => {
  const drag = handlePointer;
  if (drag?.id !== event.pointerId) return;
  handlePointer = undefined;
  const { handle, start } = drag;
  const point = editingPoint(event, handle.screen);
  const output = get('stage-edit-result');
  try {
    if (!handle.readonly && (handle.field !== 'domain' || activeVariant === 'base') && Math.hypot(point.x - start.x, point.y - start.y) >= .8) {
      if (source.value !== drag.source) throw new RangeError('코드가 바뀌었습니다. 부착점을 다시 선택하세요.');
      const changes = handleDelta(handle, start, point, handle.resolved);
      const edit = dragSettings(source.value, handle.row, changes, effect.inputs);
      editorSpec(edit.text);
      inputValues = { ...inputValues };
      for (const name of Object.keys(edit.inputs)) delete inputValues[name];
      applyEffectEdit(edit.text);
      output.value = `${handle.name} 위치 적용`;
    } else output.value = `${handle.name} · ${handle.line}행`;
    jumpToCode(handle.line);
  } catch (error) { output.value = error.message; }
  paintEditingLayer();
});
get('stage').addEventListener('click', (event) => {
  if (!valid) return;
  const bounds = terrain.getBoundingClientRect();
  if (event.detail === 0) {
    get('position-x').closest('details').open = true;
    get('position-x').focus();
    return;
  }
  if (spatialEditor) return;
  const frame = timeline ?? { width: 360, height: 200 };
  const point = unprojectPreviewPoint({ x: frame.width * (event.clientX - bounds.left) / bounds.width,
    y: frame.height * (event.clientY - bounds.top) / bounds.height }, frame, timeline && previewCamera(timeline));
  if (!transparent && characters?.selectTarget(point)) return;
  const mode = get('edit-cue-placement').elements.mode.value;
  if (timeline && mode !== 'scene' && get('cue-authoring').open && !get('layer-panel').hidden) {
    const cue = variantCues(effect, activeVariant)[selectedCue];
    const events = timeline.events.filter(({ id }) => id.startsWith(selectedCue + ':'));
    const placed = events.findLast(({ time }) => time <= position * 1000) ?? events[0];
    const message = get('cue-authoring-status');
    if (!placed) {
      message.value = '선택한 장면에서 이 큐가 발생하지 않습니다.';
      return;
    }
    const settings = placementSettings(point, placed, mode);
    if (cue && settings && editVariantCueSettings(cue, settings)) message.value = mode === 'offset' ? '큐 위치 적용됨' : '큐 방향 적용됨';
    return;
  }
  movePreview(Math.max(0, Math.min(frame.width, point.x)), Math.max(0, Math.min(frame.height, point.y)));
});
for (const id of ['position-x', 'position-y']) get(id).addEventListener('change', (event) => {
  if (!valid || !event.target.reportValidity()) return;
  const x = get('position-x').valueAsNumber;
  const y = get('position-y').valueAsNumber;
  if (Number.isFinite(x) && Number.isFinite(y)) movePreview(x, y);
});
get('show-origin').addEventListener('change', render);
get('preview-profile').addEventListener('change', () => {
  render();
  if (get('frame-review').open) updateFrameReview();
});
get('measure-preview').addEventListener('click', measurePreview);
get('audit-scene').addEventListener('click', () => {
  if (!timeline || !valid) return;
  const warnings = auditScene(effect, timeline, { audio: audioAssets, sprites: spriteAssets });
  get('scene-audit').value = warnings.length ? warnings.map(({ cue, line, type, value }) =>
    `${cue ?? 'cue'} (${line}행) · ${type} · ${value}`).join('\n') : '미디어, 부착점, 반복 오디오 확인 완료';
});
get('show-zones').addEventListener('change', render);
get('show-areas').addEventListener('change', render);
get('screen-effect-level').addEventListener('input', render);
get('shake-effect-level').addEventListener('input', render);
get('preview-rate').addEventListener('change', () => {
  if (!playing) return;
  stopPlayback();
  void togglePlayback();
});
get('flash-effect-level').addEventListener('input', render);
reducedMotion.addEventListener('change', render);
get('preview-zoom').addEventListener('change', updatePreviewZoom);
function updatePreviewZoom() {
  const frame = get('preview-scroll');
  const scale = Number(get('preview-zoom').value);
  frame.toggleAttribute('data-scale', Number.isFinite(scale));
  if (!Number.isFinite(scale)) return;
  frame.style.setProperty('--canvas-width', `${terrain.width * scale}px`);
  frame.style.setProperty('--stage-width', `${terrain.width * scale * (comparisonTimeline ? 2 : 1) + 2}px`);
  frame.style.setProperty('--stage-height', `${terrain.height * scale + 2}px`);
}
mute.addEventListener('click', () => {
  muted = !muted;
  if (volume) volume.gain.value = muted ? 0 : previewVolume;
  packWorkspace.setMuted(muted);
  mute.textContent = muted ? '소리 켜기' : '음소거';
  mute.setAttribute('aria-pressed', String(muted));
  drawWaveform();
  updatePeak();
});
function setBackground(background) {
  transparent = !['scene', 'local'].includes(background);
  if (!transparent) opaqueBackground = background;
  get('preview-background').value = background;
  get('local-background-floor-field').hidden = background !== 'local';
  get('contrast-outline').disabled = !transparent || !timeline;
  get('transparent-preview').setAttribute('aria-pressed', String(transparent));
  get('stage-frame').toggleAttribute('data-transparent', transparent);
  get('stage-frame').dataset.background = background;
  render();
  if (get('frame-review').open) updateFrameReview();
}
get('contrast-outline').addEventListener('change', render);
get('transparent-preview').addEventListener('click', () => setBackground(transparent ? opaqueBackground : 'checker'));
get('preview-background').addEventListener('change', (event) => setBackground(event.target.value));
get('local-background-floor').addEventListener('input', render);
get('local-background').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const generation = ++backgroundLoad;
  const status = get('background-status');
  try {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 24 * 1024 * 1024) {
      throw new RangeError('24MB 이하 PNG, JPEG 또는 WebP를 선택하세요.');
    }
    const bitmap = await createImageBitmap(file);
    if (generation !== backgroundLoad || bitmap.width > 8192 || bitmap.height > 8192) {
      bitmap.close();
      if (generation === backgroundLoad) throw new RangeError('너비와 높이가 8192px 이하인 이미지를 선택하세요.');
      return;
    }
    localBackground?.close();
    localBackground = bitmap;
    get('preview-background').querySelector('[value="local"]').disabled = false;
    status.value = file.name;
    setBackground('local');
  } catch (error) {
    if (generation === backgroundLoad) status.value = error.message;
  } finally {
    if (generation === backgroundLoad) event.target.value = '';
  }
});
get('frame-review').addEventListener('toggle', (event) => { if (event.currentTarget.open) updateFrameReview(); });
get('refresh-frame-review').addEventListener('click', updateFrameReview);
get('frame-review-shape').addEventListener('change', updateFrameReview);
get('frame-review-low-flash').addEventListener('change', updateFrameReview);
get('compare-export-frame').addEventListener('click', compareExportFrame);
get('compare-backgrounds').addEventListener('change', updateFrameReview);
get('effect-volume').addEventListener('input', (event) => {
  previewVolume = Number(event.target.value) / 100;
  if (volume && !muted) volume.gain.value = previewVolume;
  updatePeak();
});
get('effect-color').addEventListener('change', (event) => {
  source.value = setFirstColor(source.value, event.target.value);
  source.dispatchEvent(new Event('input'));
});
get('export-assets').addEventListener('click', () => {
  get('output-size-profile').value = '';
  get('save-output-size-profile').disabled = true;
  get('export-form').elements.renderProfile.value = get('preview-profile').value;
  describeExport();
  get('export-dialog').showModal();
});
const sizeProfileFields = ['width', 'height', 'fps', 'pivotX', 'pivotY'];
function storedOutputSizeProfiles() {
  const workspace = workspacePreferences();
  if (!workspace) return {};
  workspace.outputSizes ??= {};
  const key = projectFiles.documentKey();
  const stored = workspace.outputSizes[key] ?? {};
  delete workspace.outputSizes[key];
  workspace.outputSizes[key] = stored;
  for (const previous of Object.keys(workspace.outputSizes).slice(0, -16)) delete workspace.outputSizes[previous];
  return stored;
}
get('output-size-profile').addEventListener('change', ({ currentTarget }) => {
  const mode = currentTarget.value;
  get('save-output-size-profile').disabled = !mode;
  if (!mode) return;
  const defaults = mode === 'preview'
    ? { width: 720, height: 400, fps: 30, pivotX: '', pivotY: '' }
    : { width: 360, height: 200, fps: 60, pivotX: '', pivotY: '' };
  const saved = { ...defaults, ...storedOutputSizeProfiles()[mode] };
  const { elements } = get('export-form');
  for (const name of sizeProfileFields) elements[name].value = saved[name];
  describeExport();
});
get('save-output-size-profile').addEventListener('click', () => {
  const mode = get('output-size-profile').value;
  const form = get('export-form');
  if (!mode || !sizeProfileFields.every((name) => form.elements[name].reportValidity())) return;
  storedOutputSizeProfiles()[mode] = Object.fromEntries(sizeProfileFields.map((name) => [name, form.elements[name].value]));
  schedulePreferences();
  get('save-output-size-profile').disabled = true;
});
get('export-form').addEventListener('input', describeExport);
get('export-form').addEventListener('input', (event) => {
  if (get('output-size-profile').value && sizeProfileFields.includes(event.target.name)) get('save-output-size-profile').disabled = false;
});
get('export-form').addEventListener('submit', runExport);
get('export-cancel').addEventListener('click', () => {
  if (exportJob) exportJob.abort();
  else get('export-dialog').close();
});
get('export-dialog').addEventListener('cancel', (event) => {
  if (!exportJob) return;
  event.preventDefault();
  exportJob.abort();
});
get('export-dialog').addEventListener('close', () => { exportPreviewVersion++; });
for (const [button, direction] of [['previous-frame', -1], ['next-frame', 1]]) {
  get(button).addEventListener('click', () => seekTime(stepFrame(position, direction, duration, effect?.timeline?.fps), false));
}
saveSpec.addEventListener('click', () => {
  if (get('format-on-save').checked && valid && !formatSource()) return;
  const filename = get('filename').textContent;
  if (!projectFiles.saveCode(filename)) {
    download(source.value, 'text/plain', filename);
    projectFiles.markDownloaded(source.value);
  }
});
saveAudio.addEventListener('click', () => {
  const loop = timeline?.loop && samples.length > 1 ? { start: 0, end: samples.length } : undefined;
  const data = encodeWav(samples, sampleRate, rightSamples, 'pcm16', loop);
  const filename = `${outputName()}.wav`;
  if (!projectFiles.saveOutput(filename, data, 'audio/wav')) download(data, 'audio/wav', filename);
});
get('save-audio-recipe').addEventListener('click', () => {
  const runtime = serializeRuntime(effect, { variant: activeVariant, preset: activePreset, inputs: inputValues, scene: previewScene });
  const loop = audioLoopMetadata(timeline, samples, sampleRate, audioAssets);
  const recipe = { version: 1, wav: `${outputName()}.wav`, sampleRate, channels: rightSamples ? 2 : 1, runtime, ...(loop && { loop }) };
  const data = JSON.stringify(recipe, null, 2);
  const filename = `${outputName()}.sound.json`;
  if (!projectFiles.saveOutput(filename, data, 'application/json')) download(data, 'application/json', filename);
});
const samplePosition = get('sample-position');
samplePosition.addEventListener('input', updateSampleTrim);
get('sample-align-contact').addEventListener('click', () => {
  const cue = effect?.cues[selectedCue];
  const selected = selectedSample();
  const frame = Number(get('sample-attacks').value);
  const marker = get('sample-contact-marker').value;
  if (!cue || cue.component || !selected || !marker || !Number.isInteger(frame)) return;
  const at = Number((frame * 1000 / selected.asset.rate).toFixed(6));
  editVariantCueSettings(cue, { sync: `marker.${marker}`, offset: '0ms', sampleContact: `${at}ms` });
});

function sampleLoopDraft(form, selected) {
  const { event, asset } = selected;
  const { start, end, fade, phase, exitPhase } = form.elements;
  const window = sampleWindow(event, asset);
  const [inFrame, outFrame, overlap, inPhase, outPhase] = [start, end, fade, phase, exitPhase].map((field) => field.valueAsNumber);
  if (![inFrame, outFrame, overlap, inPhase, outPhase].every(Number.isInteger) || inFrame < window.start || outFrame > window.end
      || outFrame <= inFrame + 1 || overlap < 0 || overlap > (outFrame - inFrame) / 2 || inPhase < 0 || outPhase < 0) return undefined;
  return { sampleLoopIn: inFrame, sampleLoopOut: outFrame, sampleLoopFade: overlap, sampleLoopPhase: inPhase, sampleExitPhase: outPhase };
}

get('sample-loop-editor').addEventListener('input', (event) => {
  const selected = selectedSample();
  if (!selected) return;
  const recipe = sampleLoopDraft(event.currentTarget, selected);
  const output = get('sample-loop-report');
  if (!recipe) { output.value = 'WAV 내부의 두 지점과 반복 구간 절반 이하의 겹침을 지정하세요.'; return; }
  const { main } = sampleChannels(selected.event, selected.asset);
  const window = sampleWindow({ ...selected.event, ...recipe }, selected.asset);
  const seam = inspectLoop(main, window.loopIn, window.loopOut, selected.asset.rate, window.crossfade);
  const boundary = window.loopOut - window.start;
  const jump = Math.abs(readSample(main, window, boundary, true) - readSample(main, window, boundary - 1, true));
  output.value = `미리듣기 경계 차이 ${(100 * jump).toFixed(1)}% · 에너지 차이 ${seam.energyDeltaDb.toFixed(1)} dB`;
});

get('sample-loop-audition').addEventListener('click', async () => {
  const selected = selectedSample();
  const recipe = selected && sampleLoopDraft(get('sample-loop-editor'), selected);
  if (!recipe) return;
  const { asset } = selected;
  const settings = { ...selected.event, ...recipe };
  const window = sampleWindow(settings, asset);
  const { main } = sampleChannels(settings, asset);
  const boundary = window.loopOut - window.start;
  const before = Math.max(0, boundary - Math.floor(asset.rate * .120));
  const count = Math.round(asset.rate * .28);
  stopPlayback();
  synthDetails.stop();
  const request = run;
  try {
    await resumePreviewAudio();
    if (request !== run) return;
    const buffer = audioContext.createBuffer(1, count, asset.rate);
    const voice = buffer.getChannelData(0);
    const fade = Math.max(1, Math.round(asset.rate * .005));
    for (let i = 0; i < voice.length; i++) voice[i] = readSample(main, window, before + i, true) * Math.min(1, i / fade, (voice.length - i - 1) / fade);
    const node = audioContext.createBufferSource();
    player = node;
    node.buffer = buffer;
    node.connect(volume);
    node.onended = () => { node.disconnect(); if (player === node) player = undefined; };
    node.start();
  } catch (error) { get('sample-loop-report').value = error.message; }
});
get('sample-loop-editor').addEventListener('submit', (event) => {
  event.preventDefault();
  const cue = effect?.cues[selectedCue];
  const selected = selectedSample();
  if (!cue || cue.component || !selected || !event.target.reportValidity()) return;
  const recipe = sampleLoopDraft(event.currentTarget, selected);
  if (!recipe) {
    get('sample-loop-report').value = 'WAV 내부의 두 지점과 반복 구간 절반 이하의 겹침을 지정하세요.';
    return;
  }
  editVariantCueSettings(cue, recipe);
});
get('sample-waveform').addEventListener('click', (event) => {
  const bounds = event.currentTarget.getBoundingClientRect();
  if (!bounds.width) return;
  samplePosition.value = Math.round((event.clientX - bounds.left) * Number(samplePosition.max) / bounds.width);
  updateSampleTrim();
});
for (const [id, field] of [['sample-set-start', 'sampleStart'], ['sample-set-end', 'sampleEnd']]) {
  get(id).addEventListener('click', () => {
    const cue = effect.cues[selectedCue];
    const selected = selectedSample();
    if (!cue || cue.component || !selected) return;
    const { event, asset } = selected;
    let at = samplePosition.valueAsNumber;
    if (get('sample-snap-zero').checked && at > 0 && at < Number(samplePosition.max)) {
      const { main } = sampleChannels(event, asset);
      const index = snapSampleIndex(main, Math.round(at * asset.rate / 1000), Math.round((event.trimSnap || 8) * asset.rate / 1000));
      const snapped = index * 1000 / asset.rate;
      if (field === 'sampleStart' ? snapped < (event.sampleEnd ?? Number(samplePosition.max)) : snapped > (event.sampleStart ?? 0)) at = snapped;
    }
    if (event.sampleContact != null && (field === 'sampleStart' ? at > event.sampleContact : at <= event.sampleContact)) {
      get('sample-contact-report').value = `타격 기준 ${event.sampleContact}ms를 포함하는 범위를 선택하세요.`;
      return;
    }
    editVariantCue(cue, field, `${Number(at.toFixed(5))}ms`);
  });
}
get('save-timing').addEventListener('click', () => {
  const report = timingReport(timeline, { spriteClips: spriteClipMap(spriteAssets), audioAssets });
  download(timingCSV(report), 'text/csv', `${outputName()}.timing.csv`);
});
const commandLabel = /Mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';
for (const [button, key, title] of [[saveSpec, 'S', '코드 저장'], [play, 'Enter', '재생/일시정지'], [get('source-find'), 'F', '코드에서 찾기'],
  [get('previous-frame'), 'ArrowLeft', '이전 프레임'], [get('next-frame'), 'ArrowRight', '다음 프레임']]) {
  const modifier = key.startsWith('Arrow') ? 'Shift' : commandLabel;
  button.title = `${title} (${modifier}+${key.replace('ArrowLeft', '←').replace('ArrowRight', '→')})`;
  button.setAttribute('aria-keyshortcuts', `${modifier === '⌘' ? 'Meta' : modifier === 'Ctrl' ? 'Control' : modifier}+${key}`);
}
const shortcutForm = get('editor-shortcuts');
function showEditorKeys() {
  const buttons = { position: get('stage'), previous: get('previous-frame'), next: get('next-frame'), export: get('export-assets') };
  for (const [name, chord] of Object.entries(editorKeys)) {
    shortcutForm.elements[name].value = chord;
    buttons[name].setAttribute('aria-keyshortcuts', chord);
    buttons[name].title = chord;
  }
}
shortcutForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const output = shortcutForm.querySelector('output');
  try {
    editorKeys = validateEditorKeys(Object.fromEntries(new FormData(shortcutForm)));
    if (preferences) preferences.panels.editorKeys = editorKeys;
    showEditorKeys();
    schedulePreferences();
    output.value = '단축키 저장됨';
  } catch (error) { output.value = error.message; }
});
showEditorKeys();
window.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]') || event.isComposing) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' &&
    (event.target === source || get('source-search').contains(event.target))) {
    event.preventDefault();
    setSourceSearch(true);
    return;
  }
  if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())
    && (event.target === source || !event.target.closest?.('input, textarea, select, [contenteditable]'))) {
    const redo = event.shiftKey || event.key.toLowerCase() === 'y';
    const button = get(redo ? 'redo-source' : 'undo-source');
    event.preventDefault();
    if (!button.disabled) button.click();
    return;
  }
  const chord = shortcutChord(event);
  const mapped = Object.entries(editorKeys).find(([, key]) => key === chord)?.[0];
  const input = event.target.closest?.('input, textarea, select, [contenteditable]');
  if (mapped && (!input || ['position', 'export'].includes(mapped))) {
    event.preventDefault();
    if (mapped === 'export') get('export-assets').click();
    else if (mapped === 'position') get('stage').click();
    else seekTime(stepFrame(position, mapped === 'previous' ? -1 : 1, duration, effect?.timeline?.fps), false);
    return;
  }
  if (event.key.toLowerCase() === 's' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    if (!saveSpec.disabled) saveSpec.click();
    return;
  }
  if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.repeat) return;
  event.preventDefault();
  if (document.body.hasAttribute('data-pack')) get('pack-workspace').querySelector('[data-pack-play]').click();
  else togglePlayback();
});

function applyTimelineZoom() {
  get('tracks').style.setProperty('--track-zoom', get('timeline-zoom').value);
  drawTimeRuler();
  const scroll = get('timeline-scroll');
  const playhead = get('playhead');
  const trackWidth = playhead.offsetWidth;
  const x = playhead.offsetLeft + (duration ? position / duration : 0) * trackWidth;
  if (x < scroll.scrollLeft || x >= scroll.scrollLeft + scroll.clientWidth) scroll.scrollLeft = x - scroll.clientWidth / 2;
}

function drawTimeRuler() {
  const ruler = get('time-ruler');
  const divisions = 4 * Number(get('timeline-zoom').value);
  const labels = Array.from({ length: divisions + 1 }, (_, index) => {
    const tick = document.createElement('span');
    tick.textContent = String(Math.round(duration * 1000 * index / divisions));
    return tick;
  });
  ruler.replaceChildren(...labels);
}

function setPanelWidth(id, value) {
  const control = get(id);
  if (Number.isFinite(value)) control.value = value;
  document.querySelector('.layout').style.setProperty(`--${id}`, `${control.value}px`);
}

function savePreferences() {
  clearTimeout(preferenceTimer);
  if (preferences) writePreference(preferences);
}

function schedulePreferences() {
  clearTimeout(preferenceTimer);
  preferenceTimer = setTimeout(savePreferences, 170);
}

get('export-workspace-profile').addEventListener('click', () =>
  download(JSON.stringify(workspaceProfile(workspacePreferences(), preferences?.panels), null, 2), 'application/json', 'gspec-workspace.json'));
get('import-workspace-profile').addEventListener('change', async ({ currentTarget: field }) => {
  const file = field.files[0];
  const workspace = workspacePreferences();
  if (!file || !workspace) return;
  const output = get('workspace-transfer').querySelector('output');
  try {
    if (file.size > 128 * 1024) throw new RangeError('설정 파일은 최대 128 KiB입니다.');
    const profile = JSON.parse(await file.text());
    const { recent, appearance } = applyWorkspaceProfile(workspace, profile);
    const mode = get('editor-appearance');
    mode.value = appearance;
    mode.dispatchEvent(new Event('change'));
    savePreferences();
    output.value = `설정 적용 · 최근 문서 ${recent.length}개 · 다음 실행 때 마지막 문서를 엽니다.`;
  } catch (error) { output.value = error.message; }
  finally { field.value = ''; }
});

function workspacePreferences() {
  if (!preferenceKey) return undefined;
  const workspaces = preferences.workspaces;
  const saved = workspaces[preferenceKey];
  const workspace = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : { documents: {} };
  if (!workspace.documents || typeof workspace.documents !== 'object' || Array.isArray(workspace.documents)) workspace.documents = {};
  delete workspaces[preferenceKey];
  workspaces[preferenceKey] = workspace;
  const keys = Object.keys(workspaces);
  for (const key of keys.slice(0, -12)) delete workspaces[key];
  return workspace;
}

function packCatalogPreferences(change) {
  const workspace = workspacePreferences();
  if (!workspace) return {};
  if (!workspace.catalogs || typeof workspace.catalogs !== 'object' || Array.isArray(workspace.catalogs)) workspace.catalogs = {};
  const key = projectFiles.documentKey();
  const saved = workspace.catalogs[key] ?? {};
  const state = { favorites: Array.isArray(saved.favorites) ? saved.favorites : [], recent: Array.isArray(saved.recent) ? saved.recent : [] };
  if (!change) return state;
  delete workspace.catalogs[key];
  workspace.catalogs[key] = { ...state, ...change };
  for (const previous of Object.keys(workspace.catalogs).slice(0, -32)) delete workspace.catalogs[previous];
  schedulePreferences();
  return workspace.catalogs[key];
}

function storeDemoCharacters(settings) {
  const workspace = workspacePreferences();
  if (!workspace) return;
  if (!workspace.demoCharacters || typeof workspace.demoCharacters !== 'object' || Array.isArray(workspace.demoCharacters)) workspace.demoCharacters = {};
  const key = projectFiles.documentKey();
  const persist = (slot) => !projectFiles.hasProject() && slot.sprite.startsWith('sprites/') ? {} : slot;
  delete workspace.demoCharacters[key];
  workspace.demoCharacters[key] = { version: 1, caster: persist(settings.caster), target: persist(settings.target) };
  for (const previous of Object.keys(workspace.demoCharacters).slice(0, -16)) delete workspace.demoCharacters[previous];
  schedulePreferences();
}

function restoreDemoCharacters(force = false) {
  if (!characters || !effect) return;
  const key = projectFiles.documentKey();
  const values = workspacePreferences()?.demoCharacters?.[key];
  const scope = `${projectFiles.workspaceKey()}:${key}`;
  void characters.restore(scope, effect.name, values, force);
  characters.syncScenes(scope + ':' + effect.name, timeline?.demoScenes ?? effect.demoScenes ?? []);
  characters.snapshotDuration(timeline?.duration);
}

function rememberDocument() {
  const workspace = workspacePreferences();
  if (!workspace) return;
  const key = projectFiles.documentKey();
  workspace.last = key;
  schedulePreferences();
  if (!valid) return;
  const cue = effect?.cues?.[selectedCue];
  delete workspace.documents[key];
  workspace.documents[key] = { cue: cue?.name, index: selectedCue, zoom: get('timeline-zoom').value, folded: [...foldedBlocks] };
  for (const previous of Object.keys(workspace.documents).slice(0, -16)) delete workspace.documents[previous];
}

function restoreDocumentPreferences() {
  restoreDemoCharacters();
  get('format-on-save').checked = preferences?.panels?.formatOnSave === true;
  const data = workspacePreferences()?.documents[projectFiles.documentKey()];
  foldedBlocks = new Set(Array.isArray(data?.folded) ? data.folded : []);
  refreshOutline();
  showReplayScenes();
  get('timeline-zoom').value = ['1', '2', '4'].includes(data?.zoom) ? data.zoom : '1';
  applyTimelineZoom();
  if (valid && effect?.cues?.length) {
    const named = data?.cue ? effect.cues.findIndex(({ name }) => name === data.cue) : -1;
    const index = Number.isInteger(data?.index) ? Math.max(0, Math.min(effect.cues.length - 1, data.index)) : 0;
    selectCue(named >= 0 ? named : index, false);
  }
  rememberDocument();
}

for (const id of ['library-width', 'inspector-width']) get(id).addEventListener('input', () => {
  setPanelWidth(id);
  if (!preferences) return;
  preferences.panels[id] = Number(get(id).value);
  schedulePreferences();
});
const preferredDark = matchMedia('(prefers-color-scheme: dark)');
const forcedColors = matchMedia('(forced-colors: active)');
function applyAppearance() {
  const mode = get('editor-appearance').value;
  const appearance = forcedColors.matches ? 'contrast'
    : mode === 'system' ? preferredDark.matches ? 'dark' : 'light' : mode;
  document.documentElement.dataset.appearance = appearance;
}
get('editor-appearance').addEventListener('change', () => {
  const mode = get('editor-appearance').value;
  applyAppearance();
  void window.gspecWindowMenu?.appearance?.(mode);
  if (preferences) {
    preferences.panels.appearance = mode;
    schedulePreferences();
  }
});
preferredDark.addEventListener('change', applyAppearance);
forcedColors.addEventListener('change', applyAppearance);
window.addEventListener('gspec:document-closed', (event) => tabHistories.delete(event.detail));
window.addEventListener('gspec:document-saved', (event) => {
  if (event.detail?.copied) editHistory = sourceHistory(source.value);
  if (event.detail?.path) tabHistories.set(event.detail.path, editHistory);
  updateExamples();
  rememberDocument();
});
window.addEventListener('pagehide', savePreferences);

reset.disabled = true;
saveSpec.disabled = true;
render();

try {
  const response = await fetch(defaultExamplePath);
  if (!response.ok) throw new Error('예제 파일을 불러올 수 없습니다.');
  example = await response.text();
  source.value = example;
  editHistory.reset(example);
  reset.disabled = false;
  compile(true);
  await projectFiles.connect();
  unitySources.update(projectFiles.workspaceKey());
  if (!batchMode) {
    preferences = editorPreferences(await readPreference());
    try { editorKeys = validateEditorKeys(preferences.panels.editorKeys ?? defaultEditorKeys); } catch { editorKeys = { ...defaultEditorKeys }; }
    showEditorKeys();
    preferenceKey = projectFiles.workspaceKey();
    restoreDemoCharacters(true);
    const appearance = preferences.panels.appearance;
    if (['dark', 'light', 'contrast', 'system'].includes(appearance)) get('editor-appearance').value = appearance;
    applyAppearance();
    void window.gspecWindowMenu?.appearance?.(get('editor-appearance').value);
    for (const id of ['library-width', 'inspector-width']) setPanelWidth(id, preferences.panels[id]);
    const last = workspacePreferences().last;
    await projectFiles.restoreDocument(last, (path) => Object.keys(examples).some((name) => examplePath(name) === path));
    restoreDocumentPreferences();
    if (projectFiles.hasProject()) {
      const tool = await fetch('/api/project/tools/sprite-gen').catch(() => null);
      get('sprite-tool-form').hidden = !tool?.ok;
    }
  }
} catch (error) {
  setStatus('error', error.message);
} finally {
  source.disabled = false;
  saveSpec.disabled = false;
  finishBatchStartup?.();
}

const batchKey = batchMode && new URLSearchParams(window.location.search).get('key');
if (batchKey) {
  const endpoint = `/api/batch?key=${encodeURIComponent(batchKey)}`;
  const request = await fetch(endpoint);
  if (!request.ok) throw new Error('Could not read the batch plan.');
  const jobs = await request.json();
  for (const [index, job] of jobs.entries()) {
    const result = await window.gspecExportJob(job);
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index, result }) });
    if (!response.ok) throw new Error('Could not report the batch result.');
  }
}
