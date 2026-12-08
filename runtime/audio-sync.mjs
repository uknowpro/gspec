import { eventAudioDuration, eventAudioStart, mixTimelineChannels } from './audio.mjs';
import { sampleChannels } from './audio-processing.mjs';
import { wallDuration } from './clocks.mjs';
import { audioLandmarks } from './quality.mjs';
import { sampleAttackPlayback, sampleWindow } from './sample-loop.mjs';
import { visibilityAt } from './timeline.mjs';

export function detectSampleAttacks(samples, rate, maximum = 8) {
  const step = Math.max(2, Math.round(rate * .004));
  const envelope = [];
  let strongest = 0;
  let previous = 0;
  for (let start = 0; start < samples.length; start += step) {
    const end = Math.min(samples.length, start + step);
    let energy = 0, peak = 0, frame = start;
    for (let i = start; i < end; i++) {
      const level = Math.abs(samples[i]);
      if (level > peak) { peak = level; frame = i; }
      energy += level * level;
    }
    const rms = Math.sqrt(energy / (end - start));
    const rise = Math.max(0, rms - previous);
    strongest = Math.max(strongest, rise);
    envelope.push({ frame, rms, rise });
    previous = previous * .48 + rms * .52;
  }
  const selected = [];
  for (const candidate of envelope.filter(({ rise }) => rise > Math.max(.005, strongest * .18)).sort((a, b) => b.rise - a.rise)) {
    if (selected.every(({ frame }) => Math.abs(frame - candidate.frame) >= rate * .032)) selected.push(candidate);
    if (selected.length >= maximum) break;
  }
  return selected.sort((a, b) => a.frame - b.frame).map(({ frame, rms, rise }) => ({ frame, at: frame * 1000 / rate, rms, rise }));
}

export function withVoiceCaptions(plan, assets) {
  if (!plan?.captions?.some(({ voiceCue }) => voiceCue)) return plan;
  const limit = plan.interruption?.at ?? plan.duration;
  const captions = plan.captions.map((caption) => {
    if (!caption.voiceCue) return caption;
    const voice = plan.events.find(({ name, audio, mute }) => name === caption.voiceCue && audio === 'sample' && !mute);
    const asset = voice && assets.get(voice.sample);
    if (!asset) return caption;
    const { start, end } = sampleWindow(voice, asset);
    const { main } = sampleChannels(voice, asset);
    const part = main.subarray(start, end);
    const { first, last } = audioLandmarks(part, null, .02);
    if (first == null) return caption;
    const instant = eventAudioStart(voice, assets, plan);
    const duration = eventAudioDuration(voice, assets, plan);
    const speed = 2 ** (((voice.tune ?? 0) + (voice.pitchOffset ?? 0)) / 12);
    const curve = sampleAttackPlayback(voice, speed);
    const clock = voice.audioClock === 'wall' ? undefined : voice.ambientClock ?? plan.clocks?.audio;
    const position = (frame) => {
      const seconds = frame / asset.rate;
      const span = (curve?.duration(seconds) ?? seconds / speed) * 1000;
      return instant + wallDuration(clock, instant, span, duration);
    };
    return { ...caption, start: Math.max(0, position(first)), end: Math.min(limit, position(last + 1)), source: voice.sample };
  }).filter(({ start, end }) => end > start).sort((a, b) => a.start - b.start);
  return { ...plan, captions };
}

export function checkAudioContact(plan, event, visualTime, fps, assets, rate = 22050) {
  const frameMs = 1000 / fps;
  let frame = Math.ceil(visualTime / frameMs - 1e-8);
  const match = plan.events.find(({ visual, time }) => visual !== 'none' && Math.abs(time - visualTime) < 1e-6);
  if (match) for (let index = frame; index < frame + 4; index++) {
    if (visibilityAt(plan, index * frameMs).visible.some(({ event: layer }) => layer.id === match.id)) { frame = index; break; }
  }
  const imageAt = frame * frameMs;
  const isolated = mixTimelineChannels({ ...plan, loop: false, duration: Math.min(plan.duration, Math.max(imageAt, event.time) + 240), events: [event] }, rate, assets);
  const wav = isolated.right ? isolated.left.map((value, i) => Math.abs(value) >= Math.abs(isolated.right[i]) ? value : isolated.right[i]) : isolated.left;
  const guesses = detectSampleAttacks(wav, rate, 16);
  const present = guesses.filter(({ at }) => Math.abs(at - imageAt) <= 150).sort((a, b) => Math.abs(a.at - imageAt) - Math.abs(b.at - imageAt))[0];
  return { frame, visualMs: imageAt, ...(present && { audioMs: present.at, errorMs: present.at - imageAt }) };
}
