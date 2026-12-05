import { encodeWav, parseSpec, SpecError, synthesizeEffect, synthesizeStorm } from './effect.mjs';
import { defaultOrigin, drawTerrain, ground, pulseDuration, tile, tileAt } from './terrain.mjs';
import { cinematicDuration, drawCinematic } from './cinematic.mjs';
import { drawStorm, planStorm, stormOrigin } from './storm.mjs';
import { projectEditor } from './project-ui.mjs';
import { planTimeline, playheadTime } from './timeline.mjs';
import { drawCueEffects } from './visuals.mjs';
import { decodePCM16Wav, mixTimelineAudio } from './audio.mjs';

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

let example = '';
let effect;
let storm;
let timeline;
let samples;
let valid = false;
let origin = defaultOrigin;
let position = 0;
let duration = 0;
let playing = false;
let run = 0;
let animation;
let audioContext;
let volume;
let player;
let muted = false;
const audioAssets = new Map();
let audioLoad = 0;
let preparingAudio = false;
let sampleNotice = '';
let transparent = false;
let startAtBeginning = false;
const projectFiles = projectEditor(source, (text) => {
  source.value = text;
  compile();
});

function setStatus(state, message) {
  status.dataset.state = state;
  get('status-text').textContent = message;
}

function syncScroll() {
  get('highlight').scrollTop = source.scrollTop;
  get('highlight').scrollLeft = source.scrollLeft;
  get('gutter').scrollTop = source.scrollTop;
}

function highlightSource() {
  const tokenPattern = /\/\/[^\n]*|\b(?:gspec|effect|pulse|sound|cinematic|storm|timeline|input|cue)\b|\b\w+(?==)|#[\da-f]{6}\b|\$[\w-]+|\b\d+(?:\.\d+)?(?:tiles\/s|tiles|ms|Hz|px|%)?|\b(?:sine|triangle)\b/gi;
  const fragment = document.createDocumentFragment();
  let previous = 0;

  for (const token of source.value.matchAll(tokenPattern)) {
    const value = token[0];
    const span = document.createElement('span');
    if (value.startsWith('//')) span.className = 'syntax-comment';
    else if (/^(gspec|effect|pulse|sound|cinematic|storm|timeline|input|cue)$/.test(value)) span.className = 'syntax-keyword';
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
    for (let index = start; index < end; index++) peak = Math.max(peak, Math.abs(samples[index]));

    const amplitude = Math.min(height / 2, 1 + peak * height * 0.9);
    context.moveTo(column + 0.5, height / 2 - amplitude);
    context.lineTo(column + 0.5, height / 2 + amplitude);
  }

  context.stroke();
}

function render() {
  let phase = '지형 미리보기';
  if (timeline) {
    if (!transparent) drawTerrain(terrain, undefined, 0, origin);
    drawCueEffects(terrain, timeline, position * 1000, { transparent });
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
  drawWaveform();
  render();
}

function prepareScene() {
  storm = effect.storm ? planStorm(effect, origin) : undefined;
  timeline = effect.timeline ? planTimeline(effect, {
    origin: { x: origin * tile + 6, y: ground[origin] - 2 },
    terrain: ground.map((y, index) => ({ x: index * tile + 6, y })),
    entities: [4, 9, 17, 23, 27].map((index) => ({ id: `target-${index}`, x: index * tile + 6, y: ground[index] - 12 })),
  }) : undefined;
  samples = timeline ? mixTimelineAudio(timeline, sampleRate, audioAssets)
    : storm ? synthesizeStorm(effect, storm.strikes, sampleRate) : synthesizeEffect(effect, sampleRate);
  loadAudioAssets(++audioLoad);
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
  samples = mixTimelineAudio(timeline, sampleRate, audioAssets);
  updateTimeline();
  updateControls();
}

function showPreviewFrame() {
  const cinematic = effect?.cinematic;
  startAtBeginning = Boolean(cinematic || timeline);
  position = timeline ? Math.min(timeline.duration - 1, (timeline.events[0]?.time ?? 0) + 75) / 1000
    : storm?.poster ?? (cinematic ? (cinematic.windup + cinematic.hitstop) / 1000 + 0.115 : 0);
  updateTimeline();
  updateControls();
}

function updateControls() {
  play.disabled = !valid || preparingAudio;
  saveAudio.disabled = !valid || preparingAudio || !samples?.length;
  scrub.disabled = !valid;
  play.classList.toggle('playing', playing);
  get('play-label').textContent = playing ? '일시정지' : startAtBeginning ? '처음부터 재생' : '재생';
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
    if (Boolean(parsed.storm) !== Boolean(effect?.storm)) origin = parsed.storm ? stormOrigin : defaultOrigin;
    effect = parsed;
    prepareScene();
    valid = true;
    get('filename').textContent = `${effect.name}.gspec`;
    setStatus('ready', '컴파일 완료');
    showPreviewFrame();
  } catch (error) {
    valid = false;
    setStatus('error', error instanceof SpecError ? `${error.line}:${error.column} · ${error.message}` : error.message);
  }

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

  if (samples.length) try {
    if (!audioContext) {
      audioContext = new AudioContext();
      volume = audioContext.createGain();
      volume.gain.value = muted ? 0 : 0.75;
      volume.connect(audioContext.destination);
    }

    await audioContext.resume();
    if (currentRun !== run) return;

    if (position < samples.length / sampleRate) {
      const buffer = audioContext.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples, 0);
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

source.addEventListener('input', compile);
source.addEventListener('scroll', syncScroll);
play.addEventListener('click', togglePlayback);
reset.addEventListener('click', () => {
  source.value = example;
  compile();
  source.focus();
});
scrub.addEventListener('input', () => {
  startAtBeginning = false;
  stopPlayback();
  position = Number(scrub.value);
  render();
});
get('stage').addEventListener('click', (event) => {
  const bounds = terrain.getBoundingClientRect();
  origin = event.detail === 0 ? (storm ? stormOrigin : defaultOrigin) : tileAt((event.clientX - bounds.left) / bounds.width);
  stopPlayback();
  if (effect?.storm || effect?.timeline) prepareScene();
  showPreviewFrame();
});
mute.addEventListener('click', () => {
  muted = !muted;
  if (volume) volume.gain.value = muted ? 0 : 0.75;
  mute.textContent = muted ? '소리 켜기' : '음소거';
  mute.setAttribute('aria-pressed', String(muted));
});
get('transparent-preview').addEventListener('click', (event) => {
  transparent = !transparent;
  event.currentTarget.setAttribute('aria-pressed', String(transparent));
  get('stage-frame').toggleAttribute('data-transparent', transparent);
  render();
});
saveSpec.addEventListener('click', () => {
  const filename = get('filename').textContent;
  if (!projectFiles.saveCode(filename)) download(source.value, 'text/plain', filename);
});
saveAudio.addEventListener('click', () => {
  const data = encodeWav(samples, sampleRate);
  const filename = `${effect.name}.wav`;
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
  const response = await fetch('/thunder_domain.gspec');
  if (!response.ok) throw new Error('예제 파일을 불러올 수 없습니다.');
  example = await response.text();
  source.value = example;
  reset.disabled = false;
  compile();
  await projectFiles.connect();
} catch (error) {
  setStatus('error', error.message);
} finally {
  source.disabled = false;
  saveSpec.disabled = false;
}
