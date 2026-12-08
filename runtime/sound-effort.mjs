import { curveAt } from './parameters.mjs';

const tau = 2 * Math.PI;
const sine = Math.sin;
const strikeBands = [[.80, .12, .24, .15], [.27, .76, .095, .043], [.38, .045, .025, .043]];

export const effortLengths = {
  blade: [0.13, 0.44, 0.62], charge: [0.14, 1.6, 1.2], energy: [0.115, 0.76, 1.36],
  water: [0.12, 0.48, 1.05], wind: [0.34, 1.8, 2.5], toxicity: [0.11, 1.05, 1.75], storm: [0.18, 1.75, 3.15],
};

export function soundBursts(event, rate, length) {
  if (event.burstRate === undefined) return undefined;
  let hit = 0;
  const damping = Math.exp(-(event.audio === 'frost' ? 225 : 130) / rate);
  return (time, noise) => {
    const scale = event.burstCurve ? curveAt(event.burstCurve, Math.min(1, time / length)) : 1;
    if ((noise + 1) / 2 < event.burstRate * scale / rate) hit += (0.6 - noise * 0.4) * 0.86;
    return (hit *= damping);
  };
}

export function stormRange(event) {
  return 1 - Math.exp(-(event.thunderDistance ?? 0) / 240);
}

export function effortVoice(event, rate, [attackSpan, bodySpan, tailSpan]) {
  const { audio, seed, pulseRate = 7, chargeLevel = 55 } = event;
  if (!Object.hasOwn(effortLengths, audio)) return undefined;
  let phase = 0, pulse = 0, bass = 0, slow = 0, water = 0, wind = 0, previous = 0, pressureIndex = 0;
  const voiceSeed = (seed % 137) / 137;
  const wide = (event.sideChannel ?? 0) * (event.stereoSpread ?? 0) / 100;
  const charge = chargeLevel / 100;
  const weather = event.windTone === 'breeze' ? 1 : 0;
  const shore = event.waterTone === 'wave';
  const shade = event.toxicTone === 'shade';
  const distant = stormRange(event);
  const stormGain = (event.stormDirect ?? 100) / 100;
  const smooth = (cutoff) => 1 - Math.exp(-tau * cutoff / rate);
  const strike = event.strikeTone === 'heavy' ? 1 : event.strikeTone === 'scrape' ? 2 : 0;
  const take = event.takeCount > 1 ? ((event.soundTake ?? 0) * 2 / (event.takeCount - 1) - 1) * (event.takeSpread ?? 50) / 100 : 0;
  const [strikeGrit, strikeBass, strikeRing, strikeOvertone] = strikeBands[strike];
  const low = smooth(70 + weather * 60), foam = smooth((1150 + weather * 800) * (1 + take * .70)), drift = smooth(10);
  const bursts = soundBursts({ ...event, burstRate: event.burstRate ?? (shade ? 13 : 44) }, rate, tailSpan);
  function duel(time) {
    const points = event.duelSound;
    if (!points?.length || !event.duelMod) return 0;
    while (pressureIndex < points.length - 1 && points[pressureIndex + 1].at < time) pressureIndex++;
    const from = points[pressureIndex], to = points[pressureIndex + 1];
    const fraction = to ? Math.min(1, Math.max(0, (time - from.at) / (to.at - from.at))) : 0;
    return (from.balance + (to ? (to.balance - from.balance) * fraction : 0)) * event.duelMod / 100;
  }
  return (time, noise, pitch) => {
    slow += (noise - slow) * low;
    water += (noise - water) * foam;
    wind += (noise - wind) * drift;
    const grit = (noise - previous) * 0.42;
    previous = noise;
    const open = Math.exp(-5 * time / attackSpan);
    const steady = Math.exp(-2 * time / bodySpan);
    const fade = Math.exp(-4 * time / tailSpan);
    const ramp = Math.min(1, time / Math.min(bodySpan * 0.27, 0.22));
    const sway = audio === 'energy' ? duel(time * 1000) : 0;
    const frequency = audio === 'charge' ? pitch * (0.68 + 0.98 * charge * ramp) : pitch * 2 ** (sway * 0.43 + take * .45);
    phase += tau * Math.min(rate * 0.17, frequency) / rate;
    bass += tau * (39 + (1 - ramp) * 48 + (audio === 'charge' ? 94 * charge : 0)) / rate;
    pulse += tau * pulseRate * (1 + Math.abs(sway) * 1.8) / rate;
    const beat = 0.55 + 0.45 * sine(pulse + wide * 1.5);
    const pop = (audio === 'toxicity' || audio === 'water') ? bursts(time, noise) : 0;
    switch (audio) {
      case 'blade':
        return [open * (grit * (strikeGrit + take * .22) + sine(bass) * (strikeBass - take * .05)),
          steady * (strike === 2 ? water * 0.76 * (0.16 + beat * beat) + grit * 0.44 :
            (water - slow) * (strike ? 0.30 : 0.66) * (1 - take * .45) + (strike ? sine(bass * 1.15) * .22 : 0)),
          fade * (sine(phase * 1.47) * (strikeRing + take * .17) + sine(phase * 2.07) * strikeOvertone + slow * .24)];
      case 'charge':
        return [open * (grit * 0.23 + sine(phase) * 0.35),
          steady * (0.34 + charge * ramp) * (sine(phase) * 0.39 + sine(phase * 1.997 + beat) * (0.08 + charge * 0.19)),
          fade * ramp * sine(bass + beat * charge) * (0.09 + charge * 0.28)];
      case 'energy':
        return [open * (grit * 0.72 + sine(phase * 1.72) * 0.28),
          steady * ramp * beat * (sine(phase) * 0.45 + sine(phase * 1.997 + wind * 3) * 0.27 + water * 0.23),
          fade * ramp * (sine(bass) * 0.48 + slow * 0.45)];
      case 'water': {
        const roll = shore ? (0.45 + 0.55 * ramp) : 0.38;
        return [open * (shore ? (slow + grit * 0.5) * 0.7 : sine(phase + 6 * open) * 0.64),
          steady * roll * (water * 0.66 + sine(phase * 1.41 + ramp * 3) * (shore ? 0.08 : 0.43)),
          fade * (water * roll + pop * grit * (shore ? 0.56 : 0.11))];
      }
      case 'wind': {
        const breath = 0.53 + 0.42 * sine(tau * (weather ? 1.35 : 0.43) * time + voiceSeed + 2 * wide + wind * 5);
        return [open * ramp * water * 0.21,
          steady * breath * (weather ? (water - slow) * 0.46 + grit * 0.11 : slow * 1.09 + water * 0.58 + sine(bass) * 0.094),
          fade * ramp * (slow * (weather ? 0.6 : 1.35) + (water - slow) * breath * 0.35)];
      }
      case 'toxicity':
        return [open * grit * 0.3,
          steady * (sine(phase * (shade ? 0.44 : 0.88) + pop * 7) * pop * 0.61 + grit * (shade ? 0.38 : 0.17)),
          fade * ramp * (sine(bass * 0.77 + water) * (shade ? 0.31 : 0.12) + slow * 0.51)];
      case 'storm':
        return [open * (grit * 0.7 + water * 0.32) * (1 - distant) * stormGain,
          steady * (slow * 1.08 + sine(bass) * 0.33) * ramp * stormGain,
          fade * ramp * (slow * 0.91 + sine(bass * 0.71) * 0.14) * stormGain];
    }
  };
}
