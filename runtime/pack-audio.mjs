import { mixTimelineChannels } from './audio.mjs';
import { eventSeed } from './game-event.mjs';
import { seededRandom } from './random.mjs';

export function choosePackSound(pool, { material, speed = 0, seed = 1, history }) {
  const eligible = pool.takes.filter((take) => (!take.material || take.material === material) && speed >= take.minImpact);
  if (!eligible.length) return undefined;
  const recent = history?.get(pool.name) ?? [];
  const fresh = eligible.filter(({ name }) => !recent.includes(name));
  const options = fresh.length ? fresh : eligible.filter(({ name }) => recent.indexOf(name) === Math.min(...eligible.map(({ name }) => recent.indexOf(name))));
  const total = options.reduce((sum, { weight }) => sum + weight, 0);
  let draw = seededRandom(eventSeed(seed, pool.name))() * total;
  const selected = options.find(({ weight }) => (draw -= weight) < 0) ?? options.at(-1);
  if (history && pool.recent) history.set(pool.name, [...recent.filter((name) => name !== selected.name), selected.name].slice(-pool.recent));
  return selected;
}

export function sequenceAudioPlan(sequence) {
  const events = [];
  for (const [index, instance] of sequence.instances.entries()) {
    const { plan, at, end, gain, tune, asset } = instance;
    const clock = plan.clocks?.audio;
    const shiftedClock = clock && { ...clock, spans: clock.spans.map((span) => ({ ...span, start: span.start + at, end: span.end + at })) };
    for (const event of plan.events) {
      const localBus = plan.buses?.[event.audioGroup];
      const time = event.time + at;
      if (event.audio === 'none' || localBus?.mute || localBus?.gain === 0 || time + (event.delay ?? 0) >= end) continue;
      events.push({
        ...event, id: index + ':' + event.id, name: asset + '__' + (event.name ?? event.id.replace(':', '-')), time,
        stateEnd: Math.min(end, at + (event.stateEnd ?? Infinity)),
        pitchOffset: (event.pitchOffset ?? 0) + tune,
        packGain: gain * (localBus?.gain ?? 100) / 100,
        packAudioClock: shiftedClock,
      });
    }
  }
  events.sort((a, b) => a.time - b.time);
  return { duration: sequence.duration, events, buses: sequence.buses, voiceLimit: sequence.voiceLimit };
}

export function mixPackSequence(sequence, rate, assets, options) {
  return mixTimelineChannels(sequenceAudioPlan(sequence), rate, assets, options);
}
