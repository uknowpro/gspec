export const footwearKinds = ['bare', 'cloth', 'rubber', 'boot'];
export const surfaceStates = ['dry', 'wet', 'loose'];
export const soundSurfaces = ['stone', 'metal', 'wood', 'dirt', 'water', 'glass', 'gravel', 'leaves'];

// Low thud, surface grain and ring, in order.
const footwear = {
  bare: [0.42, 0.85, 0.10], cloth: [0.65, 0.58, 0.15],
  rubber: [0.88, 0.49, 0.38], boot: [1.08, 0.9, 0.82],
};
// Grain center, body resonance, ring and irregular debris.
const surfaces = {
  stone: [1220, 217, 0.16, 0.22], metal: [2760, 532, 0.70, 0.11], wood: [1040, 171, 0.43, 0.31],
  dirt: [710, 93, 0.08, 0.55], water: [1960, 184, 0.05, 0.86], glass: [3650, 722, 0.66, 0.75],
  gravel: [1950, 278, 0.18, 0.91], leaves: [3050, 116, 0.02, 1.08],
};
const tau = 2 * Math.PI;
const bump = (time, center, width) => Math.exp(-(((time - center) / width) ** 2));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function surfaceCoverage(surface, shoe) {
  return Object.hasOwn(surfaces, surface) && Object.hasOwn(footwear, shoe);
}

export function contactVoice(event, rate) {
  const { audio, soundMaterial, surfaceState, stepPhase = 'both', propAction = 'close', soundTake = 0, takeSpread = 55 } = event;
  if (audio === 'step' && !event.footwear && !surfaceState && event.stepSpeed === undefined && !event.stepPhase && event.stepWeight === undefined && !event.takeCount) return undefined;
  if (audio === 'breakage' && event.contactForce === undefined && !surfaceState && !event.takeCount) return undefined;
  if (!['step', 'breakage', 'mechanism'].includes(audio)) return undefined;

  const surface = Object.hasOwn(surfaces, soundMaterial) ? soundMaterial : 'stone';
  const [bandHz, resonantHz, ring, debris] = surfaces[surface];
  const [thud, scuff, soleRing] = Object.hasOwn(footwear, event.footwear) ? footwear[event.footwear] : footwear.boot;
  const speed = clamp((event.stepSpeed ?? 120) / 120, 0.25, 3);
  const weight = (event.stepWeight ?? 93) / 100;
  const intensity = (event.contactForce ?? 72) / 100;
  const fullBreak = clamp((intensity - 0.25) / 0.65, 0, 1);
  const wet = surfaceState === 'wet' || surface === 'water';
  const loose = surfaceState === 'loose' || surface === 'gravel' || surface === 'leaves';
  const variation = (soundTake - ((event.takeCount ?? 1) - 1) / 2) * takeSpread / 100;
  const pitchScale = 2 ** ((event.pitchOffset ?? 0) / 12);
  const cutoff = 1 - Math.exp(-tau * bandHz * (wet ? 0.52 : 1) / rate);
  const lowCutoff = 1 - Math.exp(-tau * (wet ? 140 : 270) / rate);
  let filtered = 0, low = 0, bodyPhase = 0;

  return (time, noise) => {
    filtered += (noise - filtered) * cutoff;
    low += (filtered - low) * lowCutoff;
    bodyPhase += tau * resonantHz * pitchScale * (1 + variation * 0.046 - 0.13 * Math.min(1, time)) / rate;
    const air = filtered - low;
    const modal = Math.sin(bodyPhase);
    const grain = air * (0.34 + 0.66 * Math.sin(tau * (39 + variation * 4) * time + noise * 0.3) ** 6);
    const splash = bump(time, 0.044, 0.024) * (0.8 * air + 0.27 * Math.sin(bodyPhase * (1.3 + time * 5)));
    if (audio === 'step') {
      const toeTime = stepPhase === 'toe' ? 0.009 : 0.085 / Math.sqrt(speed) + variation * 0.007;
      const heel = stepPhase === 'toe' ? 0 : Math.exp(-time * (76 + speed * 13));
      const toe = stepPhase === 'heel' ? 0 : bump(time, toeTime, 0.014 + 0.005 * debris);
      return [weight * heel * (0.72 * thud * low + 0.44 * soleRing * ring * modal + 0.30 * scuff * air),
        weight * toe * (0.62 * scuff * grain + 0.21 * soleRing * ring * modal) * (0.7 + 0.28 * speed),
        weight * ((wet ? splash * 0.75 : 0) + Math.exp(-time * 24) * (loose ? 0.83 : 0.26) * grain * debris)];
    }
    if (audio === 'mechanism') {
      const open = propAction === 'open';
      const scrape = propAction === 'slide';
      const clickAt = open ? 0.012 : 0.15;
      const travel = bump(time, open ? 0.15 : 0.077, scrape ? 0.19 : 0.049);
      const stop = scrape ? 0 : bump(time, clickAt, 0.004 + (open ? 0 : 0.004));
      return [intensity * (air * 0.84 + modal * 0.40) * stop,
        intensity * travel * (grain * 0.55 + Math.sin(bodyPhase * 0.48 + filtered * 0.55) * (0.13 + ring * 0.32)),
        intensity * (modal * ring * stop * 0.37 + travel * grain * debris * 0.42)];
    }
    const shards = (bump(time, 0.057 + variation * 0.007, 0.011) + bump(time, 0.129, 0.019) * 0.65
      + bump(time, 0.208, 0.026) * 0.38) * (grain * 0.67 + modal * ring * 0.57);
    const snap = (bump(time, 0.011, 0.006) + bump(time, 0.047, 0.011) * 0.62) * (air * 0.89 + low * 0.69);
    const metal = Math.exp(-time * 15) * (modal * 0.38 + Math.sin(bodyPhase * 1.64) * 0.25);
    const materialBody = surface === 'glass' ? shards : surface === 'metal' ? metal : surface === 'wood' ? snap : wet ? splash : grain * Math.exp(-time * 16);
    return [intensity * Math.exp(-time * 110) * (0.57 * air + 0.41 * low + modal * ring * 0.54),
      intensity * (0.21 * materialBody + fullBreak * materialBody * 1.2),
      fullBreak * (debris * grain * Math.exp(-time * 13) + (wet ? splash * 0.32 : shards * ring * 0.26))];
  };
}
