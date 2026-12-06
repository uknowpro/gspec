import { planRuntime, runtimeMarkers } from './runtime.mjs';

export function planEngineEvent(payload, options = {}) {
  const plan = planRuntime(payload, options);
  return {
    version: 1, durationMs: plan.duration, width: plan.width, height: plan.height, loop: plan.loop,
    markers: runtimeMarkers(plan, payload.spriteClips),
    events: plan.events.map(({ name, time, delay, activeFor, stateEnd, visual, audio, x, y, fromX, fromY, gain, gainScale, color, size, seed }) => ({
      name, timeMs: time, audioAtMs: time + (delay ?? 0), durationMs: Math.min(activeFor, (stateEnd ?? Infinity) - time),
      visual, audio, x, y, fromX, fromY, gain: gain * (gainScale ?? 1), color, size, seed,
    })),
    ...(plan.flight && { flight: plan.flight }),
    ...(plan.areaPhases && { areaPhases: plan.areaPhases }),
    ...(plan.states && { states: plan.states }),
  };
}

export function planEngineJSON(payloadJSON, optionsJSON = '{}') {
  try {
    return JSON.stringify(planEngineEvent(JSON.parse(payloadJSON), JSON.parse(optionsJSON)));
  } catch (error) {
    return JSON.stringify({ error: error.message });
  }
}
