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
};

const parameters = {
  pulse: ['color', 'speed', 'duration', 'width'],
  sound: ['wave', 'from', 'to', 'duration', 'noise'],
  cinematic: ['windup', 'hitstop', 'shake', 'sparks', 'afterglow'],
  storm: ['bolts', 'reach', 'stagger', 'forks'],
};

const integerSettings = new Set(['sparks', 'bolts', 'reach', 'forks']);

export class SpecError extends Error {
  constructor(line, message) {
    super(message);
    this.line = line;
  }
}

function parseValue(key, value, line) {
  if (key === 'color') {
    if (/^#[\da-f]{6}$/i.test(value)) return value;
    throw new SpecError(line, 'color는 #RRGGBB 형식이어야 합니다.');
  }

  if (key === 'wave') {
    if (value === 'sine' || value === 'triangle') return value;
    throw new SpecError(line, 'wave는 sine 또는 triangle이어야 합니다.');
  }

  const [min, max, unit] = ranges[key];
  const numericPart = unit ? value.slice(0, -unit.length) : value;
  const number = Number(numericPart);

  if (!value.endsWith(unit) || !/^\d+(\.\d+)?$/.test(numericPart) || number < min || number > max ||
      (integerSettings.has(key) && !Number.isInteger(number))) {
    throw new SpecError(line, `${key}에는 ${min}–${max}${unit} 범위의 값을 입력하세요.`);
  }

  return number;
}

export function parseSpec(source) {
  const lines = source.split(/\r?\n/)
    .map((text, index) => ({ text: text.replace(/(^|\s)\/\/.*$/, '').trim(), number: index + 1 }))
    .filter((line) => line.text);
  const header = lines.shift();
  const match = header?.text.match(/^effect\s+([a-z][\w-]*)\s*\{$/i);

  if (!match) throw new SpecError(header?.number ?? 1, '첫 줄에 effect 이름 { 을 입력하세요.');

  const effect = { name: match[1] };
  const footer = lines.pop();

  if (footer?.text !== '}') {
    throw new SpecError(footer?.number ?? header.number, '끝에 닫는 중괄호 } 가 필요합니다.');
  }

  const commands = [];
  for (const { text, number } of lines) {
    const words = text.split(/\s+/);
    if (/^\w+=/.test(words[0]) && commands.length) {
      commands.at(-1).assignments.push(...words.map((word) => ({ word, line: number })));
    } else {
      const [name, ...assignments] = words;
      commands.push({ name, line: number, assignments: assignments.map((word) => ({ word, line: number })) });
    }
  }

  for (const { name: command, line, assignments } of commands) {
    const keys = Object.hasOwn(parameters, command) ? parameters[command] : undefined;
    if (!keys) throw new SpecError(line, `지원하는 명령은 ${Object.keys(parameters).join(', ')}입니다. 입력값: ${command}`);
    if (effect[command]) throw new SpecError(line, `${command} 명령은 한 번만 사용할 수 있습니다.`);

    const values = {};

    for (const { word, line: number } of assignments) {
      const pair = word.match(/^(\w+)=([^=]+)$/);
      if (!pair) throw new SpecError(number, '설정은 이름=값 형식으로 입력하세요.');

      const [, key, value] = pair;
      if (!keys.includes(key)) throw new SpecError(number, `${command}에 ${key} 설정은 없습니다.`);
      if (Object.hasOwn(values, key)) throw new SpecError(number, `${key}는 한 번만 설정하세요.`);
      values[key] = parseValue(key, value, number);
    }

    const missing = keys.filter((key) => !Object.hasOwn(values, key));
    if (missing.length) throw new SpecError(line, `${missing.join(', ')} 값을 입력하세요.`);

    effect[command] = values;
  }

  for (const command of ['pulse', 'sound']) {
    if (!effect[command]) throw new SpecError(footer.number, `${command} 명령을 추가하세요.`);
  }

  if (effect.storm && !effect.cinematic) {
    throw new SpecError(commands.find(({ name }) => name === 'storm').line, 'storm에는 cinematic 명령이 필요합니다.');
  }

  return effect;
}

export function synthesize(sound, sampleRate = 44100) {
  const samples = new Float32Array(Math.round(sound.duration * sampleRate / 1000));
  let phase = 0;
  let seed = 1487;
  const noiseMix = sound.noise / 100;
  const noiseDuration = Math.min(0.045, sound.duration / 1000);

  for (let index = 0; index < samples.length; index++) {
    const time = index / sampleRate;
    const progress = index / (samples.length - 1);
    const frequency = sound.from * (sound.to / sound.from) ** progress;
    const oscillator = sound.wave === 'sine' ? Math.sin(phase) : 2 / Math.PI * Math.asin(Math.sin(phase));
    const envelope = Math.min(1, time / 0.003) * (1 - progress) ** 2;
    const noiseEnvelope = Math.min(1, time / 0.001) * Math.max(0, 1 - time / noiseDuration) ** 3;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;

    samples[index] = oscillator * envelope * (0.68 - noiseMix * 0.32) + noise * noiseEnvelope * noiseMix * 0.7;
    phase += 2 * Math.PI * frequency / sampleRate;
  }

  return samples;
}

export function synthesizeEffect(effect, sampleRate = 44100) {
  const impact = synthesize(effect.sound, sampleRate);
  if (!effect.cinematic) return impact;

  const lead = Math.round(effect.cinematic.windup * sampleRate / 1000);
  const samples = new Float32Array(lead + impact.length);
  for (let index = 0; index < lead; index++) {
    const time = index / sampleRate;
    const progress = index / lead;
    const phase = 2 * Math.PI * time * effect.sound.from * (0.44 + progress * 0.76);
    const envelope = Math.sin(progress * Math.PI) ** 1.4;
    samples[index] = envelope * (Math.sin(phase) * 0.13 + Math.sin(phase * 2.02) * 0.045 + Math.sin(phase * 3.04) * 0.022);
  }

  const echoes = [0.053, 0.097, 0.173].map((delay) => Math.round(delay * sampleRate));
  const noiseMix = effect.sound.noise / 100;
  const pitch = effect.sound.from;

  for (let index = 0; index < impact.length; index++) {
    const time = index / sampleRate;
    const progress = index / (impact.length - 1);
    const enter = Math.min(1, time * 1750);
    const tail = (1 - progress) ** 1.5;
    const metal = Math.sin(2 * Math.PI * pitch * 7.17 * time) * Math.exp(-time * 22) * 0.19;
    const shimmer = Math.sin(2 * Math.PI * pitch * 2.73 * time) * Math.sin(time * 34) * Math.exp(-time * 4.1) * 0.11;
    const body = Math.sin(2 * Math.PI * time * (effect.sound.to * 1.9 + Math.exp(-time * 5) * pitch * 0.4)) * Math.exp(-time * 4.2) * 0.23;
    const reflection = echoes.reduce((sum, delay, echo) => sum + (impact[index - delay] ?? 0) * (0.15 - echo * 0.032), 0);
    const mixed = (impact[index] * 0.8 + body + reflection + metal * noiseMix + shimmer) * tail * enter;
    samples[lead + index] = Math.tanh(mixed * 1.35);
  }

  return samples;
}

export function synthesizeStorm(effect, strikes, sampleRate = 44100) {
  const base = synthesizeEffect(effect, sampleRate);
  const crackDuration = Math.min(0.19, effect.sound.duration / 1000);
  const end = Math.round((strikes.at(-1).time + crackDuration + 0.13) * sampleRate);
  const samples = new Float32Array(Math.max(base.length, end));
  samples.set(base);

  for (const [index, strike] of strikes.entries()) {
    const offset = Math.round(strike.time * sampleRate);
    const level = index === 0 ? 0.39 : 0.19;
    const pitch = 360 + strike.tile * 19;
    let seed = 8111 + strike.tile * 167;
    let previous = 0;

    for (let sample = 0; sample < crackDuration * sampleRate; sample++) {
      const time = sample / sampleRate;
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const high = noise - previous * 0.74;
      previous = noise;
      const fade = Math.min(1, time * 2100) * (1 - time / crackDuration) ** 1.6;
      const arc = Math.sin(Math.PI * 2 * (pitch * time + 62 * (1 - Math.exp(-time * 22))));
      const bang = (high * Math.exp(-time * 39) + arc * 0.29 * Math.exp(-time * 17)) * fade;
      samples[offset + sample] += bang * level;
      samples[offset + sample + Math.round(sampleRate * 0.128)] += bang * level * 0.24;
    }
  }

  for (let index = 0; index < samples.length; index++) {
    samples[index] = Math.tanh(samples[index] * 1.12);
  }

  return samples;
}

export function encodeWav(samples, sampleRate) {
  const dataSize = samples.length * 2;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  const writeText = (offset, value) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, dataSize, true);

  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(44 + index * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }

  return view.buffer;
}
