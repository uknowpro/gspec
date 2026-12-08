import { clockElapsed } from './clocks.mjs';
import { activeMotionTime } from './motion-state.mjs';
import { motionFrameAt, motionPoseAt } from './motion.mjs';
import { impactAt, playheadTime, segmentActive } from './timeline.mjs';
import { echoFields } from './spec.mjs';

const histories = new WeakMap();
const epsilon = 1e-7;

export function customAfterimage(event) {
  return echoFields.some((key) => event[key] != null);
}

function timesAt(plan, motion, time) {
  const wall = plan.loop ? time % plan.duration : time;
  const impact = impactAt(plan, wall);
  const visual = impact.time;
  const motionTime = impact.motionTime ?? visual;
  const local = activeMotionTime(motion, motionTime);
  const hold = motionTime < wall || (plan.motionHolds
    ? plan.motionHolds.some(({ at, end }) => at <= wall && wall < end)
    : Boolean(plan.impacts?.some(({ at, hold, motion: track }) => !track && at === wall && hold > 0)))
    || Boolean(motion.holds?.some(({ at, end }) => at <= motionTime && motionTime < end));
  return { time, wall, visual, local, hold };
}

function stepTimes(plan, motion, previous, current) {
  const wall = current.time - previous.time;
  const visual = clockElapsed(plan.clocks?.visual, Math.max(previous.visual, current.visual - wall), current.visual);
  const local = previous.local === undefined || current.local === undefined ? 0
    : clockElapsed(motion.clock, Math.max(previous.local, current.local - wall), current.local);
  return { wall, visual: Math.max(0, visual), motion: Math.max(0, local) };
}

function fadeAt(mode, progress) {
  if (mode === 'out') return (1 - progress) ** 2;
  if (mode === 'step') return 1 - Math.floor(progress * 4) / 4;
  return 1 - progress;
}

function stateFor(plan, event, time) {
  if (!histories.has(plan)) histories.set(plan, new WeakMap());
  const states = histories.get(plan);
  let state = states.get(event);
  if (!state || time < state.time) {
    state = { time: event.time - 1, countdown: 0, age: 0, samples: [] };
    states.set(event, state);
  }
  return state;
}

function trace(plan, event, motion, step, state) {
  const current = timesAt(plan, motion, step);
  const previous = state.previous;
  const pose = motionPoseAt(motion, current.visual, current.local);
  const gap = pose && previous?.pose ? Math.hypot(pose.x - previous.pose.x, pose.y - previous.pose.y) : 0;
  const mode = event.echoMode ?? 'time';
  const amount = mode === 'distance' ? event.echoDistance ?? 18 : event.echoGap ?? 32;
  const delta = previous ? stepTimes(plan, motion, previous, current) : { wall: 0, visual: 0, motion: 0 };
  const disconnected = previous && (current.wall < previous.wall || current.local < previous.local || gap > (event.echoBreakDistance ?? Infinity));
  if (disconnected) {
    state.samples = [];
    state.countdown = 0;
  }
  const cel = mode === 'cel' && pose ? motionFrameAt(motion, current.local, pose) : undefined;
  state.previous = { ...current, pose, cel };
  state.time = step;
  state.age += delta[event.echoFadeClock ?? 'visual'];
  if (!pose || !segmentActive(event, step - event.time) || (current.hold && event.echoHold !== 'continue')) {
    return;
  }
  const emit = (time, age) => {
    state.samples.push({ time, age });
    if (state.samples.length > (event.echoCount ?? 4)) state.samples.shift();
  };
  if (mode === 'cel') {
    const changed = cel ? cel !== previous?.cel : pose.frame && previous?.pose?.frame !== pose.frame;
    if (changed || disconnected && (cel || pose.frame)) {
      emit(current.visual, state.age);
    }
  } else if (mode === 'distance') {
    if (!previous?.pose || !state.samples.length) emit(current.visual, state.age);
    else if (gap > 0) {
      const travelled = state.countdown + gap;
      const count = Math.floor((travelled + epsilon) / amount);
      const first = Math.max(0, count - (event.echoCount ?? 4));
      for (let index = first; index < count; index++) {
        const fraction = Math.max(0, Math.min(1, ((index + 1) * amount - state.countdown) / gap));
        emit(previous.visual + (current.visual - previous.visual) * fraction,
          state.age - delta[event.echoFadeClock ?? 'visual'] * (1 - fraction));
      }
      state.countdown = Math.max(0, travelled - count * amount);
    }
  } else {
    state.countdown += delta[event.echoClock ?? 'motion'];
    if (!state.samples.length || state.countdown >= amount - epsilon) {
      emit(current.visual, state.age);
      state.countdown = Math.max(0, state.countdown - amount);
    }
  }
}

export function afterimagesAt(plan, event, motion, milliseconds) {
  if (!motion) return [];
  let wall = playheadTime(plan, milliseconds);
  if (wall < event.time && plan.loop) wall += plan.duration;
  if (wall < event.time) return [];
  const state = stateFor(plan, event, wall);
  if (!state.previous) trace(plan, event, motion, event.time, state);
  for (let next = state.time + 1; next <= wall + epsilon; next++) trace(plan, event, motion, next, state);
  const extra = Math.max(0, wall - state.time);
  const latest = extra ? timesAt(plan, motion, wall) : state.previous;
  const age = state.age + stepTimes(plan, motion, state.previous, latest)[event.echoFadeClock ?? 'visual'];
  const life = event.echoLife ?? Math.min(240, event.lifetime);
  return state.samples.flatMap(({ time, age: born }) => {
    const progress = Math.max(0, (age - born) / life);
    return progress >= 1 ? [] : [{ time, progress, alpha: fadeAt(event.echoFade, progress) }];
  });
}
