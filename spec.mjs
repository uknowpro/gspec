import { contactKinds } from './game-event.mjs';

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
  length: [1, 120000, 'ms'],
  lifetime: [1, 120000, 'ms'],
  size: [1, 2048, 'px'],
  count: [1, 500, ''],
  seed: [0, 4294967295, ''],
  opacity: [0, 100, '%'],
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
  thickness: [0.25, 128, 'px'],
  trailLength: [0, 2048, 'px'],
  bloom: [0, 128, 'px'],
  hold: [0, 2000, 'ms'],
  delay: [0, 10000, 'ms'],
  attack: [0, 10000, 'ms'],
  release: [0, 10000, 'ms'],
  cutoff: [20, 20000, 'Hz'],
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
  visualLimit: [1, 2000, ''],
  voiceLimit: [1, 128, ''],
  particleLimit: [1, 40000, ''],
  lodNear: [0, 4096, 'px'],
  lodFar: [0, 4096, 'px'],
};

export const keyProperties = ['size', 'opacity', 'bloom', 'direction', 'gain', 'pitch'];

const visualFields = ['visual', 'color', 'size', 'opacity', 'blend', 'thickness', 'trailLength', 'bloom',
  'amount', 'direction', 'cone', 'speedMin', 'speedMax', 'gravity', 'spin', 'lifeSpread', 'shape', 'sprite'];
const audioFields = ['audio', 'audioGroup', 'gain', 'gainJitter', 'pitch', 'pitchJitter', 'sample', 'sampleSet', 'delay', 'attack', 'release', 'filter', 'cutoff', 'pan', 'tune', 'sampleLoop', 'mute', 'duck', 'cooldown'];
const sharedFields = ['at', 'every', 'count', 'target', 'anchor', 'spread', 'lifetime', 'when', 'material', 'contact', 'minImpact', 'minStress',
  'facing', 'offsetX', 'offsetY', 'overlap', 'sync', 'priority', 'throughWalls', 'tileMaterial', 'speaker'];
const cueSettings = [...sharedFields, ...visualFields, ...audioFields];
export const materials = ['stone', 'metal', 'wood', 'dirt', 'water', 'glass'];

const parameters = {
  pulse: ['color', 'speed', 'duration', 'width'],
  sound: ['wave', 'from', 'to', 'duration', 'noise'],
  cinematic: ['windup', 'hitstop', 'shake', 'sparks', 'afterglow'],
  storm: ['bolts', 'reach', 'stagger', 'forks'],
  input: ['name', 'default', 'min', 'max'],
  timeline: ['length', 'loop', 'seed', 'visualLimit', 'voiceLimit', 'particleLimit', 'lodNear', 'lodFar'],
  cue: ['name', ...cueSettings],
  variant: ['name', 'cue', ...cueSettings],
  key: ['cue', 'property', 'at', 'value', 'ease'],
  impact: ['at', 'hold', 'shake', 'sync'],
};

const integerSettings = new Set(['sparks', 'bolts', 'reach', 'forks', 'count', 'seed', 'amount', 'visualLimit', 'voiceLimit', 'particleLimit', 'priority']);
const repeatable = new Set(['input', 'cue', 'variant', 'key', 'impact']);
const enumValues = {
  loop: ['true', 'false'],
  sampleLoop: ['true', 'false'],
  mute: ['true', 'false'],
  filter: ['none', 'lowpass', 'highpass'],
  target: ['origin', 'line', 'area', 'nearest', 'attached', 'screen', 'terrain', 'impact', 'propagate', 'board-line'],
  material: ['any', ...materials],
  tileMaterial: ['any', ...materials],
  throughWalls: ['true', 'false'],
  facing: ['absolute', 'relative', 'surface'],
  contact: ['any', ...contactKinds],
  overlap: ['stack', 'restart', 'ignore'],
  visual: ['none', 'ring', 'flash', 'glow', 'particles', 'trail', 'tracer', 'arc', 'bolt', 'rain', 'sprite', 'veil'],
  audio: ['none', 'impact', 'thunder', 'bell', 'rain', 'whoosh', 'sample'],
  audioGroup: ['fx', 'ambience', 'voice', 'ui'],
  blend: ['auto', 'normal', 'add', 'screen', 'multiply'],
  shape: ['streak', 'dot', 'square'],
  property: keyProperties,
  ease: ['linear', 'in', 'out', 'smooth', 'step'],
};
const optional = {
  timeline: { loop: false, seed: 1 },
  key: { ease: 'linear' },
  impact: { hold: 0, shake: 0, sync: null },
  cue: { name: '', every: 0, count: 1, target: 'origin', visual: 'none', audio: 'none', color: '#C4ABFF', lifetime: 280,
    size: 16, opacity: 100, spread: 40, gain: 80, pitch: null, sample: null, blend: 'auto', thickness: null, trailLength: null,
    bloom: null, amount: 17, direction: 0, cone: 360, speedMin: null, speedMax: null, gravity: null, spin: 0, lifeSpread: 0, shape: 'streak',
    delay: 0, attack: 1.67, release: 7.14, filter: 'none', cutoff: 1800, pan: 0, tune: 0, sampleLoop: false, mute: false,
    audioGroup: 'fx', pitchJitter: 0, gainJitter: 0, sampleSet: null, duck: 0, cooldown: 0, priority: 0,
    when: 'any', material: 'any', facing: 'absolute', offsetX: 0, offsetY: 0, overlap: 'stack', sprite: null, sync: null, anchor: null,
    contact: 'any', minImpact: 0, minStress: 0, throughWalls: false, tileMaterial: 'any', speaker: 'any' },
};

export class SpecError extends Error {
  constructor(line, message, column = 1) {
    super(message);
    this.name = 'SpecError';
    this.line = line;
    this.column = column;
  }
}

const reference = /^\$[a-z][\w-]*$/i;

export function cueFields(group) {
  const fields = group === 'visual' ? [...sharedFields, ...visualFields] : group === 'audio' ? [...sharedFields, ...audioFields] : parameters.cue;
  return fields.filter((key) => key !== 'name').map((key) => {
    const [min, max, unit] = ranges[key] ?? [];
    return { key, min, max, unit, choices: enumValues[key], integer: integerSettings.has(key), defaultValue: optional.cue[key] };
  });
}

export function resolveCueValues(cue, inputs) {
  const result = { ...cue };
  for (const [key, value] of Object.entries(cue)) {
    if (typeof value !== 'string' || !reference.test(value)) continue;
    const [min, max] = ranges[key];
    const bounded = Math.max(key === 'count' ? 0 : min, Math.min(max, inputs[value.slice(1)]));
    result[key] = integerSettings.has(key) ? Math.floor(bounded) : bounded;
  }
  return result;
}

export function variantCues(effect, name) {
  const variants = (effect.variants ?? []).filter((variant) => variant.name === name);
  if (!variants.length) return effect.cues;
  const byCue = new Map(variants.map(({ cue, overrides }) => [cue, overrides]));
  return effect.cues.map((cue) => ({ ...cue, ...byCue.get(cue.name) }));
}

function parseValue(key, value, line, column, allowReference = false) {
  const invalid = (message) => new SpecError(line, message, column);
  if (key === 'sprite') {
    if (/^(sprites|sprite-samples)\/[A-Za-z][\w-]{0,63}\.sprite\.json$/.test(value)) return value;
    throw invalid('sprite에는 sprites/<이름>.sprite.json을 입력하세요.');
  }
  if (key === 'sync') {
    if (/^[a-z][\w-]*\.[a-z][\w-]*$/i.test(value)) return value;
    throw invalid('sync에는 cue.marker를 입력하세요.');
  }
  if (key === 'sampleSet') {
    const list = value.split(',');
    if (list.length > 16) throw invalid('sampleSet에는 최대 16개의 WAV 경로를 입력하세요.');
    return list.map((item) => parseValue('sample', item, line, column));
  }
  if (key === 'sample') {
    if (/^[\w./-]+\.wav$/i.test(value) && !value.startsWith('/') && !value.split('/').some((part) => !part || part === '..')) return value;
    throw invalid('sample에는 프로젝트 기준 WAV 경로를 입력하세요.');
  }
  if (key === 'value') return value;
  if (key === 'name' || key === 'cue' || key === 'when' || key === 'anchor' || key === 'speaker') {
    if (/^[a-z][\w-]*$/i.test(value)) return value;
    throw invalid('name에는 영문으로 시작하는 식별자를 입력하세요.');
  }

  if (enumValues[key]) {
    if (!enumValues[key].includes(value)) throw invalid(`${key}: ${enumValues[key].join(', ')}`);
    return ['loop', 'sampleLoop', 'mute', 'throughWalls'].includes(key) ? value === 'true' : value;
  }

  if (allowReference && Object.hasOwn(ranges, key) && reference.test(value)) return value;
  if (key === 'default' || key === 'min' || key === 'max') {
    const number = Number(value);
    if (/^-?\d+(\.\d+)?$/.test(value) && Number.isFinite(number)) return number;
    throw invalid(`${key}에는 숫자를 입력하세요.`);
  }

  if (key === 'color') {
    if (/^#[\da-f]{6}$/i.test(value)) return value;
    throw invalid('color는 #RRGGBB 형식이어야 합니다.');
  }

  if (key === 'wave') {
    if (value === 'sine' || value === 'triangle') return value;
    throw invalid('wave는 sine 또는 triangle이어야 합니다.');
  }

  const [min, max, unit] = ranges[key];
  const numericPart = unit ? value.slice(0, -unit.length) : value;
  const number = Number(numericPart);

  if (!value.endsWith(unit) || !/^-?\d+(\.\d+)?$/.test(numericPart) || number < min || number > max ||
      (integerSettings.has(key) && !Number.isInteger(number))) {
    throw invalid(`${key}에는 ${min}–${max}${unit} 범위의 값을 입력하세요.`);
  }

  return number;
}

export function parseSpec(source) {
  const lines = source.split(/\r?\n/)
    .map((text, index) => ({ text: text.replace(/(^|\s)\/\/.*$/, '').trimEnd(), number: index + 1 }))
    .filter((line) => line.text);
  const versionLine = lines[0];
  if (/^\s*gspec\b/i.test(versionLine?.text ?? '')) {
    if (versionLine.text.trim() !== 'gspec 1') throw new SpecError(versionLine.number, '지원하는 문법 버전은 gspec 1입니다.');
    lines.shift();
  }
  const header = lines.shift();
  const match = header?.text.trim().match(/^effect\s+([a-z][\w-]*)\s*\{$/i);

  if (!match) throw new SpecError(header?.number ?? 1, '첫 줄에 effect 이름 { 을 입력하세요.');

  const effect = { name: match[1], version: 1 };
  const footer = lines.pop();

  if (footer?.text.trim() !== '}') {
    throw new SpecError(footer?.number ?? header.number, '끝에 닫는 중괄호 } 가 필요합니다.');
  }

  const commands = [];
  for (const { text, number } of lines) {
    const words = [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => ({ word, line: number, column: index + 1 }));
    if (/^\w+=/.test(words[0].word) && commands.length) {
      commands.at(-1).assignments.push(...words);
    } else {
      const [{ word: name }, ...assignments] = words;
      commands.push({ name, line: number, assignments });
    }
  }

  const inputs = {};
  const cues = [];
  const variants = [];
  const keys = [];
  const impacts = [];
  for (const { name: command, line, assignments } of commands) {
    const expected = Object.hasOwn(parameters, command) ? parameters[command] : undefined;
    if (!expected) throw new SpecError(line, `지원하는 명령은 ${Object.keys(parameters).join(', ')}입니다. 입력값: ${command}`);
    if (!repeatable.has(command) && effect[command]) throw new SpecError(line, `${command} 명령은 한 번만 사용할 수 있습니다.`);

    const values = {};

    for (const { word, line: number, column } of assignments) {
      const pair = word.match(/^(\w+)=([^=]+)$/);
      if (!pair) throw new SpecError(number, '설정은 이름=값 형식으로 입력하세요.', column);

      const [, key, value] = pair;
      if (!expected.includes(key)) throw new SpecError(number, `${command}에 ${key} 설정은 없습니다.`, column);
      if (Object.hasOwn(values, key)) throw new SpecError(number, `${key}는 한 번만 설정하세요.`, column);
      values[key] = parseValue(key, value, number, column + key.length + 1, command === 'cue' || command === 'variant');
    }

    const resolved = { ...optional[command], ...values };
    const required = { variant: ['name', 'cue'], timeline: ['length'] }[command] ?? expected;
    const missing = required.filter((key) => !Object.hasOwn(resolved, key));
    if (missing.length) throw new SpecError(line, `${missing.join(', ')} 값을 입력하세요.`);

    if (command === 'input') {
      const { name, min, max, default: fallback } = resolved;
      if (Object.hasOwn(inputs, name)) throw new SpecError(line, `이미 정의된 입력입니다: ${name}`);
      if (min > max || fallback < min || fallback > max) throw new SpecError(line, '기본값은 min과 max 사이여야 합니다.');
      inputs[name] = { min, max, default: fallback };
    } else if (command === 'cue') {
      if (resolved.visual === 'none' && resolved.audio === 'none') throw new SpecError(line, 'cue에는 시각 효과 또는 소리가 필요합니다.');
      if (resolved.audio === 'sample' && !resolved.sample && !resolved.sampleSet) throw new SpecError(line, 'audio=sample에는 sample 경로가 필요합니다.');
      cues.push({ ...resolved, line });
    } else if (command === 'variant') {
      const { name, cue, ...overrides } = resolved;
      if (name === 'base') throw new SpecError(line, 'base는 기본 레이어에 예약된 이름입니다.');
      variants.push({ name, cue, overrides, line });
    } else if (command === 'key') {
      keys.push({ ...resolved, value: parseValue(resolved.property, resolved.value, line, 1), line });
    } else if (command === 'impact') {
      impacts.push({ ...resolved, line });
    } else {
      effect[command] = resolved;
    }
  }

  if (cues.length || effect.timeline || keys.length || impacts.length || variants.length) {
    if (!effect.timeline || !cues.length) throw new SpecError(footer.number, 'timeline과 하나 이상의 cue가 필요합니다.');
    if ((effect.timeline.lodFar ?? 0) > 0 && (effect.timeline.lodNear ?? 0) >= effect.timeline.lodFar) {
      throw new SpecError(commands.find(({ name }) => name === 'timeline').line, 'lodNear는 lodFar보다 가까워야 합니다.');
    }
    if (effect.pulse || effect.sound || effect.cinematic || effect.storm) {
      throw new SpecError(footer.number, 'timeline에는 cue로 효과를 정의하세요.');
    }
    const namedCues = new Map();
    const defaults = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.default]));
    function validateCue(cue) {
      for (const value of Object.values(cue)) {
        if (typeof value === 'string' && reference.test(value) && !Object.hasOwn(inputs, value.slice(1))) {
          throw new SpecError(cue.line, `정의되지 않은 입력입니다: ${value}`);
        }
      }
      if (resolveCueValues(cue, defaults).at >= effect.timeline.length) throw new SpecError(cue.line, 'cue의 시작은 타임라인 종료보다 앞서야 합니다.');
      if (cue.audio === 'sample' && !cue.sample && !cue.sampleSet) throw new SpecError(cue.line, 'audio=sample에는 sample 경로가 필요합니다.');
      if (cue.visual === 'sprite' && !cue.sprite) throw new SpecError(cue.line, 'visual=sprite에는 sprite 경로가 필요합니다.');
    }
    for (const cue of cues) {
      validateCue(cue);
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
    if (variants.length) effect.variants = variants;
    for (const item of [...cues, ...variants.map(({ overrides, line }) => ({ ...overrides, line })), ...impacts]) {
      const sourceName = item.sync?.split('.')[0];
      if (sourceName && (!namedCues.has(sourceName) || sourceName === item.name)) {
        throw new SpecError(item.line, `동기화에 사용할 레이어를 찾을 수 없습니다: ${sourceName}`);
      }
    }
    effect.inputs = inputs;
    effect.cues = cues;
    const keyTimes = new Set();
    for (const key of keys) {
      if (!namedCues.has(key.cue)) throw new SpecError(key.line, `키프레임 레이어를 찾을 수 없습니다: ${key.cue}`);
      const id = `${key.cue}:${key.property}:${key.at}`;
      if (keyTimes.has(id)) throw new SpecError(key.line, '같은 위치에 키프레임이 이미 있습니다.');
      keyTimes.add(id);
    }
    if (impacts.length) {
      for (const impact of impacts) {
        if (impact.at >= effect.timeline.length) throw new SpecError(impact.line, '타격 시점은 타임라인 종료보다 앞서야 합니다.');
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
