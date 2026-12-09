function checkFrames(value) {
  if (![1, 2].includes(value?.version) || !Array.isArray(value.frames) || !value.frames.length ||
      !Number.isFinite(value.pivot?.x) || !Number.isFinite(value.pivot?.y)) {
    throw new TypeError('Expected a GSpec frame manifest.');
  }
  // A single-atlas manifest names its page once with `atlas`; frames may then omit `file`.
  if (value.atlas !== undefined && !relativeFile(value.atlas)) throw new RangeError('Invalid GSpec atlas path.');
  let limit = 0;
  for (const frame of value.frames) {
    if (frame && frame.file === undefined && value.atlas !== undefined) frame.file = value.atlas;
    if (![frame.timeMs, frame.durationMs, frame.width, frame.height, frame.x, frame.y].every(Number.isFinite) ||
      frame.timeMs < limit - .01 || frame.durationMs <= 0 || frame.width < 1 || frame.height < 1 || frame.x < 0 || frame.y < 0 ||
      !relativeFile(frame.file)) throw new RangeError('Invalid GSpec frame data.');
    limit = frame.timeMs + frame.durationMs;
  }
  return limit;
}
const relativeFile = (name) => typeof name === 'string' && /^[\w.-]+$/i.test(name) && name !== '.' && name !== '..';
const audioFile = (name) => relativeFile(name) || typeof name === 'string' && name.startsWith('../') && relativeFile(name.slice(3));

// Decoded pages shared between manifests by absolute URL, so effects packed into one atlas
// image decode it once. Each acquire() needs a matching release(); the last release closes it.
export function createGSpecImageCache({ fetcher = fetch, decode = createImageBitmap } = {}) {
  const entries = new Map();
  return {
    get size() { return entries.size; },
    acquire(url) {
      const key = String(url);
      let entry = entries.get(key);
      if (!entry) {
        entry = { count: 0, promise: Promise.resolve().then(async () => {
          const response = await fetcher(key);
          if (!response.ok) throw new Error('Could not load GSpec image: ' + key);
          return decode(await response.blob());
        }) };
        entries.set(key, entry);
        entry.promise.catch(() => { if (entries.get(key) === entry) entries.delete(key); });
      }
      entry.count++;
      return entry.promise;
    },
    release(url) {
      const key = String(url);
      const entry = entries.get(key);
      if (!entry || --entry.count > 0) return;
      entries.delete(key);
      void entry.promise.then((image) => image.close?.(), () => {});
    },
  };
}

// `sharedAudio` also accepts a sound in the parent folder ("../fx-<hash>.wav"), which web
// catalogs use so the levels of one effect share an unchanged sound.
export async function loadGSpecAnimation(url, { fetcher = fetch, decode = createImageBitmap, images: shared, sharedAudio = false } = {}) {
  const response = await fetcher(url);
  if (!response.ok) throw new Error('Could not load GSpec manifest: ' + url);
  const source = response.url || new URL(url, globalThis.location?.href).href;
  const manifest = await response.json();
  const duration = checkFrames(manifest);
  const images = new Map();
  const leased = [];
  const closeAll = () => {
    if (shared) for (const key of leased.splice(0)) shared.release(key);
    else for (const image of images.values()) image.close?.();
    images.clear();
  };
  try {
    for (const name of new Set(manifest.frames.map(({ file }) => file))) {
      if (shared) {
        const key = new URL(name, source).href;
        const image = await shared.acquire(key); // a failed page drops its own cache entry
        leased.push(key);
        images.set(name, image);
        continue;
      }
      const image = await fetcher(new URL(name, source));
      if (!image.ok) throw new Error('Could not load GSpec image: ' + name);
      images.set(name, await decode(await image.blob()));
    }
    for (const frame of manifest.frames) {
      const image = images.get(frame.file);
      if (frame.x + frame.width > image.width || frame.y + frame.height > image.height) throw new RangeError('Frame exceeds its page.');
    }
    const audio = manifest.audio;
    if (audio && !(sharedAudio ? audioFile(audio) : relativeFile(audio))) throw new RangeError('Invalid GSpec audio path.');
    return { manifest, images, duration, audioURL: audio ? new URL(audio, source).href : undefined, close: closeAll };
  } catch (error) {
    closeAll();
    throw error;
  }
}

export function createGSpecAnimationCache({ load = loadGSpecAnimation, base = globalThis.location?.href } = {}) {
  const entries = new Map();
  function reserve(url) {
    const key = new URL(url, base).href;
    let entry = entries.get(key);
    if (!entry) {
      entry = { count: 0, promise: Promise.resolve().then(() => load(key)) };
      entries.set(key, entry);
      const clear = () => { if (entries.get(key) === entry) entries.delete(key); };
      entry.promise.catch(clear);
    }
    entry.count++;
    let released = false;
    return { ready: entry.promise, release() {
      if (released) return;
      released = true;
      if (--entry.count > 0) return;
      if (entries.get(key) === entry) entries.delete(key);
      void entry.promise.then((animation) => animation.close(), () => {});
    } };
  }
  return { prefetch: reserve, async acquire(url) {
    const reference = reserve(url);
    try { return { animation: await reference.ready, release: reference.release }; }
    catch (error) { reference.release(); throw error; }
  } };
}

export function frameAt(animation, time) {
  const { duration, manifest } = animation;
  if (!Number.isFinite(time)) throw new RangeError('Use a finite frame time.');
  const loop = manifest.loop || manifest.playback === 'loop';
  const position = loop && time >= 0 ? time % duration : Math.max(0, Math.min(duration, time));
  return manifest.frames.findLast((frame) => frame.timeMs <= position + .0001) ?? manifest.frames[0];
}

export function drawGSpecFrame(context, animation, time, x = 0, y = 0) {
  const frame = frameAt(animation, time);
  const { pivot } = animation.manifest;
  context.drawImage(animation.images.get(frame.file), frame.x, frame.y, frame.width, frame.height,
    x + (frame.offsetX ?? 0) - pivot.x, y + (frame.offsetY ?? 0) - pivot.y, frame.width, frame.height);
  return frame;
}

export const isLoopingGSpecAnimation = (animation) => Boolean(animation.manifest.loop || animation.manifest.playback === 'loop');

export function createGSpecPlayer(animation, { onMarker, onFinish, playAudio, visibility = globalThis.document } = {}) {
  const markers = [...(animation.manifest.markers ?? [])].filter(({ timeMs }) =>
    Number.isFinite(timeMs) && timeMs >= 0 && timeMs <= animation.duration).sort((a, b) => a.timeMs - b.timeMs);
  const loop = isLoopingGSpecAnimation(animation);
  let state = { playing: false, elapsed: -1 };
  let clearAudio;
  let skipToResume = false;
  const onVisibility = () => { if (visibility.hidden && state.playing) skipToResume = true; };
  visibility?.addEventListener('visibilitychange', onVisibility);
  function stop() {
    state = { ...state, playing: false };
    if (typeof clearAudio === 'function') clearAudio();
    clearAudio = undefined;
  }
  return {
    // start({ at }) begins `at` ms into the animation (a late or time-synced start): markers
    // before `at` do not fire unless `earlierMarkers` is true, and the sound starts at the same
    // offset (`playAudio(url, loop, offsetSeconds)`).
    start({ at = 0, earlierMarkers = false } = {}) {
      if (!Number.isFinite(at) || at < 0) throw new RangeError('Player start time must be zero or more milliseconds.');
      stop();
      skipToResume = Boolean(visibility?.hidden);
      state = { playing: true, elapsed: at > 0 && !earlierMarkers ? at : -1, inclusive: true };
      clearAudio = animation.audioURL ? playAudio?.(animation.audioURL, loop, at / 1000) : undefined;
    },
    stop,
    dispose() {
      stop();
      visibility?.removeEventListener('visibilitychange', onVisibility);
    },
    seek(elapsed) {
      const frame = frameAt(animation, elapsed);
      stop();
      state.elapsed = Math.max(0, loop ? elapsed : Math.min(elapsed, animation.duration));
      return frame;
    },
    advance(elapsed) {
      if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed < state.elapsed) throw new RangeError('Player time must advance monotonically.');
      if (!state.playing) return frameAt(animation, state.elapsed);
      const suppress = skipToResume || visibility?.hidden;
      skipToResume = Boolean(visibility?.hidden);
      const current = state;
      const cycle = Math.floor(Math.max(0, state.elapsed) / animation.duration);
      const through = loop ? Math.floor(elapsed / animation.duration) : 0;
      if (!suppress && markers.length && (through - cycle) * markers.length > 10_000) throw new RangeError('Advance in shorter steps to preserve all animation markers.');
      for (let pass = cycle; !suppress && markers.length && pass <= through; pass++) {
        const since = pass === cycle ? state.elapsed : -1;
        const base = pass * animation.duration;
        for (const marker of markers) {
          const time = base + marker.timeMs;
          if (time < since || time === since && !(state.inclusive && since >= 0) || time > elapsed) continue;
          onMarker?.({ ...marker, elapsed: base + marker.timeMs });
          if (current !== state) return frameAt(animation, elapsed);
        }
      }
      state.elapsed = elapsed;
      state.inclusive = false;
      if (!loop && elapsed >= animation.duration) {
        stop();
        onFinish?.();
      }
      return frameAt(animation, elapsed);
    },
  };
}
