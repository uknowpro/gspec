const tau = 2 * Math.PI;

const lengths = {
  force: [0.08, 0.23, 0.35], fire: [0.08, 0.45, 0.55],
  frost: [0.10, 0.33, 0.64], lightning: [0.06, 0.25, 0.85],
};

export function designedLength({ audio, soundStage }) {
  const stages = lengths[audio];
  if (!stages) return undefined;
  return stages[{ attack: 0, body: 1, tail: 2 }[soundStage]] ?? stages[2];
}

export function designedVoice({ audio, soundStage = 'full', drive = 50, seed }, rate) {
  const stages = lengths[audio];
  if (!stages) return undefined;
  const [attackLength, bodyLength, tailLength] = stages;
  const color = drive / 100;
  const drift = (seed % 113) / 113;
  let previous = 0;
  let low = 0;
  let mid = 0;
  let phase = 0;
  let bass = 0;
  const damping = 1 - Math.exp(-tau * (46 + 38 * color) / rate);
  const tone = 1 - Math.exp(-tau * (460 + 1200 * color) / rate);
  return (time, noise, pitch) => {
    low += (noise - low) * damping;
    mid += (noise - mid) * tone;
    const crunch = (noise - previous) * 0.5;
    previous = noise;
    const fast = Math.exp(-5 * time / attackLength);
    const resonance = Math.exp(-4 * time / bodyLength);
    const decay = Math.exp(-4 * time / tailLength);
    const bloom = Math.min(1, time * 45);
    phase += tau * pitch / rate;
    bass += tau * (40 + pitch * (0.04 + Math.exp(-14 * time) * 0.18)) / rate;
    let attack;
    let body;
    let tail;
    switch (audio) {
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
        break;
      }
      case 'frost':
        attack = fast * (crunch * 0.50 + Math.sin(phase * 2.91) * 0.14);
        body = resonance * (Math.sin(phase) * 0.30 + Math.sin(phase * 1.507) * 0.19 + Math.sin(phase * 2.123) * 0.14);
        tail = decay * (Math.sin(phase * 1.991) * 0.10 + Math.sin(phase * 2.513) * 0.07 + crunch * (0.06 + 0.08 * color));
        break;
      case 'lightning': {
        const arcs = 0.08 + 0.92 * Math.pow(Math.sin(tau * (27 + 17 * drift) * time + mid * 2), 8);
        attack = fast * (crunch * 0.67 + mid * 0.66);
        body = resonance * arcs * (mid * 0.62 + Math.sin(phase * 1.97 + mid * 3) * (0.14 + 0.26 * color));
        tail = decay * bloom * (low * 1.1 + Math.sin(bass * 0.71) * 0.25 + crunch * arcs * 0.10);
        break;
      }
    }
    switch (soundStage) {
      case 'attack': return attack;
      case 'body': return body;
      case 'tail': return tail;
      default: return attack * 0.64 + body * 0.67 + tail * 0.62;
    }
  };
}
