import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { eventAudioDuration } from '../runtime/audio.mjs';
import { motionPoint, motionPoseAt, motionZonesAt } from '../runtime/motion.mjs';
import { activeMotionTime } from '../runtime/motion-state.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { impactAt, planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { sampleScene } from '../web/samples.mjs';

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

test('the formation switches ports at 64 ms intervals and captures each rotating muzzle', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/twin_drone_range.gspec', import.meta.url), 'utf8'));
  const context = sampleScene(effect, 15);
  const plan = planTimeline(effect, context);
  const motion = plan.motionByName.get('formation');
  const shots = plan.events.filter(({ name }) => name.endsWith('-flare'));
  assert.deepEqual(shots.map(({ time }) => time), [420, 484, 548, 612, 676, 740]);
  for (const [index, event] of shots.entries()) {
    const port = index % 2 ? 'lower' : 'upper';
    const point = motionPoint(motion, event.time, plan.joints.get(port + '-port'));
    assert.equal(event.name, port + '-flare');
    assert.equal(event.facingOffset, motionPoseAt(motion, event.time).angle);
    assert.deepEqual([event.x, event.y], [point.x, point.y]);
  }
  const native = planRuntime(JSON.parse(JSON.stringify(serializeRuntime(effect, { scene: context }))));
  assert.deepEqual(native.events.filter(({ name }) => name.endsWith('-flare')).map(({ x, y, facingOffset }) => [x, y, facingOffset]),
    shots.map(({ x, y, facingOffset }) => [x, y, facingOffset]));
});

test('the reload example keeps fire, rest, reload and recover linked to the selected animation frames', () => {
  const source = readFileSync(new URL('../examples/drone_reload_loop.gspec', import.meta.url), 'utf8');
  const effect = parseSpec(source);
  const runtime = JSON.parse(JSON.stringify(serializeRuntime(effect, { scene: sampleScene(effect, 15) })));
  const plan = planRuntime(runtime);
  const times = [240, 340, 590, 860];
  assert.deepEqual(plan.markers.map(({ name, timeMs }) => [name, timeMs]), ['fire', 'rest', 'reload', 'ready'].map((name, index) => [name, times[index]]));
  assert.deepEqual(plan.events.map(({ time }) => time), times);
  assert.ok(plan.events.every(({ entity }) => entity === 'port'));
  const revised = parseSpec(source.replace('exposure = 250ms', 'exposure = 300ms'));
  const replayed = planRuntime(serializeRuntime(revised));
  assert.deepEqual(replayed.events.map(({ time }) => time), [240, 340, 640, 910]);
});

test('spiral routes, pass-through contacts, and independently timed child shots survive export', () => {
  const fx = parseSpec(source
    .replace('choices=straight,arc,curve', 'choices=straight,arc,curve,spiral')
    .replace('  flight motion=', '  motion name=child\n  cue name=pierce at=0ms target=flight-contacts flightContact=pierce visual=particles\n  flight motion=')
    .replace('arcHeight=$height', 'arcHeight=$height spiralTurns=2.5 spiralRadius=22px flightRadius=2px branches=child splitBy=contact branchSpeed=150px/s branchRange=90px branchSpeedCurve=0:1.5/1:0.5'));
  const obstacles = [
    { x: 68, y: 66, width: 2, height: 90, kind: 'pierce', material: 'glass' },
    { x: 175, y: 82, width: 2, height: 45, kind: 'impact', material: 'stone' },
  ];
  const runtime = serializeRuntime(fx, { scene });
  const event = { flightObstacles: obstacles };
  const result = planEngineEvent(runtime, { event });
  const [pierce, impact] = result.flight.contacts.filter(({ branch }) => !branch);
  assert.deepEqual([pierce.kind, pierce.source, pierce.material, pierce.point.x], ['pierce', 'scene', 'glass', 66]);
  assert.deepEqual([impact.kind, impact.source, impact.material, impact.point.x], ['impact', 'scene', 'stone', 173]);
  assert.equal(result.flight.branches.length, 1);
  assert.ok(result.flight.branches[0].at !== result.flight.end);
  assert.equal(result.events.find(({ name }) => name === 'pierce').flightHit.material, 'glass');
  const spiralling = planRuntime(runtime, { inputs: { route: 'spiral' } });
  const line = spiralling.motionByName.get('orb').poses;
  assert.ok(Math.min(...line.map(({ y }) => y)) < 86);
  assert.ok(Math.max(...line.map(({ y }) => y)) > 114);
  const authoritative = planEngineEvent(runtime, { event: { flightContacts: [{ at: 360, point: { x: 74, y: 99 }, kind: 'pierce' },
    { at: 860, point: { x: 161, y: 110 }, normal: { x: -1, y: 0 }, kind: 'impact' }] } });
  assert.equal(authoritative.flight.end, 860);
  assert.equal(authoritative.events.find(({ name }) => name === 'pierce').flightHit.source, 'host');
});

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

test('curved speed, homing, force fields, and swept contacts change trajectory deterministically', () => {
  const accelerated = parseSpec(source.replace('arcHeight=$height', 'arcHeight=$height flightSpeedCurve=0:0.5/0.5:1/1:2'));
  const fast = planTimeline(accelerated, scene);
  assert.ok(fast.flight.end < 1600);
  assert.ok(motionPoint(fast.motions[0], 400, pivot).x < 70);
  const homing = parseSpec(source.replace('flightPath=$route', 'flightPath=homing turnRate=400deg/s homingDelay=80ms'));
  const runtime = serializeRuntime(homing, { scene });
  const game = { flightTargets: [{ at: 300, point: { x: 190, y: 57 } }] };
  const guided = planRuntime(runtime, { event: game });
  assert.ok(guided.flight.landing.y < 85);
  const poses = guided.motions[0].poses;
  const turn = (a, b) => Math.abs(((b - a) % 360 + 540) % 360 - 180);
  for (let index = 1; index < poses.length - 2; index++) {
    const { angle, time } = poses[index], previous = poses[index - 1];
    assert.ok(turn(previous.angle, angle) <= .4 * (time - previous.time) + .01);
  }
  const event = { ...game, flightRegions: [{ x: 30, y: 70, width: 100, height: 65, force: { x: 0, y: 100 } }] };
  const blown = planRuntime(runtime, { event });
  assert.ok(motionPoint(blown.motions[0], 390, pivot).y > motionPoint(guided.motions[0], 390, pivot).y + 10);
  assert.deepEqual(planRuntime(runtime, { event }).flight, blown.flight);
  const swept = serializeRuntime(parseSpec(source.replace('arcHeight=$height', 'arcHeight=$height flightRadius=4px')), { scene });
  const blocked = planRuntime(swept, { event: { flightObstacles: [{ x: 100, y: 97, width: 0.2, height: 8 }] } });
  assert.deepEqual(blocked.flight.landing, { x: 96, y: 100 });
  assert.equal(blocked.flight.end, 480);
});

test('material bounces and simultaneous contacts use independent branch schedules', () => {
  const spec = parseSpec(source.replace('  flight motion=', '  motion name=left\n  motion name=right\n  flight motion=')
    .replace('arcHeight=$height', 'arcHeight=$height branches=left,right splitBy=time splitTime=175ms')
    .replace('\n}', '\n  cue name=branch_hit at=0ms sync=@hit target=flight-branches count=2 visual=flash\n}'));
  const runtime = serializeRuntime(spec, { scene });
  const event = {
    flightContacts: [
      { at: 425, point: { x: 72, y: 68 }, kind: 'impact', branch: 'left' },
      { at: 425, point: { x: 73, y: 125 }, kind: 'impact', branch: 'right' },
      { at: 600, point: { x: 120, y: 100 }, kind: 'bounce', normal: { x: -1, y: 0 }, material: 'alloy' },
    ],
    bounceMaterials: { alloy: { restitution: 0.5, deflection: 22 } },
  };
  const plan = planRuntime(runtime, { event });
  assert.equal(plan.flight.end, 1800);
  assert.ok(plan.flight.landing.y < 100);
  assert.equal(plan.flight.contacts.length, 3);
  assert.deepEqual(plan.events.filter(({ name }) => name === 'branch_hit').map(({ x, y, time }) => [x, y, time]),
    [[72, 68, 425], [73, 125, 425]]);
});

test('ricochet and pierce cues follow the incoming and outgoing flight directions', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/shooter_ricochet.gspec', import.meta.url), 'utf8'));
  const runtime = serializeRuntime(effect, { scene });
  for (const kind of ['bounce', 'pierce', 'impact']) {
    const contact = { at: 410, point: { x: 80, y: 100 }, kind, normal: { x: -1, y: 0 }, material: 'alloy' };
    const plan = planRuntime(runtime, { event: { flightContacts: [contact], bounceMaterials: { alloy: { restitution: 0.9, deflection: 18 } } } });
    const entry = plan.events.find(({ name }) => name === 'contact_entry');
    const exit = plan.events.find(({ name }) => name === 'contact_exit');
    assert.deepEqual([entry.time, entry.x, entry.y, entry.facingOffset], [410, 80, 100, 0]);
    assert.equal(entry.direction, 180);
    if (kind === 'impact') assert.equal(exit, undefined);
    else {
      assert.deepEqual([exit.time, exit.x, exit.y], [410, 80, 100]);
      assert.equal(Math.abs(exit.facingOffset), kind === 'bounce' ? 198 : 0);
    }
  }
});

test('the shooter previews the landing and matches the active collision guide to the bullet', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/shooter_ricochet.gspec', import.meta.url), 'utf8'));
  const plan = planTimeline(effect, sampleScene(effect, 15));
  const warning = plan.events.find(({name}) => name === 'target-warning');
  assert.equal(warning.ringMode, 'fixed');
  assert.ok(warning.time < plan.flight.launch);
  assert.deepEqual([warning.x, warning.y], [plan.flight.landing.x, plan.flight.landing.y]);
  assert.equal(motionZonesAt(plan, 280).length, 0);
  const zone = motionZonesAt(plan, 405).find(({ role }) => role === 'contact');
  const bullet = motionPoint(plan.motionByName.get('bullet'), 405, pivot);
  assert.deepEqual([zone.x, zone.y, zone.radius], [bullet.x, bullet.y, effect.flight.flightRadius]);
  assert.ok(visibilityAt(plan, 405, undefined, 405, undefined, { profile: 'economy' }).visible.some(({ event }) => event === warning));
  assert.equal(motionZonesAt(plan, plan.flight.end + 1).length, 0);
});

test('the same shooter samples side and overhead coordinates independently', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/shooter_ricochet.gspec', import.meta.url), 'utf8'));
  const inputs = { preview_contact: 'clear' };
  const side = sampleScene(effect, 15, inputs);
  const overhead = sampleScene(effect, 15, { ...inputs, range_view: 'top' });
  assert.equal(side.scene, 'range');
  assert.equal(overhead.scene, 'range-top');
  for (const view of [side, overhead]) {
    const plan = planRuntime(serializeRuntime(effect, { scene: view, inputs }));
    const launch = motionPoint(plan.motionByName.get('bullet'), plan.flight.launch, pivot);
    assert.deepEqual([launch.x, launch.y], [view.origin.x, view.origin.y]);
    assert.deepEqual(plan.flight.landing, view.impact);
    const warning = plan.events.find(({ name }) => name === 'target-warning');
    assert.deepEqual([warning.x, warning.y], [view.impact.x, view.impact.y]);
  }
  assert.ok(Math.abs(side.origin.y - side.impact.y) < 10);
  assert.ok(overhead.origin.y - overhead.impact.y > 100);
});

test('homing remains identical before retargeting and turns at the authored rate afterward', () => {
  const effect = parseSpec(source.replace('flightPath=$route', 'flightPath=homing turnRate=320deg/s homingDelay=60ms'));
  const runtime = serializeRuntime(effect, { scene });
  const first = { at: 300, point: { x: 200, y: 75 } };
  const track = (flightTargets) => planRuntime(runtime, { event: { flightTargets } }).motions[0];
  const unchanged = track([first]);
  const retargeted = track([first, { at: 625, point: { x: 190, y: 150 } }]);
  const before = motionPoint(unchanged, 600, pivot);
  const retargetBefore = motionPoint(retargeted, 600, pivot);
  assert.ok(Math.hypot(before.x - retargetBefore.x, before.y - retargetBefore.y) < 1e-5);
  assert.ok(motionPoint(retargeted, 850, pivot).y > motionPoint(unchanged, 850, pivot).y + 8);
  for (let index = 1; index < retargeted.poses.length; index++) {
    const previous = retargeted.poses[index - 1];
    const next = retargeted.poses[index];
    assert.ok(Math.abs(next.angle - previous.angle) <= .32 * (next.time - previous.time) + 0.04);
  }
});

test('a projectile clears its flight state and trail after ending outside the viewport', () => {
  const effect = parseSpec(source);
  const plan = planTimeline(effect, { ...scene, width: 64 }, { range: 220, speed: 300 });
  const projectile = plan.motionByName.get('orb');
  assert.ok(plan.flight.landing.x > plan.width);
  assert.ok(motionPoint(projectile, plan.flight.end - 10, pivot).x > plan.width);
  assert.equal(activeMotionTime(projectile, plan.flight.end), undefined);
  assert.ok(visibilityAt(plan, plan.flight.end + 1, scene.origin, plan.flight.end + 1, undefined, { profile: 'economy' })
    .visible.every(({ event }) => event.name !== 'travel'));
  assert.ok(plan.events.filter(({ name }) => name === 'travel').every(({ stateEnd }) => stateEnd === plan.flight.end));
});

test('fire arrow flight controls and fireball contact presets remain independent', () => {
  const example = (name) => parseSpec(readFileSync(new URL('../examples/' + name + '.gspec', import.meta.url), 'utf8'));
  const arrow = example('guided_fire_arrow');
  const arc = planTimeline(arrow, scene, { route: 'arc', arc_height: 25 });
  const high = planTimeline(arrow, scene, { route: 'arc', arc_height: 75 });
  const fast = planTimeline(arrow, scene, { route: 'arc', arc_height: 25, arrow_speed: 900 });
  assert.ok(fast.flight.end < arc.flight.end);
  assert.deepEqual(arc.flight.landing, fast.flight.landing);
  assert.ok(Math.min(...high.motions[0].poses.map(({ y }) => y)) < Math.min(...arc.motions[0].poses.map(({ y }) => y)));
  const spiral = (weave) => planTimeline(arrow, scene, { route: 'spiral', weave }).motions[0].poses;
  assert.ok(Math.min(...spiral(45).map(({ y }) => y)) < Math.min(...spiral(10).map(({ y }) => y)));
  const fireball = example('guided_fireball');
  for (const [name, at, material] of [['ground_contact', 640, 'stone'], ['wall_contact', 570, 'metal'], ['target_contact', 710, 'wood']]) {
    const { inputs } = fireball.presets.find((preset) => preset.name === name);
    const shot = planTimeline(fireball, { ...sampleScene(fireball, 4, inputs), origin: scene.origin }, inputs);
    assert.equal(shot.flight.end, at);
    assert.equal(shot.flight.contacts.at(-1).material, material);
    assert.ok(shot.motions[0].sprite && shot.events.some(({ name }) => name === 'trail'));
    assert.equal(shot.events.find(({ name }) => name === 'burst').time, at);
  }
});

test('fireball preview presets isolate the head, trails and impact without moving the flight', () => {
  const effect = parseSpec(readFileSync(new URL('../examples/guided_fireball.gspec', import.meta.url), 'utf8'));
  const runtime = serializeRuntime(effect, { scene });
  const head = planRuntime(runtime, { preset: 'head_only' });
  const trails = planRuntime(runtime, { preset: 'trail_only' });
  const impact = planRuntime(runtime, { preset: 'impact_only' });
  assert.equal(head.motionByName.get('orb').visible, true);
  assert.equal(trails.motionByName.get('orb').visible, false);
  assert.deepEqual(head.flight.landing, impact.flight.landing);
  const drawable = (plan) => plan.events.filter(({ visual, opacity }) => visual !== 'none' && opacity > 0);
  assert.deepEqual(drawable(head), []);
  assert.ok(drawable(impact).some(({ name }) => name === 'burst'));
  assert.ok(!drawable(impact).some(({ name }) => name.endsWith('trail')));
  const main = drawable(trails).find(({ name }) => name === 'trail');
  const left = drawable(trails).filter(({ name }) => name === 'left_fragment_trail').at(-1);
  const right = drawable(trails).filter(({ name }) => name === 'right_fragment_trail').at(-1);
  assert.deepEqual([main.opacity, left.opacity, right.opacity], [.9, .45, .45]);
  assert.ok(left.y < right.y);
  assert.ok(!drawable(trails).some(({ name }) => name === 'burst'));
});

test('actor holds and global freeze clocks handle repeated impacts and directional shake', () => {
  const spec = parseSpec(source.replace('\n}', `
  motion name=actor
  pose motion=actor at=0ms
  pose motion=actor at=800ms x=120px
  impact at=200ms hold=100ms freeze=motion holdPolicy=extend shake=4px shakeAngle=90deg
  impact at=250ms hold=90ms freeze=motion holdPolicy=extend
  impact at=250ms hold=28ms freeze=visual
  impact at=130ms actors=orb:20ms,actor:120ms
  impact at=165ms actors=actor:15ms holdPolicy=replace
}`));
  const plan = planTimeline(spec, scene);
  assert.equal(impactAt(plan, 275).time, 250);
  assert.equal(impactAt(plan, 275).motionTime, 200);
  assert.equal(impactAt(plan, 389).motionTime, 200);
  assert.equal(impactAt(plan, 390).time, 390);
  assert.equal(impactAt(plan, 390).motionTime, undefined);
  assert.ok(Math.abs(impactAt(plan, 200).offsetX) < 1e-10);
  assert.equal(impactAt(plan, 200).offsetY, 4);
  assert.equal(activeMotionTime(plan.motionByName.get('orb'), 140), 130);
  assert.equal(activeMotionTime(plan.motionByName.get('actor'), 170), 165);
  assert.equal(activeMotionTime(plan.motionByName.get('actor'), 185), 185);
});
