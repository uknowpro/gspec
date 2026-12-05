import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSpec } from '../spec.mjs';
import { planTimeline, playheadTime, visibleEvents } from '../timeline.mjs';

const fixture = `effect chain {
  input name=combo default=3 min=1 max=4
  timeline length=1000ms seed=42 loop=true
  cue name=hit at=100ms every=100ms count=$combo
    visual=ring target=area spread=60px
  cue name=end at=940ms visual=glow lifetime=200ms
}`;

test('compiles deterministic ordering, seeded positions and input bounds', () => {
  const effect = parseSpec(fixture);
  const plan = planTimeline(effect);
  assert.deepEqual(plan.events.map(({ time }) => time), [100, 200, 300, 940]);
  assert.deepEqual(plan, planTimeline(effect));
  assert.equal(planTimeline(effect, {}, { combo: 50 }).events.length, 5);
  assert.ok(plan.events.filter(({ name }) => name === 'hit').every(({ x, y }) => Math.hypot(x - 180, y - 122) <= 60));
});

test('seeks and keeps visible tails across loop boundaries', () => {
  const plan = planTimeline(parseSpec(fixture));
  assert.equal(playheadTime(plan, 1010), 10);
  assert.deepEqual(visibleEvents(plan, 1010).map(({ event, age }) => [event.name, age]), [['end', 70]]);
  assert.deepEqual(visibleEvents(plan, 10), visibleEvents(plan, 1010));
});

test('nearest selects unique reachable targets in increasing distance order', () => {
  const source = `effect arc {
    timeline length=600ms
    cue at=10ms every=30ms count=8 target=nearest spread=40px visual=bolt
  }`;
  const plan = planTimeline(parseSpec(source), {
    origin: { x: 0, y: 0 },
    entities: [{ id: 'far', x: 90, y: 0 }, { id: 'b', x: 24, y: -2 }, { id: 'a', x: 10, y: 0 }],
  });
  assert.deepEqual(plan.events.map(({ entity, time }) => [entity, time]), [['a', 10], ['b', 40]]);
});
import { impactAt, valueAt } from '../timeline.mjs';

test('cue-relative keyframes and impact holds use independent clocks', () => {
  const spec = parseSpec(`effect hit {
    timeline length=600ms
    cue name=burst at=100ms visual=ring audio=bell size=10px gain=20%
    key cue=burst property=size at=100ms value=30px ease=linear
    key cue=burst property=gain at=80ms value=60% ease=step
    impact at=140ms hold=35ms shake=3px
  }`);
  const plan = planTimeline(spec);
  assert.equal(valueAt(plan.events[0], 'size', 50), 20);
  assert.equal(valueAt(plan.events[0], 'gain', 60), 0.2);
  assert.equal(valueAt(plan.events[0], 'gain', 80), 0.6);
  assert.equal(impactAt(plan, 158).time, 140);
  assert.notEqual(impactAt(plan, 158).offsetX, 0);
  assert.equal(impactAt(plan, 176).time, 176);
  assert.equal(plan.events[0].time, 100);
});
