import { synthStageSamples } from '../runtime/audio.mjs';
import { auditionGain, auditSound } from '../runtime/audio-processing.mjs';
import { designedLength } from '../runtime/sound-design.mjs';
import { footwearKinds, soundSurfaces, surfaceCoverage } from '../runtime/sound-materials.mjs';

const label = { full: '전체', attack: '첫 타격', body: '본체', tail: '잔향' };
const footwearLabel = { bare: '맨발', cloth: '천 신발', rubber: '고무창', boot: '부츠' };
const surfaceLabel = { stone: '돌', metal: '금속', wood: '나무', dirt: '흙', water: '물', glass: '유리', gravel: '자갈', leaves: '낙엽' };

export function synthInspector(element, { rate, apply, stopTimeline }) {
  const picker = element.querySelector('select');
  const matchLevel = element.querySelector('[data-level-match]');
  const wave = element.querySelector('canvas');
  const result = element.querySelector('output');
  const [audition, save] = element.querySelectorAll('button');
  const matrix = element.querySelector('table');
  const cells = [];
  let event, assets, combination, playable = false, audio, current, token = 0;
  let samples = new Float32Array(0);

  for (const shoe of footwearKinds) {
    const heading = document.createElement('th');
    heading.scope = 'col';
    heading.textContent = footwearLabel[shoe];
    matrix.tHead.rows[0].append(heading);
  }
  for (const surface of soundSurfaces) {
    const row = matrix.tBodies[0].insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = surfaceLabel[surface];
    row.append(heading);
    for (const shoe of footwearKinds) {
      const cell = row.insertCell();
      if (!surfaceCoverage(surface, shoe)) { cell.textContent = '미지원'; continue; }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button subtle compact';
      button.textContent = '듣기';
      button.setAttribute('aria-label', `${surfaceLabel[surface]} · ${footwearLabel[shoe]} 듣기`);
      button.addEventListener('click', () => {
        combination = { soundMaterial: surface, footwear: shoe };
        draw();
        void play();
      });
      cells.push({ surface, shoe, button });
      cell.append(button);
    }
  }

  function stop() {
    token++;
    if (current) {
      current.stop();
      current.disconnect();
      current = undefined;
    }
  }

  function draw() {
    if (!event || !element.open) return;
    const voice = combination ? { ...event, ...combination } : event;
    samples = synthStageSamples(voice, picker.value, rate, assets);
    const info = auditSound(samples, rate);
    const context = wave.getContext('2d');
    context.clearRect(0, 0, wave.width, wave.height);
    context.fillStyle = '#161D32';
    context.fillRect(0, 0, wave.width, wave.height);
    const center = wave.height / 2;
    context.fillStyle = '#39506B';
    context.fillRect(0, center, wave.width, 1);
    context.fillStyle = '#8AD2D9';
    const block = samples.length / wave.width;
    for (let x = 0; x < wave.width; x++) {
      let min = 0, max = 0;
      for (let index = Math.floor(x * block); index < Math.floor((x + 1) * block); index++) {
        min = Math.min(min, samples[index]);
        max = Math.max(max, samples[index]);
      }
      if (max || min) context.fillRect(x, center - max * center, 1, Math.max(1, (max - min) * center));
    }
    const issues = [info.silent && '무음', info.sharpStart && '급격한 시작', info.sharpEnd && '급격한 종료',
      info.bright && '강한 고역', info.clipped && '클리핑 ' + info.clipped + '개'];
    result.value = [label[picker.value], surfaceLabel[voice.soundMaterial], footwearLabel[voice.footwear], Math.round(info.durationMs) + 'ms', '피크 ' + Math.round(info.peak * 100) + '%',
      '고역 에너지 ' + Math.round(info.highShare * 100) + '%', ...issues].filter(Boolean).join(' · ');
    audition.disabled = !samples.length;
    save.disabled = !playable;
    for (const { surface, shoe, button } of cells) {
      button.setAttribute('aria-pressed', String(voice.soundMaterial === surface && voice.footwear === shoe));
    }
  }

  async function play() {
    stop();
    stopTimeline();
    const request = token;
    const voice = samples;
    if (!voice.length) return;
    try {
      audio ??= new AudioContext();
      await audio.resume();
      if (request !== token) return;
      const buffer = audio.createBuffer(1, voice.length, rate);
      buffer.copyToChannel(voice, 0);
      const node = audio.createBufferSource();
      current = node;
      node.buffer = buffer;
      const volume = audio.createGain();
      volume.gain.value = matchLevel.checked ? auditionGain(voice, rate) : 1;
      node.connect(volume);
      volume.connect(audio.destination);
      node.onended = () => {
        node.disconnect();
        volume.disconnect();
        if (current === node) current = undefined;
      };
      node.start();
    } catch (error) { result.value = error.message; }
  }

  picker.addEventListener('change', () => { stop(); draw(); });
  matchLevel.addEventListener('change', stop);
  element.addEventListener('toggle', () => { if (element.open) draw(); else stop(); });
  audition.addEventListener('click', play);
  save.addEventListener('click', () => { if (playable) apply(picker.value); });

  return {
    stop,
    update(next, sources, canApply) {
      const changed = next !== event || canApply !== playable || element.hidden;
      if (next !== event) { stop(); combination = undefined; }
      event = next;
      assets = sources;
      playable = canApply;
      element.hidden = !event || !designedLength(event);
      matrix.hidden = event?.audio !== 'step';
      if (changed && !element.hidden) draw();
    },
  };
}
