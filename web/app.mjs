import { encodeWav, parseSpec, SpecError, synthesizeEffect, synthesizeStorm } from '../runtime/effect.mjs';
import { defaultOrigin, drawTerrain, ground, pulseDuration, tile, tileAt } from '../runtime/terrain.mjs';
import { cinematicDuration, drawCinematic } from '../runtime/cinematic.mjs';
import { drawStorm, planStorm, stormOrigin } from '../runtime/storm.mjs';
import { projectEditor } from './project-ui.mjs';
import { planTimeline, playheadTime } from '../runtime/timeline.mjs';
import { drawCueEffects } from '../runtime/visuals.mjs';
import { decodePCM16Wav, mixTimelineChannels } from '../runtime/audio.mjs';
import { completionAt, insertStatement, offsetAt, setFirstColor, statementNames, stepFrame, writeStatementSetting } from './editor-tools.mjs';
import { cueFields, keyProperties, materials, variantCues } from '../runtime/spec.mjs';
import { exportEffect, layoutFrames } from './export-assets.mjs';
import { runtimeMarkers, serializeRuntime } from '../runtime/runtime.mjs';
import { drawSampleScene, examples, sampleScene } from './samples.mjs';
import { decodeSpritePages, importSpriteFiles, readPng, replaceSpriteSource, spritePath, spriteStore } from './sprite-project.mjs';
import { spriteGenStates } from './sprite-gen.mjs';
import { resolveSpriteEdit } from '../runtime/sprites.mjs';
import { spriteEditor } from './sprite-editor.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';

const get = (id) => document.getElementById(id);
const source = get('source');
const terrain = get('terrain');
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
const examplePath = (name) => `/examples/${name}.gspec`;
const defaultExamplePath = examplePath('thunder_domain');
get('example-picker').append(...Object.entries(examples).map(([name, sample]) => new Option(sample.title, name)));

let example = '';
let effect;
let storm;
let timeline;
let previewScene;
let samples;
let rightSamples;
let mixStats;
let soloCue;
let valid = false;
let origin = defaultOrigin;
let position = 0;
let duration = 0;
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
const retiredSprites = [];
let sampleNotice = '';
let transparent = false;
let startAtBeginning = false;
let diagnostic;
let inputValues = {};
let exportJob;
let selectedCue = 0;
let activeVariant = 'base';
let alternateVariant;
let previewMaterial = '';
let previewEvent = '';
let gameEvent;
const projectFiles = projectEditor(source, (text) => {
  source.value = text;
  compile();
}, defaultExamplePath);
const sprites = spriteStore(projectFiles.hasProject);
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
  onChange(path, data) {
    const visible = spriteAssets.get(path);
    if (visible) {
      spriteAssets.set(path, { ...visible, clip: resolveSpriteEdit(data.clip, data.edit) });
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
get('sprite-import').elements.files.addEventListener('change', async (event) => {
  const field = event.target;
  const manifest = [...field.files].find(({ name }) => /\.json$/i.test(name));
  const picker = field.form.elements.state;
  picker.replaceChildren();
  picker.parentElement.hidden = true;
  if (!manifest || manifest.size > 1024 * 1024) return;
  try {
    const states = spriteGenStates(JSON.parse(await manifest.text()));
    if (![...field.files].includes(manifest)) return;
    picker.replaceChildren(...states.map((name) => new Option(name)));
    picker.parentElement.hidden = !states.length;
  } catch {
    // The import form reports malformed descriptors on submission.
  }
});

get('sprite-import').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const output = get('sprite-status');
  const submit = form.querySelector('button[type=submit]');
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    const name = form.elements.name.value.trim();
    const path = spritePath(name);
    const incoming = await importSpriteFiles([...form.elements.files.files], { name, fps: Number(form.elements.fps.value), state: form.elements.state.value });
    const before = form.elements.replace.checked ? await sprites.load(path, { refresh: projectFiles.hasProject() }) : undefined;
    const { data, lost, added } = before ? replaceSpriteSource(before.data, incoming) : { data: incoming, lost: 0, added: 0 };
    const asset = await decodeSpritePages(data);
    try { await sprites.save(path, data, before?.revision); }
    catch (error) { asset.images.forEach((image) => image.close()); throw error; }
    const old = spriteAssets.get(path);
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
    if (!projectFiles.hasProject()) download(JSON.stringify(data), 'application/json', path.split('/').at(-1));
    output.value = `${path} · ${asset.clip.frames.length}프레임${lost || added ? ` · 편집 조정 ${lost} · 새 원본 ${added}` : ''}`;
  } catch (error) {
    output.value = error.message;
  } finally {
    submit.disabled = false;
  }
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
}

function syncScroll() {
  get('highlight').scrollTop = source.scrollTop;
  get('highlight').scrollLeft = source.scrollLeft;
  get('gutter').scrollTop = source.scrollTop;
}

function highlightSource() {
  const tokenPattern = new RegExp(`//[^\\n]*|\\b(?:${statementNames.join('|')})\\b|\\b\\w+(?==)|#[\\da-f]{6}\\b|\\$[\\w-]+|\\b\\d+(?:\\.\\d+)?(?:tiles/s|tiles|ms|Hz|px(?:/s2?)?|deg(?:/s)?|%)?|\\b(?:sine|triangle)\\b`, 'gi');
  const fragment = document.createDocumentFragment();
  let previous = 0;

  for (const token of source.value.matchAll(tokenPattern)) {
    const value = token[0];
    const span = document.createElement('span');
    if (value.startsWith('//')) span.className = 'syntax-comment';
    else if (statementNames.includes(value)) span.className = 'syntax-keyword';
    else if (source.value[token.index + value.length] === '=') span.className = 'syntax-config';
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
  if (!samples || !duration) return;

  const columns = Math.max(1, Math.round(width * samples.length / sampleRate / duration));
  context.fillStyle = '#244039';
  context.fillRect(0, 6, columns, height - 12);
  context.strokeStyle = '#84ddba';
  context.beginPath();

  for (let column = 0; column < columns; column++) {
    const start = Math.floor(column * samples.length / columns);
    const end = Math.ceil((column + 1) * samples.length / columns);
    let peak = 0;
    for (let index = start; index < end; index++) peak = Math.max(peak, Math.abs(samples[index]), Math.abs(rightSamples?.[index] ?? 0));

    const amplitude = Math.min(height / 2, 1 + peak * height * 0.9);
    context.moveTo(column + 0.5, height / 2 - amplitude);
    context.lineTo(column + 0.5, height / 2 + amplitude);
  }

  context.stroke();
}

function render() {
  let phase = '지형 미리보기';
  const metrics = get('effect-metrics');
  metrics.hidden = !timeline;
  if (timeline) {
    if (!transparent) drawSampleScene(terrain, previewScene, origin, position);
    const { active, total, particles, omittedParticles } = drawCueEffects(terrain, timeline, position * 1000, { transparent, sprites: spriteAssets });
    const particleMetric = particles == null ? '' : ` · 파편 ${particles}/${particles + omittedParticles}`;
    const stats = `시각 ${active}/${total}${particleMetric} · 최대 동시 발음 ${mixStats.voices}/${timeline.voiceLimit} · 생략 ${mixStats.dropped} · 합친 반복음 ${mixStats.merged ?? 0} · 보정 전 피크 ${Math.round(mixStats.peak * 100)}%`;
    if (metrics.value !== stats) metrics.value = stats;
    phase = timeline.loop ? '반복 타임라인' : '이펙트 타임라인';
  } else if (storm) {
    drawStorm(terrain, effect, storm, position, { transparent });
    if (position < storm.first) phase = '전하 축적';
    else if (position < storm.last + 0.16) phase = '광역 낙뢰';
    else phase = position < storm.lastArrival + effect.pulse.duration / 1000 ? '지면 전류' : '잔광';
  } else if (effect?.cinematic) {
    drawCinematic(terrain, effect, position, origin, { transparent });
    const { windup, hitstop } = effect.cinematic;
    const elapsed = position * 1000 - windup;
    const travel = pulseDuration(effect.pulse, origin) * 1000 - effect.pulse.duration;
    phase = elapsed < 0 ? '충전' : elapsed <= hitstop ? '타격' : elapsed < hitstop + travel ? '지형 전파' : '잔향';
  } else {
    drawTerrain(terrain, effect?.pulse, position, origin, { transparent });
  }
  const badge = get('stage-phase');
  if (badge.textContent !== phase) badge.textContent = phase;
  scrub.value = String(position);
  get('time').value = `${position.toFixed(2)} / ${duration.toFixed(2)}초`;
  get('tracks').style.setProperty('--progress', duration ? `${100 * position / duration}%` : '0%');
}

function updateTimeline() {
  const cinematic = effect?.cinematic;
  const visualDuration = timeline ? timeline.duration / 1000 : storm?.duration ?? (cinematic ? cinematicDuration(effect, origin) : effect ? pulseDuration(effect.pulse, origin) : 0);
  duration = Math.max(visualDuration, (samples?.length ?? 0) / sampleRate);
  scrub.max = String(duration);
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
  const marks = timeline ? effect.cues.flatMap((cue, index) => {
    const event = timeline.events.find(({ id }) => id.startsWith(`${index}:`));
    if (!event) return [];
    const marker = document.createElement('button');
    marker.type = 'button';
    marker.style.left = `${100 * event.time / 1000 / duration}%`;
    marker.setAttribute('aria-label', cue.name || `레이어 ${index + 1}`);
    marker.setAttribute('aria-pressed', String(index === selectedCue));
    marker.addEventListener('click', () => selectCue(index, true));
    return [marker];
  }) : [...new Set(storm?.strikes.map(({ time }) => time) ?? [])].slice(0, 160).map((time) => {
    const marker = document.createElement('i');
    marker.style.left = `${100 * time / duration}%`;
    return marker;
  });
  get('cue-markers').replaceChildren(...marks);
  get('impact-markers').replaceChildren(...(timeline?.impacts ?? []).map((impact) => {
    const marker = document.createElement('i');
    marker.style.left = `${impact.at / 10 / duration}%`;
    marker.style.width = `${impact.hold / 10 / duration}%`;
    return marker;
  }));
  drawWaveform();
  render();
}

function spriteClipMap(assets) {
  return Object.fromEntries([...assets].map(([path, { clip }]) => [path, clip]));
}

function prepareScene(draft = effect, nextOrigin = origin, fetchSprites = true) {
  const nextStorm = draft.storm ? planStorm(draft, nextOrigin) : undefined;
  const cues = variantCues(draft, activeVariant);
  const triggers = [...new Set((cues ?? []).map(({ when }) => when).filter((name) => name !== 'any'))];
  if (!triggers.includes(previewEvent)) previewEvent = '';
  const triggerPicker = get('preview-event');
  triggerPicker.replaceChildren(new Option('전체', ''), ...triggers.map((name) => new Option(name)));
  triggerPicker.value = previewEvent;
  triggerPicker.disabled = !triggers.length;
  get('preview-material').disabled = !cues?.some(({ material }) => material !== 'any');
  get('preview-material').value = previewMaterial;
  const nextPreview = sceneFromGameEvent(gameEvent, { ...sampleScene(draft, nextOrigin), event: previewEvent, material: previewMaterial });
  const nextTimeline = draft.timeline ? planTimeline(draft, nextPreview, inputValues, { variant: activeVariant, spriteClips: spriteClipMap(spriteAssets) }) : undefined;
  const mix = nextTimeline ? mixTimelineChannels(nextTimeline, sampleRate, audioAssets) : {
    left: nextStorm ? synthesizeStorm(draft, nextStorm.strikes, sampleRate) : synthesizeEffect(draft, sampleRate),
  };
  effect = draft;
  origin = nextOrigin;
  storm = nextStorm;
  timeline = nextTimeline;
  previewScene = nextPreview;
  ({ left: samples, right: rightSamples } = mix);
  mixStats = mix;
  loadAudioAssets(++audioLoad);
  if (fetchSprites) loadSprites(++spriteLoad);
}

async function loadSprites(generation) {
  const paths = [...new Set((timeline?.events ?? []).filter(({ visual }) => visual === 'sprite').map(({ sprite }) => sprite))];
  const missing = paths.filter((path) => !spriteAssets.has(path));
  preparingSprites = Boolean(missing.length);
  get('sprite-errors').value = '';
  if (!preparingSprites) return;
  const results = await Promise.allSettled(missing.map(async (path) => {
    const { data } = await sprites.load(path);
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
  const paths = [...new Set((timeline?.events ?? [])
    .map(({ sample }) => sample).filter((path) => path && !audioAssets.has(path)))];
  preparingAudio = paths.length > 0;
  sampleNotice = '';
  audioStatus.hidden = true;
  if (!preparingAudio) return;
  const results = await Promise.allSettled(paths.map(async (path) => {
    const response = await fetch(`/api/project/audio?path=${encodeURIComponent(path)}`);
    if (!response.ok) throw new Error(path);
    audioAssets.set(path, decodePCM16Wav(await response.arrayBuffer()));
  }));
  if (generation !== audioLoad) return;
  const missing = paths.filter((_, index) => results[index].status === 'rejected');
  sampleNotice = missing.length ? `WAV 파일을 열 수 없습니다 · ${missing.join(', ')}` : '';
  audioStatus.textContent = sampleNotice;
  audioStatus.hidden = !sampleNotice;
  preparingAudio = false;
  mixStats = mixTimelineChannels(timeline, sampleRate, audioAssets);
  ({ left: samples, right: rightSamples } = mixStats);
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
  play.disabled = !valid || preparingAudio || preparingSprites;
  saveAudio.disabled = !valid || preparingAudio || !samples?.length;
  scrub.disabled = !valid;
  get('previous-frame').disabled = !valid;
  get('next-frame').disabled = !valid;
  get('effect-color').disabled = !valid || activeVariant !== 'base' || !explicitColor();
  get('export-assets').disabled = !valid || preparingAudio || preparingSprites || (timeline?.events.some(({ visual, sprite }) => visual === 'sprite' && !spriteAssets.has(sprite)) ?? false);
  get('sprite-use').disabled = !valid || !timeline || !loadedSprite;
  play.classList.toggle('playing', playing);
  get('play-label').textContent = playing ? '일시정지' : startAtBeginning ? '처음부터 재생' : '재생';
}

function explicitColor() {
  return /^[ \t]*[^/\n]*?\bcolor=(#[\da-f]{6})\b/im.exec(source.value)?.[1];
}

function showCueProperties() {
  const panel = get('layer-panel');
  const selector = get('cue-picker');
  const container = get('cue-properties');
  const cues = valid ? variantCues(effect, activeVariant) ?? [] : [];
  panel.hidden = !cues.length;
  if (!cues.length) return;
  selectedCue = Math.min(selectedCue, cues.length - 1);
  selector.replaceChildren(...cues.map((cue, index) => new Option(cue.name || `레이어 ${index + 1}`, index)));
  selector.value = String(selectedCue);
  const cue = cues[selectedCue];
  const variants = [...new Set((effect.variants ?? []).map(({ name }) => name))];
  const picker = get('variant-picker');
  picker.replaceChildren(new Option('기본', 'base'), ...variants.map((name) => new Option(name)));
  picker.value = activeVariant;
  get('compare-variant').disabled = !variants.length;
  get('compare-variant').setAttribute('aria-pressed', String(activeVariant !== 'base'));
  get('create-variant').hidden = !cue.name;
  const solo = get('solo-layer');
  solo.disabled = cue.audio === 'none';
  solo.setAttribute('aria-pressed', String(soloCue === selectedCue));
  const fields = cueFields(get('cue-group').value).map((field) => {
    const label = document.createElement('label');
    const control = document.createElement(field.choices ? 'select' : 'input');
    if (field.choices) {
      control.replaceChildren(...field.choices.map((choice) => new Option(choice, choice)));
    } else if (field.key === 'color') {
      control.type = 'color';
    } else if (field.min !== undefined && !String(cue[field.key]).startsWith('$')) {
      control.type = 'number';
      control.min = field.min;
      control.max = field.max;
      control.step = field.integer ? '1' : 'any';
    }
    control.value = cue[field.key] ?? '';
    control.disabled = activeVariant !== 'base' && !cue.name;
    label.append(`${field.key}${field.unit ? ` (${field.unit})` : ''}`, control);
    control.addEventListener('change', () => {
      if (!control.value || !control.checkValidity()) return;
      const suffix = control.type === 'number' ? field.unit ?? '' : '';
      editVariantCue(cue, field.key, control.value + suffix);
    });
    return label;
  });
  container.replaceChildren(...fields);
  showKeyframes(cue);
}

function editVariantCue(cue, key, value) {
  if (activeVariant === 'base') {
    editCue(cue, key, value);
    return;
  }
  const row = effect.variants.find(({ name, cue: target }) => name === activeVariant && target === cue.name);
  if (row) editCue(row, key, value);
  else {
    source.value = insertStatement(source.value, `variant name=${activeVariant} cue=${cue.name} ${key}=${value}`);
    source.dispatchEvent(new Event('input'));
  }
}

function selectVariant(name) {
  activeVariant = name;
  if (name !== 'base') alternateVariant = name;
  stopPlayback();
  prepareScene();
  showPreviewFrame();
  showCueProperties();
}

function showKeyframes(cue) {
  const container = get('keyframes');
  const form = get('add-keyframe');
  form.hidden = !cue.name;
  const units = Object.fromEntries(cueFields().map(({ key, unit }) => [key, unit ?? '']));
  const rows = (effect.keyframes ?? []).filter((key) => key.cue === cue.name).map((key) => {
    const row = document.createElement('label');
    const field = document.createElement('input');
    field.type = 'number';
    field.step = 'any';
    field.value = key.value;
    field.addEventListener('change', () => {
      if (field.value) editCue(key, 'value', field.value + units[key.property]);
    });
    row.append(`${key.property} · ${key.at}ms · ${key.ease}`, field);
    return row;
  });
  container.replaceChildren(...rows);
}

function editCue(cue, key, value) {
  source.value = writeStatementSetting(source.value, cue.line, key, value);
  source.dispatchEvent(new Event('input'));
}

function selectCue(index, seek) {
  selectedCue = index;
  get('layer-panel').open = true;
  showCueProperties();
  if (seek && timeline) {
    stopPlayback();
    const event = timeline.events.find(({ id }) => id.startsWith(`${index}:`));
    if (event) position = Math.min(duration, (event.time + Math.min(32, event.lifetime / 2)) / 1000);
    startAtBeginning = false;
    updateControls();
  }
  updateTimeline();
}

function showInputs() {
  const fields = Object.entries(effect.inputs ?? {}).map(([name, input]) => {
    const label = document.createElement('label');
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(input.min);
    slider.max = String(input.max);
    slider.step = Number.isInteger(input.min) && Number.isInteger(input.max) ? '1' : 'any';
    slider.value = String(inputValues[name] ?? input.default);
    const value = document.createElement('output');
    value.value = slider.value;
    slider.addEventListener('change', () => {
      if (!valid) return;
      inputValues[name] = Number(slider.value);
      stopPlayback();
      prepareScene();
      showPreviewFrame();
    });
    slider.addEventListener('input', () => { value.value = slider.value; });
    label.append(name, slider, value);
    return label;
  });
  get('preview-inputs').replaceChildren(...fields);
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
}

function compile() {
  stopPlayback();
  highlightSource();

  try {
    const parsed = parseSpec(source.value);
    const changed = parsed.name !== effect?.name;
    const nextOrigin = changed ? (parsed.storm || parsed.timeline ? stormOrigin : defaultOrigin) : origin;
    if (changed) {
      inputValues = {};
      selectedCue = 0;
      soloCue = undefined;
      activeVariant = 'base';
      alternateVariant = undefined;
      previewMaterial = examples[parsed.name]?.material ?? '';
      previewEvent = '';
      gameEvent = undefined;
      get('game-event-input').value = '';
    }
    if (!parsed.variants?.some(({ name }) => name === activeVariant)) activeVariant = 'base';
    prepareScene(parsed, nextOrigin);
    valid = true;
    diagnostic = undefined;
    get('filename').textContent = `${effect.name}.gspec`;
    get('effect-title').textContent = examples[effect.name]?.title ?? effect.name;
    get('effect-description').textContent = examples[effect.name]?.description ?? '이펙트와 소리를 코드로 정의하고 타임라인에서 확인합니다.';
    get('example-picker').value = Object.hasOwn(examples, effect.name) ? effect.name : '';
    setStatus('ready', '컴파일 완료');
    showInputs();
    showPreviewFrame();
  } catch (error) {
    valid = false;
    diagnostic = error instanceof SpecError ? error : undefined;
    setStatus('error', error instanceof SpecError ? `${error.line}:${error.column} · ${error.message}` : error.message);
  }

  showCueProperties();
  updateControls();
}

async function togglePlayback() {
  if (!valid || preparingAudio) return;
  if (playing) {
    stopPlayback();
    return;
  }

  if (startAtBeginning || position >= duration - 0.001) position = 0;
  startAtBeginning = false;
  playing = true;
  const currentRun = ++run;
  updateControls();
  audioStatus.textContent = sampleNotice;
  audioStatus.hidden = !sampleNotice;

  const audition = timeline && soloCue !== undefined ? mixTimelineChannels(timeline, sampleRate, audioAssets, { solo: soloCue })
    : { left: samples, right: rightSamples };
  if (audition.left.length) try {
    if (!audioContext) {
      audioContext = new AudioContext();
      volume = audioContext.createGain();
      volume.gain.value = muted ? 0 : previewVolume;
      volume.connect(audioContext.destination);
    }

    await audioContext.resume();
    if (currentRun !== run) return;

    if (position < audition.left.length / sampleRate) {
      const buffer = audioContext.createBuffer(audition.right ? 2 : 1, audition.left.length, sampleRate);
      buffer.copyToChannel(audition.left, 0);
      if (audition.right) buffer.copyToChannel(audition.right, 1);
      player = audioContext.createBufferSource();
      player.buffer = buffer;
      player.loop = Boolean(timeline?.loop);
      player.connect(volume);
      player.start(0, position);
    }
  } catch {
    if (currentRun !== run) return;
    audioStatus.textContent = '브라우저에서 오디오를 재생할 수 없습니다. WAV로 저장해 들을 수 있습니다.';
    audioStatus.hidden = false;
  }

  const start = performance.now() - position * 1000;
  const frame = (now) => {
    position = timeline ? playheadTime(timeline, now - start) / 1000 : Math.min(duration, (now - start) / 1000);
    render();
    if (position >= duration) stopPlayback();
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
  return [effect.name, activeVariant === 'base' ? '' : activeVariant, previewMaterial, previewEvent].filter(Boolean).join('--');
}

function exportLayout() {
  const values = new FormData(get('export-form'));
  const width = Number(values.get('width'));
  const height = Number(values.get('height'));
  const pivot = timeline ? previewScene.origin : { x: origin * tile + 6, y: ground[origin] };
  const layout = layoutFrames({
    name: outputName(), width, height, duration, fps: Number(values.get('fps')), mode: values.get('mode'),
    pivot: { x: Math.round(pivot.x / 360 * width), y: Math.round(pivot.y / 200 * height) },
  });
  if (timeline) layout.selection = { variant: activeVariant, material: previewMaterial || null, event: previewEvent || null };
  return layout;
}

function describeExport() {
  if (exportJob) return;
  const output = get('export-status');
  try {
    const layout = exportLayout();
    output.value = `${layout.frames.length}프레임 · PNG ${layout.pages.length}개 · 투명 배경`;
  } catch (error) {
    output.value = error.message;
  }
}

async function runtimeMedia(effect, assets, signal) {
  const definitions = [...effect.cues, ...(effect.variants ?? []).map(({ overrides }) => overrides)];
  const clips = spriteClipMap(assets);
  const spriteFiles = {};
  const audioFiles = {};
  const files = [];
  const spritePaths = new Set(definitions.map(({ sprite }) => sprite).filter(Boolean));
  const soundPaths = new Set(definitions.flatMap(({ sample, sampleSet }) => [sample, ...(sampleSet ?? [])]).filter(Boolean));
  for (const path of spritePaths) {
    signal.throwIfAborted();
    const { data } = await sprites.load(path);
    clips[path] ??= resolveSpriteEdit(data.clip, data.edit);
    spriteFiles[path] = data.images.map((value, i) => {
      const name = `media/${path.slice(0, -'.sprite.json'.length)}-${i + 1}.png`;
      files.push({ name, bytes: Uint8Array.from(atob(value), (byte) => byte.charCodeAt(0)) });
      return name;
    });
  }
  for (const path of soundPaths) {
    const response = await fetch(`/api/project/audio?path=${encodeURIComponent(path)}`, { signal });
    if (!response.ok) throw new Error(`WAV 파일을 열 수 없습니다 · ${path}`);
    const name = `media/wav/${path}`;
    audioFiles[path] = name;
    files.push({ name, bytes: new Uint8Array(await response.arrayBuffer()) });
  }
  return { spriteClips: Object.fromEntries([...spritePaths].map((path) => [path, clips[path]])), spriteFiles, audioFiles, files };
}

async function runExport(event) {
  event.preventDefault();
  if (!valid || preparingAudio || preparingSprites || exportJob) return;
  const output = get('export-status');
  const button = get('export-run');
  const includeStems = new FormData(event.currentTarget).has('stems');
  const current = { effect, origin, samples, rightSamples, storm, timeline, sprites: new Map(spriteAssets),
    variant: activeVariant, inputs: { ...inputValues }, scene: previewScene, audioAssets: new Map(audioAssets) };
  const options = { transparent: true };
  const draw = (canvas, time) => {
    if (current.timeline) drawCueEffects(canvas, current.timeline, time * 1000, { ...options, sprites: current.sprites });
    else if (current.storm) drawStorm(canvas, current.effect, current.storm, time, options);
    else if (current.effect.cinematic) drawCinematic(canvas, current.effect, time, current.origin, options);
    else drawTerrain(canvas, current.effect.pulse, time, current.origin, options);
  };
  const controller = new AbortController();
  try {
    const layout = exportLayout();
    exportJob = controller;
    button.disabled = true;
    const media = current.timeline ? await runtimeMedia(current.effect, current.sprites, controller.signal) : { files: [] };
    const runtime = current.timeline ? serializeRuntime(current.effect, { ...current, ...media }) : undefined;
    if (runtime?.spriteClips) layout.markers = runtimeMarkers(current.timeline, runtime.spriteClips);
    if (current.timeline && includeStems) {
      const { stems } = mixTimelineChannels(current.timeline, sampleRate, current.audioAssets, { includeStems: true });
      for (const [name, { left, right }] of stems) media.files.push({ name: `audio/stems/${name}.wav`, bytes: new Uint8Array(encodeWav(left, sampleRate, right)) });
    }
    const archive = await exportEffect(layout, draw, {
      audio: current.samples?.length ? encodeWav(current.samples, sampleRate, current.rightSamples) : undefined,
      runtime,
      files: media.files,
      signal: controller.signal,
      progress: (completed, total) => { output.value = `렌더링 ${completed} / ${total}`; },
    });
    const name = `${layout.name}.zip`;
    if (!await projectFiles.saveBundle(name, archive, controller.signal)) download(archive, 'application/zip', name);
    output.value = `내보내기 완료 · ${name}`;
  } catch (error) {
    output.value = controller.signal.aborted ? '내보내기가 취소되었습니다.' : error.message;
  } finally {
    exportJob = undefined;
    for (const image of retiredSprites.splice(0)) image.close();
    button.disabled = false;
  }
}

source.addEventListener('input', compile);
get('game-event-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!timeline || !valid) return;
  const output = get('game-event-status');
  try {
    const input = get('game-event-input').value.trim();
    const next = input ? JSON.parse(input) : undefined;
    sceneFromGameEvent(next);
    gameEvent = next;
    stopPlayback();
    prepareScene();
    showPreviewFrame();
    output.value = gameEvent ? '게임 이벤트 적용' : '샘플 입력 복원';
  } catch (error) {
    output.value = error.message;
  }
});
get('preview-material').replaceChildren(new Option('전체', ''), ...materials.map((name) => new Option(name)));
for (const [id, setValue] of [['preview-material', (value) => { previewMaterial = value; }],
  ['preview-event', (value) => { previewEvent = value; }]]) {
  get(id).addEventListener('change', (event) => {
    if (!valid || !timeline) return;
    setValue(event.target.value);
    stopPlayback();
    prepareScene();
    showPreviewFrame();
  });
}
get('cue-picker').addEventListener('change', (event) => selectCue(Number(event.target.value), true));
get('cue-group').addEventListener('change', showCueProperties);
get('variant-picker').addEventListener('change', (event) => selectVariant(event.target.value));
get('compare-variant').addEventListener('click', () => {
  const fallback = effect.variants.find(({ name }) => name === alternateVariant) ?? effect.variants[0];
  selectVariant(activeVariant === 'base' ? fallback.name : 'base');
});
get('create-variant').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = new FormData(event.target).get('name');
  const cue = effect?.cues?.[selectedCue];
  if (!valid || !cue?.name || name === 'base') return;
  if (effect.variants?.some((row) => row.name === name)) selectVariant(name);
  else {
    activeVariant = alternateVariant = name;
    source.value = insertStatement(source.value, `variant name=${name} cue=${cue.name}`);
    source.dispatchEvent(new Event('input'));
  }
  event.target.reset();
});
get('solo-layer').addEventListener('click', () => {
  stopPlayback();
  soloCue = soloCue === selectedCue ? undefined : selectedCue;
  startAtBeginning = true;
  showCueProperties();
  updateControls();
});
get('key-property').replaceChildren(...keyProperties.map((name) => new Option(name)));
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
  if (event.key !== 'Tab' || event.shiftKey || source.selectionStart !== source.selectionEnd) return;
  const completion = completionAt(source.value, source.selectionStart);
  if (!completion) return;
  event.preventDefault();
  source.setRangeText(completion.value, completion.start, completion.end, 'end');
  source.dispatchEvent(new Event('input'));
});
get('go-to-error').addEventListener('click', () => {
  if (!diagnostic) return;
  const offset = offsetAt(source.value, diagnostic.line, diagnostic.column);
  source.focus();
  source.setSelectionRange(offset, offset);
});
play.addEventListener('click', togglePlayback);
reset.addEventListener('click', () => {
  source.value = projectFiles.resetText() || example;
  compile();
  source.focus();
});
get('example-picker').addEventListener('change', async (event) => {
  const name = event.target.value;
  if (!Object.hasOwn(examples, name)) return;
  if (!await projectFiles.openExample(examplePath(name))) {
    event.target.value = Object.hasOwn(examples, effect?.name) ? effect.name : '';
  }
});
scrub.addEventListener('input', () => {
  startAtBeginning = false;
  stopPlayback();
  position = Number(scrub.value);
  render();
});
get('stage').addEventListener('click', (event) => {
  if (!valid) return;
  const bounds = terrain.getBoundingClientRect();
  origin = event.detail === 0 ? (storm ? stormOrigin : defaultOrigin) : tileAt((event.clientX - bounds.left) / bounds.width);
  stopPlayback();
  if (effect?.storm || effect?.timeline) prepareScene();
  showPreviewFrame();
});
mute.addEventListener('click', () => {
  muted = !muted;
  if (volume) volume.gain.value = muted ? 0 : previewVolume;
  mute.textContent = muted ? '소리 켜기' : '음소거';
  mute.setAttribute('aria-pressed', String(muted));
});
function setBackground(background) {
  transparent = background !== 'scene';
  get('preview-background').value = background;
  get('transparent-preview').setAttribute('aria-pressed', String(transparent));
  get('stage-frame').toggleAttribute('data-transparent', transparent);
  get('stage-frame').dataset.background = background;
  render();
}
get('transparent-preview').addEventListener('click', () => setBackground(transparent ? 'scene' : 'checker'));
get('preview-background').addEventListener('change', (event) => setBackground(event.target.value));
get('effect-volume').addEventListener('input', (event) => {
  previewVolume = Number(event.target.value) / 100;
  if (volume && !muted) volume.gain.value = previewVolume;
});
get('effect-color').addEventListener('change', (event) => {
  source.value = setFirstColor(source.value, event.target.value);
  source.dispatchEvent(new Event('input'));
});
get('export-assets').addEventListener('click', () => {
  describeExport();
  get('export-dialog').showModal();
});
get('export-form').addEventListener('input', describeExport);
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
for (const [button, direction] of [['previous-frame', -1], ['next-frame', 1]]) {
  get(button).addEventListener('click', () => {
    stopPlayback();
    startAtBeginning = false;
    position = stepFrame(position, direction, duration);
    updateControls();
    render();
  });
}
saveSpec.addEventListener('click', () => {
  const filename = get('filename').textContent;
  if (!projectFiles.saveCode(filename)) download(source.value, 'text/plain', filename);
});
saveAudio.addEventListener('click', () => {
  const data = encodeWav(samples, sampleRate, rightSamples);
  const filename = `${outputName()}.wav`;
  if (!projectFiles.saveOutput(filename, data, 'audio/wav')) download(data, 'audio/wav', filename);
});
window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 's' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    if (!saveSpec.disabled) saveSpec.click();
    return;
  }
  if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.repeat) return;
  event.preventDefault();
  togglePlayback();
});

reset.disabled = true;
saveSpec.disabled = true;
render();

try {
  const response = await fetch(defaultExamplePath);
  if (!response.ok) throw new Error('예제 파일을 불러올 수 없습니다.');
  example = await response.text();
  source.value = example;
  reset.disabled = false;
  compile();
  await projectFiles.connect();
  if (projectFiles.hasProject()) {
    const tool = await fetch('/api/project/tools/sprite-gen').catch(() => null);
    get('sprite-tool-form').hidden = !tool?.ok;
  }
} catch (error) {
  setStatus('error', error.message);
} finally {
  source.disabled = false;
  saveSpec.disabled = false;
}
