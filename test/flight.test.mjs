import assert from 'node:assert/strict';
import test from 'node:test';
import { eventAudioDuration } from '../runtime/audio.mjs';
import { motionPoint } from '../runtime/motion.mjs';
import { activeMotionTime } from '../runtime/motion-state.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';

const source = `gspec 1
effect aimed {
  timeline length=5000ms
  input name=range default=220 min=80 max=260 unit=px
  input name=height default=52 min=10 max=80 unit=px
  input name=speed default=200 min=100 max=500 unit=px/s
  input name=route type=choice default=straight choices=straight,arc,curve
  marker name=cast at=100ms
  marker name=hit at=800ms
  motion name=orb
  flight motion=orb launch=@cast land=@hit flightSpeed=$speed flightRange=$range flightPath=$route arcHeight=$height
  joint name=tail motion=orb
  cue name=travel at=0ms sync=@cast flightOnly=true target=attached anchor=tail follow=false
    visual=glow audio=whoosh count=150 every=15ms lifetime=450ms
  cue name=hit at=0ms sync=@hit target=impact visual=flash audio=impact facing=surface
  cue name=bounce at=0ms target=flight-contacts flightContact=bounce facing=surface visual=ring count=5
}`;
const scene = { origin: { x: 20, y: 100 }, target: { x: 220, y: 100 } };
const pivot = { x: 0, y: 0 };

test('flight distance and speed control the path, its trail, and the impact marker', () => {
  const spec = parseSpec(source);
  const straight = planTimeline(spec, scene);
  assert.equal(straight.flight.end, 1100);
  assert.deepEqual(motionPoint(straight.motions[0], 600, pivot), { x: 120, y: 100, scale: 1 });
  const closer = planTimeline(spec, scene, { range: 100, speed: 400 });
  assert.equal(closer.flight.end, 350);
  assert.deepEqual(closer.flight.landing, { x: 120, y: 100 });
  const arcing = planTimeline(spec, scene, { route: 'arc' });
  assert.ok(arcing.flight.end > straight.flight.end);
  const middle = motionPoint(arcing.motions[0], (100 + arcing.flight.end) / 2, pivot);
  assert.ok(Math.abs(middle.x - 120) < 0.04 && middle.y < 50);
  const curved = planTimeline(spec, scene, { route: 'curve' });
  const before = motionPoint(curved.motions[0], 100 + (curved.flight.end - 100) / 4, pivot);
  const after = motionPoint(curved.motions[0], 100 + (curved.flight.end - 100) * 0.75, pivot);
  assert.ok(before.y > 100 && after.y < 100);
  assert.equal(closer.events.find(({ name }) => name === 'hit').time, 350);
});

test('live reflection and early impact place the cues, turn the projectile, and stop the flight sound', () => {
  const runtime = JSON.parse(JSON.stringify(serializeRuntime(parseSpec(source), { scene })));
  const plan = planRuntime(runtime, { event: { flightContacts: [
    { at: 430, point: { x: 86, y: 100 }, kind: 'bounce', normal: { x: -2, y: 0 } },
    { at: 590, point: { x: 54, y: 100 }, kind: 'pierce' },
    { at: 700, point: { x: 32, y: 100 }, kind: 'impact', normal: { x: 1, y: 0 } },
  ] } });
  assert.equal(plan.flight.end, 700);
  assert.equal(plan.markers.find(({ name }) => name === 'hit').timeMs, 700);
  const contact = plan.events.find(({ name }) => name === 'bounce');
  assert.deepEqual([contact.x, contact.y, contact.time], [86, 100, 430]);
  assert.equal(contact.facingOffset, 180);
  const hit = plan.events.find(({ name }) => name === 'hit');
  assert.deepEqual([hit.x, hit.y, hit.time], [32, 100, 700]);
  assert.ok(motionPoint(plan.motions[0], 500, pivot).x < contact.x);
  assert.equal(activeMotionTime(plan.motions[0], 700), undefined);
  const trail = plan.events.filter(({ name }) => name === 'travel').at(-1);
  assert.ok(trail.time + eventAudioDuration(trail, new Map(), plan) <= hit.time);
  assert.ok(visibilityAt(plan, 701).visible.every(({ event }) => event.name !== 'travel'));
});

test('split branches have their own motions and impact points and never spawn after an early hit', () => {
  const spec = parseSpec(source.replace('  flight motion=', '  motion name=left\n  motion name=right\n  flight motion=')
    .replace('arcHeight=$height', 'arcHeight=$height branches=left,right splitBy=time splitTime=500ms')
    .replace('\n}', '\n  cue name=branch_hit at=0ms sync=@hit target=flight-branches count=2 visual=flash\n}'));
  const plan = planTimeline(spec, scene);
  assert.deepEqual(plan.motions.map(({ name }) => name), ['orb', 'left', 'right']);
  const branchHits = plan.events.filter(({ name }) => name === 'branch_hit');
  assert.equal(branchHits.length, 2);
  assert.ok(branchHits[0].y < 100 && branchHits[1].y > 100);
  const runtime = serializeRuntime(spec, { scene });
  const early = planRuntime(runtime, { event: { flightContacts: [{ at: 400, point: { x: 80, y: 100 }, kind: 'impact' }] } });
  assert.equal(early.motions.length, 1);
  assert.ok(!early.events.some(({ name }) => name === 'branch_hit'));
});
