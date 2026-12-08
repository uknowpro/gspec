import { curveAt } from './parameters.mjs';
import { contactVoice } from './sound-materials.mjs';
import { effortLengths, effortVoice, soundBursts } from './sound-effort.mjs';

const tau = 2 * Math.PI;

const lengths = {
  force: [0.08, 0.23, 0.35], fire: [0.08, 0.45, 0.55],
  frost: [0.10, 0.33, 0.64], lightning: [0.06, 0.25, 0.85],
  breakage: [0.11, 0.43, 0.74], friction: [0.08, 0.48, 0.85], step: [0.055, 0.16, 0.3], flyby: [0.13, 0.46, 0.86],
  mechanism: [0.20, 0.35, 0.46],
  ...effortLengths,
};

const materials = {
  stone: [215, 2.79, 0.10, 12, 900], metal: [529, 1.63, 0.30, 5, 2150],
  wood: [185, 1.83, 0.12, 15, 970], dirt: [92, 1.41, 0.06, 22, 520],
  water: [127, 1.56, 0.12, 13, 1200], glass: [755, 1.48, 0.23, 7, 2550],
};

function stageTimes(event) {
  const stages = lengths[event.audio];
  if (!stages) return undefined;
  return ['attackSpan', 'bodySpan', 'tailSpan'].map((field, index) => (event[field] ?? stages[index] * 1000) / 1000);
}

export function designedLength(event) {
  const stages = stageTimes(event);
  if (!stages) return undefined;
  return stages[{ attack: 0, body: 1, tail: 2 }[event.soundStage]] ?? Math.max(...stages);
}

export function designedVoice(event, rate) {
  const { audio, soundStage = 'full', drive = 50, seed, resonanceMix, stressCurve, crackle = 50,
    electricHum, iceCrystal, iceAir, doppler = 7, scrape = 54 } = event;
  const stages = stageTimes(event);
  if (!stages) return undefined;
  const [attackLength, bodyLength, tailLength] = stages;
  const color = drive / 100;
  const drift = (seed % 113) / 113;
  let previous = 0;
  let low = 0;
  let mid = 0;
  let phase = 0;
  let bass = 0;
  let resPhase = 0;
  let grainPhase = 0;
  let grain = 0;
  let band = 0;
  let turbulence = 0;
  const model = materials[event.soundMaterial] ?? materials.stone;
  const materialBand = 1 - Math.exp(-tau * model[4] / rate);
  const grains = resonanceMix || event.resonanceCurve || event.crackle !== undefined || ['breakage', 'friction', 'step'].includes(audio);
  const grainDecay = Math.exp(-(crackle > 65 ? 140 : 215) / rate);
  const damping = 1 - Math.exp(-tau * (46 + 38 * color) / rate);
  const tone = 1 - Math.exp(-tau * (460 + 1200 * color) / rate);
  const partials = event.partials ?? [];
  const naturalContact = contactVoice(event, rate);
  const effort = effortVoice(event, rate, stages);
  const bursts = !effort && soundBursts(event, rate, tailLength);
  const strength = (curve, level, ratio) => (level ?? 100) / 100 * (curve ? curveAt(curve, Math.min(1, ratio)) : 1);
  return (time, noise, pitch) => {
    low += (noise - low) * damping;
    mid += (noise - mid) * tone;
    const crunch = (noise - previous) * 0.5;
    previous = noise;
    const fast = Math.exp(-5 * time / attackLength);
    const resonance = Math.exp(-4 * time / bodyLength);
    const decay = Math.exp(-4 * time / tailLength);
    const bloom = Math.min(1, time * 45);
    const position = Math.max(-1, Math.min(1, (time / tailLength - 0.5) * 3));
    const passingPitch = audio === 'flyby' ? pitch * 2 ** (-position * doppler / 12) : pitch;
    phase += tau * (audio === 'flyby' ? Math.min(rate * 0.21, passingPitch) : pitch) / rate;
    bass += tau * (40 + pitch * (0.04 + Math.exp(-14 * time) * 0.18)) / rate;
    if (grains) {
      grainPhase += (14 + crackle * 1.8) / rate;
      if (grainPhase >= 1) {
        grainPhase %= 1;
        if (Math.abs(noise) > 0.2 + (1 - crackle / 100) * 0.51) grain = noise;
      }
      grain *= grainDecay;
      resPhase += tau * model[0] / rate;
      band += (noise - band) * materialBand;
    }
    let attack;
    let body;
    let tail;
    if (effort) [attack, body, tail] = effort(time, noise, pitch);
    else if (naturalContact) [attack, body, tail] = naturalContact(time, noise);
    else switch (audio) {
      case 'force':
        attack = fast * (crunch * (0.22 + 0.30 * color) + mid * 0.35);
        body = resonance * (Math.sin(bass) * 0.67 + Math.sin(bass * 2.11) * 0.14);
        tail = decay * low * 1.0;
        break;
      case 'fire': {
        const flutter = 0.46 + 0.54 * Math.sin(tau * (13 + 12 * drift) * time + mid) ** 2;
        attack = fast * (crunch * 0.38 + mid * 0.19);
        body = resonance * bloom * flutter * (mid * 1.15 + Math.sin(bass) * 0.30);
        tail = decay * flutter * (low * 0.8 + crunch * (0.06 + 0.18 * color));
        if (event.crackle !== undefined) tail += decay * grain * crackle / 125;
        break;
      }
      case 'frost':
        attack = fast * (crunch * 0.50 + Math.sin(phase * 2.91) * 0.14);
        body = resonance * (Math.sin(phase) * 0.30 + Math.sin(phase * 1.507) * 0.19 + Math.sin(phase * 2.123) * 0.14);
        tail = decay * (Math.sin(phase * 1.991) * 0.10 + Math.sin(phase * 2.513) * 0.07 + crunch * (0.06 + 0.08 * color));
        if (iceCrystal !== undefined) {
          attack *= 0.3 + iceCrystal / 100;
          body *= iceCrystal / 58;
        }
        if (iceAir !== undefined) tail = tail * 0.35 + decay * bloom * (mid * 0.64 + crunch * 0.27) * iceAir / 75;
        break;
      case 'lightning': {
        const arcs = 0.08 + 0.92 * Math.pow(Math.sin(tau * (27 + 17 * drift) * time + mid * 2), 8);
        attack = fast * (crunch * 0.67 + mid * 0.66);
        body = resonance * arcs * (mid * 0.62 + Math.sin(phase * 1.97 + mid * 3) * (0.14 + 0.26 * color));
        tail = decay * bloom * (low * 1.1 + Math.sin(bass * 0.71) * 0.25 + crunch * arcs * 0.10);
        if (electricHum !== undefined) body = body * 0.72 + Math.sin(bass * 1.62 + 0.5 * Math.sin(phase * 0.2)) *
          resonance * bloom * electricHum / 145;
        if (event.crackle !== undefined) attack *= 0.3 + crackle / 70;
        break;
      }
      case 'breakage': {
        const stress = stressCurve ? curveAt(stressCurve, time / tailLength) : Math.max(0.05, 0.95 - time * 1.2);
        attack = fast * (crunch * 0.45 + band * 0.42) * stress;
        body = resonance * (grain * 0.7 + band * grain * 0.6) * stress;
        tail = decay * (Math.sin(resPhase * model[1]) * 0.19 + grain * 0.27) * stress;
        break;
      }
      case 'step': {
        const heel = Math.exp(-time * 92);
        const toe = Math.exp(-(((time - 0.071) / 0.021) ** 2));
        attack = heel * (low * 0.49 + Math.sin(bass) * 0.71 + band * 0.34);
        body = toe * (band * 0.43 + Math.sin(resPhase) * model[2]);
        tail = decay * bloom * (low * 0.24 + grain * 0.22);
        break;
      }
      case 'friction': {
        const slide = Math.sin(Math.PI * Math.min(1, time / tailLength)) ** 0.75;
        const roughness = scrape / 100;
        attack = fast * (crunch * 0.16 + low * 0.38);
        body = slide * (band * (0.18 + roughness * 0.66) + grain * roughness * 0.68);
        tail = slide * (Math.sin(resPhase + grain * 4) * model[2] + low * 0.25) * roughness;
        break;
      }
      case 'flyby': {
        const pass = Math.exp(-(position ** 2) * 3.2);
        turbulence += (noise - turbulence) * (0.018 + pass * 0.2);
        attack = fast * low * 0.4;
        body = pass * (Math.sin(phase) * 0.21 + Math.sin(phase * 2.01) * 0.07 + turbulence * 0.74);
        tail = pass * (noise - turbulence) * 0.19 + decay * low * 0.2;
        break;
      }
    }
    if (naturalContact && stressCurve) {
      const stress = curveAt(stressCurve, Math.min(1, time / tailLength));
      attack *= stress;
      body *= stress;
      tail *= stress;
    }
    if (bursts) {
      const burst = bursts(time, noise);
      tail += burst * (audio === 'frost' ? Math.sin(phase * 2.91) * 0.27 + crunch * 0.34 : mid * 0.48 + crunch * 0.61) * decay;
    }
    if (resonanceMix || event.resonanceCurve) {
      const level = strength(event.resonanceCurve, resonanceMix ?? 50, time / bodyLength);
      body += Math.exp(-time * model[3]) * (Math.sin(resPhase) + 0.48 * Math.sin(resPhase * model[1])) * model[2] * level * 100 / 42;
    }
    if (event.toneMix !== undefined || event.toneCurve) {
      const level = strength(event.toneCurve, event.toneMix ?? 50, time / bodyLength);
      body += resonance * bloom * Math.sin(phase) * level * 0.34;
    }
    if (event.noiseMix !== undefined || event.noiseCurve) {
      const level = strength(event.noiseCurve, event.noiseMix ?? 50, time / tailLength);
      tail += decay * (mid * 0.33 + crunch * 0.2) * level;
    }
    for (const [ratio, gain, decays] of partials) {
      if (pitch * ratio > rate * 0.45) continue;
      body += Math.sin(phase * ratio) * Math.exp(-time * 4000 / decays) * gain / 100 * 0.35;
    }
    attack *= strength(event.attackCurve, event.attackLevel, time / attackLength);
    body *= strength(event.bodyCurve, event.bodyLevel, time / bodyLength);
    tail *= strength(event.tailCurve, event.tailLevel, time / tailLength);
    switch (soundStage) {
      case 'attack': return attack;
      case 'body': return body;
      case 'tail': return tail;
      default: return attack * 0.64 + body * 0.67 + tail * 0.62;
    }
  };
}
