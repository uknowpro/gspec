// Web Audio voice manager for GSpec effects.
// Caps simultaneous voices globally and per sound, and skips a sound retriggered within
// `minIntervalMs`, so a hundred hits in one frame do not become a hundred overlapping WAVs.
// `mixer.play` has the `playAudio(url, loop)` shape that `createGSpecPlayer` expects.
// play(url, { loop, priority, gain, pan, rate, offset }) — `offset` in seconds starts a sound late.

const noop = () => {};

export function createGSpecAudioMixer({
  context,
  fetcher = (url) => fetch(url),
  maxVoices = 24,
  maxPerSound = 4,
  minIntervalMs = 40,
  volume = 1,
  now = () => globalThis.performance?.now() ?? Date.now(),
  // Browsers start an AudioContext suspended until a user gesture. With autoUnlock the mixer
  // resumes it on the first pointerdown, keydown or touchend on `unlockTarget`.
  autoUnlock = true,
  unlockTarget = globalThis.window,
} = {}) {
  if (!(maxVoices >= 1) || !(maxPerSound >= 1) || !(minIntervalMs >= 0)) throw new RangeError('Use positive voice limits and a non-negative interval.');
  let audio = typeof context === 'function' ? undefined : context;
  let master;
  const buffers = new Map();
  const lastStart = new Map();
  const voices = [];
  const counts = { started: 0, throttled: 0, dropped: 0, stolen: 0, failed: 0 };
  const limits = new Map();
  const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend'];
  let unlockedFrom;
  const unlock = () => {
    const ctx = audioContext();
    const done = () => {
      if (ctx.state !== undefined && ctx.state !== 'running') return;
      for (const type of UNLOCK_EVENTS) unlockedFrom?.removeEventListener(type, unlock, true);
      unlockedFrom = undefined;
    };
    const resumed = ctx.resume?.();
    if (resumed?.then) resumed.then(done, () => {}); else done();
  };
  function unlockOn(target) {
    if (!target?.addEventListener || unlockedFrom) return;
    unlockedFrom = target;
    for (const type of UNLOCK_EVENTS) target.addEventListener(type, unlock, true);
  }
  if (autoUnlock) unlockOn(unlockTarget);

  function audioContext() {
    if (!audio) audio = typeof context === 'function' ? context() : new globalThis.AudioContext();
    if (!master) {
      master = audio.createGain();
      master.gain.value = volume;
      master.connect(audio.destination);
    }
    return audio;
  }

  function load(url) {
    const key = String(url);
    let entry = buffers.get(key);
    if (!entry) {
      entry = { buffer: undefined, promise: undefined };
      entry.promise = Promise.resolve().then(async () => {
        const response = await fetcher(key);
        if (!response.ok) throw new Error('Could not load GSpec audio: ' + key);
        const data = await response.arrayBuffer();
        entry.buffer = await audioContext().decodeAudioData(data);
        return entry.buffer;
      });
      entry.promise.catch(() => { if (buffers.get(key) === entry) buffers.delete(key); counts.failed++; });
      buffers.set(key, entry);
    }
    return entry;
  }

  function remove(voice) {
    const index = voices.indexOf(voice);
    if (index >= 0) voices.splice(index, 1);
  }

  function silence(voice) {
    if (voice.done) return;
    voice.done = true;
    remove(voice);
    if (voice.source) {
      voice.source.onended = null;
      try { voice.source.stop(); } catch { /* already stopped */ }
      voice.source.disconnect?.();
      voice.gain.disconnect?.();
    }
  }

  // The victim is the lowest-priority voice (oldest first) that is not above the new one.
  function victim(candidates, priority) {
    let chosen;
    for (const voice of candidates) {
      if (voice.priority > priority) continue;
      if (!chosen || voice.priority < chosen.priority) chosen = voice;
    }
    return chosen;
  }

  function begin(voice) {
    if (voice.done) return;
    const ctx = audioContext();
    const source = ctx.createBufferSource();
    source.buffer = voice.entry.buffer;
    source.loop = voice.loop;
    const gain = ctx.createGain();
    gain.gain.value = voice.gainValue;
    source.connect(gain);
    if (voice.pan && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = voice.pan;
      gain.connect(panner);
      panner.connect(master);
    } else {
      gain.connect(master);
    }
    if (voice.rate !== 1) source.playbackRate.value = voice.rate;
    source.onended = () => { voice.done = true; remove(voice); };
    voice.source = source;
    voice.gain = gain;
    source.start(0, voice.loop && voice.entry.buffer.duration ? voice.offset % voice.entry.buffer.duration : voice.offset);
  }

  function play(url, loopOrOptions, maybeOptions) {
    const options = typeof loopOrOptions === 'object' && loopOrOptions !== null ? loopOrOptions : { ...maybeOptions, loop: Boolean(loopOrOptions) };
    const key = String(url);
    const priority = options.priority ?? 0;
    const time = now();
    const limit = limits.get(key);
    const interval = limit?.minIntervalMs ?? minIntervalMs;
    const previous = lastStart.get(key);
    if (previous !== undefined && time - previous < interval) {
      counts.throttled++;
      return noop;
    }
    const same = voices.filter((voice) => voice.key === key);
    if (same.length >= (limit?.maxPerSound ?? maxPerSound)) {
      const chosen = victim(same, priority);
      if (!chosen) { counts.dropped++; return noop; }
      silence(chosen);
      counts.stolen++;
    }
    if (voices.length >= maxVoices) {
      const chosen = victim(voices, priority);
      if (!chosen) { counts.dropped++; return noop; }
      silence(chosen);
      counts.stolen++;
    }
    lastStart.set(key, time);
    const entry = load(key);
    const voice = { key, entry, priority, loop: options.loop === true, gainValue: options.gain ?? 1, pan: options.pan ?? 0,
      rate: options.rate ?? 1, offset: Math.max(0, options.offset ?? 0), startedAt: time, done: false, source: undefined, gain: undefined };
    voices.push(voice);
    counts.started++;
    if (entry.buffer) {
      if (!voice.loop && voice.offset >= entry.buffer.duration) { voice.done = true; remove(voice); return noop; }
      begin(voice);
    } else {
      // Start late rather than never; skip ahead by the load delay for one-shot sounds.
      entry.promise.then((buffer) => {
        if (voice.done) return;
        const late = voice.offset + Math.max(0, (now() - voice.startedAt) / 1000);
        if (!voice.loop && late >= buffer.duration) { voice.done = true; remove(voice); return; }
        voice.offset = voice.loop ? 0 : late;
        begin(voice);
      }, () => { voice.done = true; remove(voice); });
    }
    return () => silence(voice);
  }

  return {
    play,
    playAudio: (url, loop) => play(url, loop),
    preload: (urls) => Promise.all([urls].flat().map((url) => load(url).promise)),
    // Per-sound overrides: { maxPerSound, minIntervalMs }.
    limit(url, settings) { limits.set(String(url), { ...limits.get(String(url)), ...settings }); },
    stopAll() { for (const voice of [...voices]) silence(voice); },
    setVolume(value) { volume = value; if (master) master.gain.value = value; },
    resume: () => audioContext().resume?.(),
    // Resume on the first gesture on another target (autoUnlock uses window).
    unlockOn,
    get context() { return audio; },
    stats: () => ({ voices: voices.length, buffers: buffers.size, ...counts }),
  };
}
