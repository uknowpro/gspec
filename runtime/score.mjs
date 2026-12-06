import { eventSeed } from './game-event.mjs';

export const musicModes = ['major', 'minor', 'dorian', 'pentatonic', 'chromatic'];
export const musicVoices = ['pluck', 'bass', 'chime', 'pad', 'kick', 'snare', 'hat'];

const scales = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  pentatonic: [0, 3, 5, 7, 10], chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};
const pitchClass = { A: 9, B: 11, C: 0, D: 2, E: 4, F: 5, G: 7 };
const percussion = { kick: [58, 185], snare: [188, 130], hat: [4700, 58] };

export function readScoreNote(value) {
  const match = /^([A-G])([#b]?)([1-7])$/.exec(value);
  if (!match) throw new RangeError('Use a key with an octave, such as D3 or Bb4.');
  const [, letter, accidental, octave] = match;
  return (Number(octave) + 1) * 12 + pitchClass[letter] + ({ '#': 1, b: -1 }[accidental] ?? 0);
}

export function readScorePattern(value) {
  const notes = value.split(',');
  if (notes.length > 32) throw new RangeError('Use up to 32 steps per pattern.');
  return notes.map((token) => {
    if (token === '-') return null;
    if (token === 'x') return { degree: 0, steps: 1, velocity: 1 };
    const match = /^(-?\d{1,2})(?:\*(\d+(?:\.\d+)?))?(?:~(\d{1,3}))?$/.exec(token);
    if (!match || Math.abs(Number(match[1])) > 36 || Number(match[2] ?? 1) < 0.1 || Number(match[2] ?? 1) > 16 || Number(match[3] ?? 100) > 100) {
      throw new RangeError('Use comma-separated scale degrees, - rests, x drum hits, and optional *length~velocity.');
    }
    return { degree: Number(match[1]), steps: Number(match[2] ?? 1), velocity: Number(match[3] ?? 100) / 100 };
  });
}

export function musicTiming({ bpm, meter: [beats, unit] }) {
  const beatMs = 60000 / bpm * 4 / unit;
  return { beats, unit, beatMs, barMs: beats * beatMs };
}

function frequency(music, degree) {
  const scale = scales[music.mode];
  const index = ((degree % scale.length) + scale.length) % scale.length;
  const midi = music.rootNote + Math.floor(degree / scale.length) * 12 + scale[index];
  return Math.max(25, Math.min(6400, 440 * 2 ** ((midi - 69) / 12)));
}

export function planScore(music, patterns, signals, limit, seed) {
  const { beats, unit, beatMs, barMs } = musicTiming(music);
  const states = new Set([music.initial, ...patterns.flatMap((pattern) => pattern.musicStates ?? [])]);
  const startByState = new Map([[0, music.initial]]);
  for (const { at, state, quantize = 'bar' } of signals ?? []) {
    if (!states.has(state) || at >= limit) continue;
    const grid = quantize === 'beat' ? beatMs : quantize === 'end' ? barMs * music.sectionBars : barMs;
    const start = Math.ceil(at / grid - 1e-10) * grid;
    if (start < limit) startByState.set(start, state);
  }
  const boundaries = [...startByState].sort(([a], [b]) => a - b);
  const sections = boundaries.map(([start, state], index) => ({ start, state, end: boundaries[index + 1]?.[0] ?? limit }));
  const grid = Array.from({ length: Math.ceil(limit / beatMs - 1e-10) }, (_, index) => ({
    bar: Math.floor(index / beats) + 1, beat: index % beats + 1, timeMs: index * beatMs,
  }));
  const events = [];
  for (const [patternIndex, pattern] of patterns.entries()) {
    let sectionIndex = 0;
    const main = pattern.notes, alternate = pattern.alternate;
    for (let bar = 0; bar * barMs < limit; bar++) {
      const cells = alternate && (bar + 1) % pattern.alternateEvery === 0 ? alternate : main;
      const step = barMs / cells.length;
      for (const [index, note] of cells.entries()) {
        if (!note || !note.velocity) continue;
        const time = bar * barMs + step * index;
        if (time >= limit) break;
        while (time >= sections[sectionIndex].end && sectionIndex < sections.length - 1) sectionIndex++;
        const section = sections[sectionIndex];
        if (pattern.musicStates && !pattern.musicStates.includes(section.state)) continue;
        if (events.length >= 4096) throw new RangeError('Reduce the number of music patterns, measures, or subdivisions.');
        const drum = percussion[pattern.instrument];
        const lifetime = drum?.[1] ?? Math.min(5000, step * note.steps * pattern.gate / 100);
        events.push({ id: `music-${patternIndex}:${bar * 32 + index}`, name: pattern.name, visual: 'none', audio: 'score', instrument: pattern.instrument,
          audioGroup: 'music', audioClock: 'wall', x: 0, y: 0, time, lifetime, activeFor: lifetime, stateEnd: section.end,
          pitch: drum?.[0] ?? frequency(music, note.degree + pattern.transpose), gain: pattern.gain / 100 * note.velocity, pan: pattern.pan,
          attack: pattern.instrument === 'pad' ? 29 : 1.5, release: pattern.instrument === 'pad' ? 65 : 12,
          seed: eventSeed(seed, `${pattern.name}:${bar}:${index}`) });
      }
    }
  }
  return { events, data: { bpm: music.bpm, meter: [beats, unit], grid, sections, sectionBars: music.sectionBars, tracks: patterns.map(({ name }) => name) } };
}

export function scoreAlignment(score, rate, mixFrames, tracks = new Map()) {
  const beatSamples = 240000 / (score.bpm * score.meter[1]) * rate / 1000;
  let maximumError = 0;
  for (const [index, beat] of score.grid.entries()) {
    maximumError = Math.max(maximumError, Math.abs(Math.round(beat.timeMs * rate / 1000) - index * beatSamples));
  }
  const stems = Object.fromEntries([...tracks].map(([name, track]) => [name, track.left.length - mixFrames]));
  return { rate, frames: mixFrames, maximumErrorSamples: maximumError, stemEndOffsets: stems };
}

export function scoreOscillator(event, time, phase, noise, filtered) {
  const { instrument } = event;
  switch (instrument) {
    case 'kick': return Math.sin(2 * Math.PI * (46 * time + 2.25 * (1 - Math.exp(-54 * time)))) * Math.exp(-time * 18) * 0.83;
    case 'snare': return (noise * 0.27 + (noise - filtered) * 0.31 + Math.sin(phase) * 0.23) * Math.exp(-time * 38);
    case 'hat': return (noise - filtered) * 0.31 * Math.exp(-time * 74);
    case 'bass': return (Math.sin(phase) * 0.66 + Math.sin(phase * 2.003) * 0.18 + Math.sin(phase * 3) * 0.05) * Math.exp(-time * 4.8);
    case 'chime': return (Math.sin(phase) * 0.49 + Math.sin(phase * 2.52) * 0.17 * Math.exp(-time * 19) + Math.sin(phase * 4.01) * 0.10 * Math.exp(-time * 26)) * Math.exp(-time * 6.3);
    case 'pad': return 0.29 * Math.sin(phase) + 0.16 * Math.sin(phase * 1.004) + 0.08 * Math.sin(phase * 2.002 + 0.16 * Math.sin(time * 7));
    default: return (Math.sin(phase) * 0.6 + Math.sin(2 * phase) * 0.13 * Math.exp(-time * 16)) * Math.exp(-time * 7.1);
  }
}
