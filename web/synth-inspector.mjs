import { synthStageSamples } from '../runtime/audio.mjs';
import { auditSound } from '../runtime/audio-processing.mjs';
import { designedLength } from '../runtime/sound-design.mjs';

const label = { full: '전체', attack: '첫 타격', body: '본체', tail: '잔향' };

export function synthInspector(element, { rate, apply, stopTimeline }) {
  const picker = element.querySelector('select');
  const wave = element.querySelector('canvas');
  const result = element.querySelector('output');
  const buttons = element.querySelectorAll('button');
  let event, assets, playable = false, audio, current, token = 0;
  let samples = new Float32Array(0);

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
    samples = synthStageSamples(event, picker.value, rate, assets);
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
    const issues = [info.silent && '무음', info.sharpStart && '급격한 시작', info.bright && '강한 고역', info.clipped && '클리핑 ' + info.clipped + '개'];
    result.value = [label[picker.value], Math.round(info.durationMs) + 'ms', '피크 ' + Math.round(info.peak * 100) + '%',
      '고역 에너지 ' + Math.round(info.highShare * 100) + '%', ...issues.filter(Boolean)].join(' · ');
    buttons[0].disabled = !samples.length;
    buttons[1].disabled = !playable;
  }

  picker.addEventListener('change', () => { stop(); draw(); });
  element.addEventListener('toggle', () => { if (element.open) draw(); else stop(); });
  buttons[0].addEventListener('click', async () => {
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
      node.connect(audio.destination);
      node.onended = () => {
        node.disconnect();
        if (current === node) current = undefined;
      };
      node.start();
    } catch (error) { result.value = error.message; }
  });
  buttons[1].addEventListener('click', () => { if (playable) apply(picker.value); });

  return {
    stop,
    update(next, sources, canApply) {
      const changed = next !== event || canApply !== playable || element.hidden;
      if (next !== event) stop();
      event = next;
      assets = sources;
      playable = canApply;
      element.hidden = !event || !designedLength(event);
      if (changed && !element.hidden) draw();
    },
  };
}
