import { sceneFromGameEvent } from './game-event.mjs';
import { engineCoordinates } from './engine-units.mjs';
import { planEngineEvent } from './engine-plan.mjs';

const identifier = /^[a-z0-9][\w.-]{0,63}$/i;
const timestamp = (value) => Number.isFinite(value) && value >= 0 && value <= 86_400_000;

export const hostRecordingSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'GSpec host recording', type: 'object', additionalProperties: false,
  required: ['version', 'units', 'casts'],
  properties: {
    version: { const: 1 },
    units: { const: { distance: 'px', time: 'ms', y: 'down' } },
    casts: { type: 'array', minItems: 1, maxItems: 256, items: { type: 'object', additionalProperties: false,
      required: ['id', 'player', 'startMs', 'event'],
      properties: {
        id: { type: 'string', pattern: identifier.source }, player: { type: 'string', pattern: identifier.source },
        startMs: { type: 'number', minimum: 0, maximum: 86_400_000 },
        event: { type: 'object', properties: Object.fromEntries(['origin', 'impact', 'target', 'listener'].map((name) => [name, {
          type: 'object', required: ['x', 'y'],
          properties: { x: { type: 'number', minimum: -1e6, maximum: 1e6 }, y: { type: 'number', minimum: -1e6, maximum: 1e6 } },
        }])) },
      } } },
  },
};

export function readHostRecording(recording) {
  const { version, units, casts } = recording ?? {};
  if (version !== 1 || Object.keys(recording).some((key) => !Object.hasOwn(hostRecordingSchema.properties, key)) ||
    units?.distance !== 'px' || units.time !== 'ms' || units.y !== 'down' || Object.keys(units).length !== 3 ||
    !Array.isArray(casts) || !casts.length || casts.length > 256) {
    throw new TypeError('Expected a version 1 host recording in downward-y pixels and milliseconds.');
  }
  const ids = new Set();
  return casts.map((cast, index) => {
    const { id, player, startMs, event } = cast ?? {};
    if (![id, player].every((name) => typeof name === 'string' && identifier.test(name)) ||
      ids.has(id) || !timestamp(startMs) || !event || Object.keys(cast).some((key) => !['id', 'player', 'startMs', 'event'].includes(key))) {
      throw new TypeError(`Invalid cast at casts[${index}].`);
    }
    ids.add(id);
    try { sceneFromGameEvent(event); }
    catch (error) { throw new TypeError(`casts[${index}].event: ${error.message}`, { cause: error }); }
    return { id, player, startMs, event: { ...structuredClone(event), sourceId: id, castId: id } };
  }).sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
}

export function hostReplay(payload, recording, options = {}) {
  return readHostRecording(recording).map(({ id, player, startMs, event }) => ({
    id, player, startMs, plan: planEngineEvent(payload, { ...options, event }),
  }));
}

export function selectHostPlayback(required, available, baked) {
  const missing = required.filter((name) => !available.includes(name));
  if (!missing.length) return { mode: 'live', missing };
  if (baked?.frames?.length) return { mode: 'baked', missing };
  throw new RangeError('No baked frames for features: ' + missing.join(', '));
}

export function reimportHostPrefab(previous, generated) {
  const nodes = new Map((previous?.nodes ?? []).map((node) => [node.id, node]));
  return { ...previous, ...generated,
    nodes: generated.nodes.map((node) => {
      const saved = nodes.get(node.id);
      return { ...node, ...(saved && { settings: { ...node.settings, ...saved.userSettings },
        userSettings: saved.userSettings, connections: saved.connections ?? node.connections }) };
    }).concat((previous?.nodes ?? []).filter(({ custom }) => custom)),
  };
}

export function hostTrace(plan, engine, pixelsPerUnit) {
  return { engine, elapsedMs: plan.durationMs, markers: plan.markers,
    cues: plan.events.map(({ name, x, y, timeMs, audio, audioAtMs, gain, sample }) => ({ name,
      pose: engineCoordinates(engine, { x, y, milliseconds: timeMs }, pixelsPerUnit),
      timeMs, audio, audioAtMs, gain, ...(sample && { sample }),
    })) };
}

// An instance owns its clock, delivered markers, corrections and audio lease.
export function createHostPlayback({ onMarker, onContact, startAudio } = {}) {
  let plan, elapsed = -1, timeScale = 1, playing = false, closeAudio;
  let corrections = new Set();
  function cancel() {
    playing = false;
    closeAudio?.();
    closeAudio = undefined;
  }
  return {
    attach(next, overrides = {}) {
      cancel();
      plan = next;
      if (!Number.isFinite(plan?.durationMs) || plan.durationMs <= 0) throw new RangeError('Expected a planned cast.');
      elapsed = -1;
      timeScale = 1;
      corrections = new Set();
      playing = true;
      closeAudio = startAudio?.(plan, structuredClone(overrides));
    },
    rate(value) {
      if (!Number.isFinite(value) || value < 0 || value > 8) throw new RangeError('Playback scale must be between 0 and 8.');
      timeScale = value;
    },
    advance(deltaMs, background = false) {
      if (!timestamp(deltaMs)) throw new RangeError('Playback delta must be in milliseconds.');
      if (!playing) return elapsed;
      const previous = elapsed;
      elapsed = Math.min(plan.durationMs, Math.max(0, previous) + deltaMs * timeScale);
      if (!background) for (const marker of plan.markers) {
        if (marker.timeMs > previous && marker.timeMs <= elapsed) onMarker?.(marker);
        if (!playing) return elapsed;
      }
      if (elapsed >= plan.durationMs) cancel();
      return elapsed;
    },
    correctContact({ id, at, point }) {
      if (!playing || typeof id !== 'string' || !identifier.test(id) || !timestamp(at) || corrections.has(id)) return false;
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Expected a finite corrected contact point.');
      corrections.add(id);
      onContact?.({ id, at, presentationAt: Math.max(at, elapsed), point: { x: point.x, y: point.y } });
      return true;
    },
    cancel,
  };
}
