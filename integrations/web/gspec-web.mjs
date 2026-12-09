// GSpec web game integration.
// Loads a catalog of exported effects, preloads them, and plays many instances at once from a
// game loop: `gspec.play(name, { x, y, level })`, then `gspec.update(dtMs)` and `gspec.draw(ctx)`
// every frame. Players and instance records are pooled, the number of live instances is capped
// by a budget, decoded pages are shared between effects that use one atlas, and sounds go
// through a voice-limited Web Audio mixer. Game rules stay in the game: GSpec only draws and
// plays what it is told to, and reports markers back.

import { createGSpecImageCache, createGSpecPlayer, frameAt, isLoopingGSpecAnimation, loadGSpecAnimation } from './web-pack-player.mjs';

export { createGSpecAudioMixer } from './audio-mixer.mjs';
export { createGSpecImageCache, createGSpecPlayer, drawGSpecFrame, frameAt, isLoopingGSpecAnimation, loadGSpecAnimation } from './web-pack-player.mjs';

const POLICIES = new Set(['oldest', 'lowest-priority', 'drop-new']);
const HIDDEN_MODES = new Set(['skip-late', 'drop', 'keep']);

// ---------------------------------------------------------------------------------------------
// Catalog

// Accepted shapes:
//   { "effects": { "spark": "spark/spark.frames.json" } }
//   { "effects": { "fireball": { "frames": "...", "levels": { "1": "...", "5": "..." },
//                                "priority": 2, "maxInstances": 40, "layer": 1 } } }
export function normalizeCatalog(value, base = globalThis.location?.href) {
  if (!value || typeof value !== 'object' || !value.effects || typeof value.effects !== 'object') {
    throw new TypeError('Expected a GSpec web catalog with an effects object.');
  }
  const effects = new Map();
  for (const [name, raw] of Object.entries(value.effects)) {
    const item = typeof raw === 'string' ? { frames: raw } : raw;
    if (!item || typeof item !== 'object') throw new TypeError(`Invalid catalog entry: ${name}`);
    const levels = Object.entries(item.levels ?? {}).map(([level, url]) => {
      const number = Number(level);
      if (!Number.isInteger(number) || typeof url !== 'string') throw new RangeError(`Invalid level ${level} for ${name}`);
      return { level: number, url: new URL(url, base).href };
    }).sort((a, b) => a.level - b.level);
    if (!item.frames && !levels.length) throw new TypeError(`Catalog entry ${name} needs frames or levels.`);
    const defaultLevel = item.defaultLevel ?? levels[0]?.level;
    effects.set(name, {
      name,
      url: item.frames ? new URL(item.frames, base).href : undefined,
      levels,
      defaultLevel,
      priority: item.priority ?? 0,
      maxInstances: item.maxInstances ?? Infinity,
      layer: item.layer ?? 0,
    });
  }
  return effects;
}

// The highest exported level at or below the requested one; the lowest level when below all.
export function levelURL(entry, level) {
  if (!entry.levels.length) return entry.url;
  const wanted = level ?? entry.defaultLevel;
  if (wanted === undefined && entry.url) return entry.url;
  let chosen = entry.levels[0];
  for (const item of entry.levels) if (item.level <= wanted) chosen = item;
  return chosen.url;
}

// ---------------------------------------------------------------------------------------------
// Drawing with transforms and tint

const defaultCanvas = (width, height) => {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

// Tinted copies of frame rectangles, kept in a small least-recently-used cache.
// mode "multiply" keeps shading; "fill" paints the silhouette (hit flashes).
export function createTintCache({ createCanvas = defaultCanvas, limit = 256 } = {}) {
  const entries = new Map();
  const ids = new WeakMap();
  let nextId = 0;
  return {
    get size() { return entries.size; },
    get(image, frame, tint, amount = 1, mode = 'multiply') {
      let id = ids.get(image);
      if (id === undefined) ids.set(image, id = ++nextId);
      const key = `${id}|${frame.x},${frame.y},${frame.width},${frame.height}|${tint}|${amount}|${mode}`;
      let canvas = entries.get(key);
      if (canvas) {
        entries.delete(key);
        entries.set(key, canvas);
        return canvas;
      }
      canvas = createCanvas(frame.width, frame.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
      context.globalAlpha = amount;
      context.fillStyle = tint;
      if (mode === 'fill') {
        context.globalCompositeOperation = 'source-atop';
        context.fillRect(0, 0, frame.width, frame.height);
      } else {
        context.globalCompositeOperation = 'multiply';
        context.fillRect(0, 0, frame.width, frame.height);
        context.globalAlpha = 1;
        context.globalCompositeOperation = 'destination-in';
        context.drawImage(image, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
      }
      entries.set(key, canvas);
      if (entries.size > limit) entries.delete(entries.keys().next().value);
      return canvas;
    },
    clear() { entries.clear(); },
  };
}

// Draws the frame at `time` with the pivot at (x, y). `options` may hold flipX, flipY, scale,
// scaleX, scaleY, rotation (radians, clockwise on canvas), alpha, tint (#RRGGBB), tintAmount,
// tintMode and blend (a canvas globalCompositeOperation such as "lighter").
export function drawGSpecFrameTransformed(context, animation, time, options = {}, tints, offsetX = 0, offsetY = 0) {
  const frame = frameAt(animation, time);
  const alpha = options.alpha ?? 1;
  if (alpha <= 0) return frame;
  const { pivot } = animation.manifest;
  const image = animation.images.get(frame.file);
  const x = (options.x ?? 0) + offsetX;
  const y = (options.y ?? 0) + offsetY;
  const dx = (frame.offsetX ?? 0) - pivot.x;
  const dy = (frame.offsetY ?? 0) - pivot.y;
  const scaleX = (options.scaleX ?? options.scale ?? 1) * (options.flipX ? -1 : 1);
  const scaleY = (options.scaleY ?? options.scale ?? 1) * (options.flipY ? -1 : 1);
  const rotation = options.rotation ?? 0;
  const tint = options.tint;
  if (scaleX === 1 && scaleY === 1 && !rotation && alpha === 1 && !tint && !options.blend) {
    context.drawImage(image, frame.x, frame.y, frame.width, frame.height, x + dx, y + dy, frame.width, frame.height);
    return frame;
  }
  context.save();
  context.translate(x, y);
  if (rotation) context.rotate(rotation);
  if (scaleX !== 1 || scaleY !== 1) context.scale(scaleX, scaleY);
  if (alpha !== 1) context.globalAlpha *= alpha;
  if (options.blend) context.globalCompositeOperation = options.blend;
  if (tint) {
    if (!tints) throw new TypeError('Pass a tint cache to draw tinted frames.');
    const tinted = tints.get(image, frame, tint, options.tintAmount ?? 1, options.tintMode ?? 'multiply');
    context.drawImage(tinted, 0, 0, frame.width, frame.height, dx, dy, frame.width, frame.height);
  } else {
    context.drawImage(image, frame.x, frame.y, frame.width, frame.height, dx, dy, frame.width, frame.height);
  }
  context.restore();
  return frame;
}

// ---------------------------------------------------------------------------------------------
// Effect system

const TRANSFORM_DEFAULTS = { x: 0, y: 0, flipX: false, flipY: false, scale: 1, scaleX: undefined, scaleY: undefined,
  rotation: 0, alpha: 1, tint: undefined, tintAmount: 1, tintMode: 'multiply', blend: undefined };

// An instance record doubles as the handle returned by play(). Records are recycled once an
// effect ends: keep `handle.id` and use `gspec.isActive(id)` or `gspec.stop(id)` when a handle
// may outlive its effect.
class EffectInstance {
  constructor(system) {
    this.system = system;
    this.id = 0;
    this.live = false;
    Object.assign(this, TRANSFORM_DEFAULTS);
  }
  get active() { return this.live; }
  stop() { if (this.live) this.system.stop(this.id); }
  set(values) { if (this.live) Object.assign(this, values); return this; }
}

export function createGSpecWeb({
  catalog,
  base = globalThis.location?.href,
  fetcher = (url) => fetch(url),
  decode = (blob) => createImageBitmap(blob),
  images,
  load = loadGSpecAnimation,
  audio,
  maxInstances = 256,
  policy = 'oldest',
  maxStartsPerUpdate = Infinity,
  poolLimit = 1024,
  tints = createTintCache(),
  visibility = globalThis.document,
  // The game's clock in milliseconds, used by play({ startAt }) and while the page is hidden.
  clock = () => globalThis.performance?.now() ?? Date.now(),
  // What play() does while `visibility.hidden` (a background tab, where requestAnimationFrame
  // and so update() stop): 'skip-late' starts the effect on the clock so that, when updates
  // resume, it shows only what is left of it and is skipped if it has already ended; 'drop'
  // ignores the call; 'keep' starts it from the beginning when updates resume.
  hidden = 'skip-late',
  // Live-instance budget while the page is hidden.
  maxHiddenInstances = 32,
} = {}) {
  if (!POLICIES.has(policy)) throw new RangeError(`policy must be one of ${[...POLICIES].join(', ')}`);
  if (!HIDDEN_MODES.has(hidden)) throw new RangeError(`hidden must be one of ${[...HIDDEN_MODES].join(', ')}`);
  if (!(maxInstances >= 1)) throw new RangeError('maxInstances must be at least 1.');
  const pages = images ?? createGSpecImageCache({ fetcher, decode });
  let effects = catalog ? normalizeCatalog(catalog, base) : new Map();
  const slots = new Map();
  const active = [];
  const pool = [];
  const drawList = [];
  const perEffect = new Map();
  let live = 0;
  let serial = 0;
  let startsThisUpdate = 0;
  let layered = false;
  const counts = { started: 0, finished: 0, stopped: 0, stolen: 0, dropped: 0, skipped: 0, created: 0, playersCreated: 0 };

  function slotFor(url) {
    let slot = slots.get(url);
    if (!slot) {
      slot = { url, animation: undefined, error: undefined, players: [], promise: undefined };
      slot.promise = Promise.resolve().then(() => load(url, { fetcher, decode, images: pages, sharedAudio: true })).then((animation) => {
        slot.animation = animation;
        return animation;
      }, (error) => {
        slot.error = error;
        slots.delete(url);
        throw error;
      });
      slot.promise.catch(() => {});
      slots.set(url, slot);
    }
    return slot;
  }

  function makePlayer(slot) {
    const binding = { record: undefined };
    counts.playersCreated++;
    const player = createGSpecPlayer(slot.animation, {
      visibility,
      onMarker(marker) { const record = binding.record; record?.onMarker?.(marker, record); },
      onFinish() { if (binding.record) binding.record.finished = true; },
      playAudio: audio ? (url, loop, offset) => audio.play(url, { loop, offset, priority: binding.record?.priority ?? 0,
        gain: binding.record?.volume ?? 1, pan: binding.record?.pan ?? 0 }) : undefined,
    });
    return { player, binding };
  }

  // Effect time at which a pending record starts now: its offset plus, for time-synced records,
  // how far the clock has passed `startAt`.
  const startTime = (record) => record.offsetMs + (record.startAt === undefined ? 0 : Math.max(0, clock() - record.startAt) * record.speed);

  // Returns false when the record was skipped because it would start after its end.
  function attach(record, at) {
    const slot = record.slot;
    record.pending = false;
    if (at > 0 && (at >= record.lifetimeMs || !isLoopingGSpecAnimation(slot.animation) && at >= slot.animation.duration)) {
      release(record, 'skipped');
      return false;
    }
    const pooled = slot.players.pop() ?? makePlayer(slot);
    pooled.binding.record = record;
    record.player = pooled;
    record.elapsed = at;
    record.fresh = true; // the first update shows the start time
    pooled.player.start({ at, earlierMarkers: record.earlierMarkers });
    return true;
  }

  function release(record, reason) {
    if (!record.live) return;
    record.live = false;
    live--;
    perEffect.set(record.name, perEffect.get(record.name) - 1);
    if (record.player) {
      record.player.player.stop();
      record.player.binding.record = undefined;
      record.slot.players.push(record.player);
      record.player = undefined;
    }
    counts[reason]++;
    record.onEnd?.(reason, record);
  }

  function pickVictim(candidates, priority) {
    let chosen;
    for (const record of candidates) {
      if (!record.live || record.priority > priority) continue;
      if (!chosen) { chosen = record; if (policy === 'oldest') break; continue; }
      if (record.priority < chosen.priority) chosen = record;
    }
    return chosen;
  }

  function makeRoom(name, priority, cap, limit) {
    if (cap !== Infinity && (perEffect.get(name) ?? 0) >= cap) {
      if (policy === 'drop-new') return false;
      const victim = pickVictim(active.filter((record) => record.name === name), priority);
      if (!victim) return false;
      release(victim, 'stolen');
    }
    if (live >= limit) {
      if (policy === 'drop-new') return false;
      const victim = pickVictim(active, priority);
      if (!victim) return false;
      release(victim, 'stolen');
    }
    return true;
  }

  function play(name, options = {}) {
    const entry = effects.get(name);
    if (!entry) throw new Error(`Unknown GSpec effect: ${name}`);
    const priority = options.priority ?? entry.priority;
    const isHidden = Boolean(visibility?.hidden);
    if (isHidden && hidden === 'drop' || startsThisUpdate >= maxStartsPerUpdate
      || !makeRoom(name, priority, options.maxInstances ?? entry.maxInstances, isHidden ? Math.min(maxInstances, maxHiddenInstances) : maxInstances)) {
      counts.dropped++;
      return null;
    }
    const url = levelURL(entry, options.level);
    const slot = slotFor(url);
    let record = pool.pop();
    if (!record) { record = new EffectInstance(system); counts.created++; }
    Object.assign(record, TRANSFORM_DEFAULTS);
    record.id = ++serial;
    record.name = name;
    record.level = options.level ?? entry.defaultLevel;
    record.slot = slot;
    record.priority = priority;
    record.layer = options.layer ?? entry.layer;
    record.speed = options.speed ?? 1;
    record.volume = options.volume ?? 1;
    record.pan = options.pan ?? 0;
    record.lifetimeMs = options.lifetimeMs ?? Infinity;
    record.onMarker = options.onMarker;
    record.onEnd = options.onEnd;
    // startAt: clock time (ms) the effect began or should begin, for events that arrive late or
    // are shown behind an interpolation delay. offsetMs: start this far into the effect.
    if (options.startAt !== undefined && !Number.isFinite(options.startAt)) throw new RangeError('startAt must be a clock time in milliseconds.');
    if (options.offsetMs !== undefined && !(options.offsetMs >= 0)) throw new RangeError('offsetMs must be zero or more.');
    record.startAt = options.startAt ?? (isHidden && hidden === 'skip-late' ? clock() : undefined);
    record.offsetMs = options.offsetMs ?? 0;
    record.earlierMarkers = Boolean(options.earlierMarkers);
    record.finished = false;
    record.elapsed = 0;
    record.live = true;
    record.pending = true;
    record.player = undefined;
    for (const key in TRANSFORM_DEFAULTS) if (options[key] !== undefined) record[key] = options[key];
    if (record.layer) layered = true;
    live++;
    perEffect.set(name, (perEffect.get(name) ?? 0) + 1);
    startsThisUpdate++;
    counts.started++;
    active.push(record);
    // Time-synced records start in update(), against the clock.
    if (slot.animation && record.startAt === undefined && !attach(record, record.offsetMs)) return null;
    return record;
  }

  function update(deltaMs) {
    if (!Number.isFinite(deltaMs) || deltaMs < 0) throw new RangeError('update() needs elapsed milliseconds.');
    startsThisUpdate = 0;
    // Effects started from marker callbacks during this pass are advanced from the next update.
    const count = active.length;
    for (let index = 0; index < count; index++) {
      const record = active[index];
      if (!record.live) continue;
      if (record.pending) {
        if (record.slot.error) { release(record, 'stopped'); continue; }
        if (!record.slot.animation || record.startAt !== undefined && clock() < record.startAt) continue;
        if (!attach(record, startTime(record))) continue;
        record.fresh = false;
      } else if (record.fresh) {
        record.fresh = false;
      } else {
        record.elapsed += deltaMs * record.speed;
      }
      record.player.player.advance(record.elapsed);
      if (record.live && (record.finished || record.elapsed >= record.lifetimeMs)) release(record, 'finished');
    }
    let write = 0;
    for (let index = 0; index < active.length; index++) {
      const record = active[index];
      if (record.live) active[write++] = record;
      else if (pool.length < poolLimit) {
        record.onMarker = record.onEnd = record.slot = undefined;
        pool.push(record);
      }
    }
    active.length = write;
  }

  function draw(context, { offsetX = 0, offsetY = 0 } = {}) {
    drawList.length = 0;
    for (const record of active) if (record.live && !record.pending) drawList.push(record);
    if (layered) drawList.sort((a, b) => a.layer - b.layer);
    for (const record of drawList) {
      drawGSpecFrameTransformed(context, record.slot.animation, record.elapsed, record, tints, offsetX, offsetY);
    }
    return drawList.length;
  }

  function find(id) {
    if (id instanceof EffectInstance) return id.live ? id : undefined;
    for (const record of active) if (record.id === id && record.live) return record;
    return undefined;
  }

  const system = {
    async loadCatalog(source) {
      let value = source;
      let from = base;
      if (typeof source === 'string' || source instanceof URL) {
        const response = await fetcher(new URL(source, base).href);
        if (!response.ok) throw new Error('Could not load GSpec catalog: ' + source);
        from = response.url || new URL(source, base).href;
        value = await response.json();
      }
      for (const [name, entry] of normalizeCatalog(value, from)) effects.set(name, entry);
      return [...effects.keys()];
    },
    // Loads every level of the named effects (all effects by default) and their sounds.
    async preload(names = [...effects.keys()], { levels } = {}) {
      const urls = new Set();
      for (const name of [names].flat()) {
        const entry = effects.get(name);
        if (!entry) throw new Error(`Unknown GSpec effect: ${name}`);
        if (levels) for (const level of [levels].flat()) urls.add(levelURL(entry, level));
        else {
          if (entry.url) urls.add(entry.url);
          for (const { url } of entry.levels) urls.add(url);
        }
      }
      const animations = await Promise.all([...urls].map((url) => slotFor(url).promise));
      if (audio?.preload) await audio.preload(animations.map(({ audioURL }) => audioURL).filter(Boolean));
      return animations.length;
    },
    play,
    update,
    draw,
    stop(id) { const record = find(id); if (record) release(record, 'stopped'); return Boolean(record); },
    stopAll(name) { for (const record of active) if (record.live && (name === undefined || record.name === name)) release(record, 'stopped'); },
    isActive: (id) => Boolean(find(id)),
    get(id) { return find(id); },
    // Releases decoded pages of effects with no live instance.
    unload(name) {
      const keep = new Set(active.filter((record) => record.live).map((record) => record.slot.url));
      for (const [url, slot] of slots) {
        if (keep.has(url)) continue;
        if (name !== undefined) {
          const entry = effects.get(name);
          if (!entry || url !== entry.url && !entry.levels.some((item) => item.url === url)) continue;
        }
        for (const { player } of slot.players) player.dispose();
        slot.animation?.close();
        slots.delete(url);
      }
    },
    get count() { return live; },
    effects: () => [...effects.keys()],
    levels: (name) => effects.get(name)?.levels.map(({ level }) => level) ?? [],
    // Clock time `ms` from now, for play({ startAt }).
    now: () => clock(),
    stats: () => ({ active: live, pending: active.filter((record) => record.live && record.pending).length,
      pooled: pool.length, animations: slots.size, ...counts }),
    dispose() {
      system.stopAll();
      update(0);
      system.unload();
      tints.clear?.();
      audio?.stopAll?.();
    },
  };
  return system;
}
