import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { examples, sampleScene } from '../web/samples.mjs';
import { propagationPoints } from '../runtime/terrain-wave.mjs';
import { compileDocument } from '../runtime/pack.mjs';
import { planPackSequence } from '../runtime/pack-runtime.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, playheadTime, visibleEvents } from '../runtime/timeline.mjs';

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
import { impactAt, valueAt, visibilityAt } from '../runtime/timeline.mjs';

test('terrain waves traverse adjacent cells in hop order, stopping at walls', () => {
  const terrain = Array.from({ length: 5 }, (_, i) => ({ id: i, col: i, row: 0, x: i * 20, y: 0, blocked: i === 2, material: i === 4 ? 'water' : 'stone' }));
  assert.deepEqual(propagationPoints(terrain, { x: 0, y: 0 }, { count: 5, spread: 120 }).map(({ id }) => id), [0, 1]);
  const spec = parseSpec(`effect wave {
    timeline length=500ms
    cue at=15ms every=25ms count=4 target=propagate spread=100px visual=bolt throughWalls=true tileMaterial=water
  }`);
  const [event] = planTimeline(spec, { impact: { x: 0, y: 0 }, terrainGraph: terrain }).events;
  assert.deepEqual([event.time, event.x, event.fromX], [115, 80, 60]);
});

test('terrain waves distinguish stacked cells and cross levels through authored links', () => {
  const upper = [
    { id: 'roof', level: 1, col: 0, row: 0, x: 0, y: 0 },
    { id: 'stairs', level: 1, col: 1, row: 0, x: 20, y: 0, links: ['landing'] },
  ];
  const lower = [
    { id: 'entrance', col: 0, row: 0, x: 0, y: 0 },
    { id: 'landing', col: 1, row: 0, x: 20, y: 0, material: 'water' },
    { id: 'blocked', col: 2, row: 0, x: 40, y: 0, material: 'water', blocked: true },
  ];
  const source = `effect stairs {
    timeline length=400ms
    cue name=wave at=20ms every=25ms count=8 target=propagate visual=bolt spread=120px tileMaterial=water
    variant name=linked cue=wave throughLevels=true
    variant name=walls cue=wave throughWalls=true
  }`;
  const payload = JSON.parse(JSON.stringify(serializeRuntime(parseSpec(source))));
  const event = { terrainGraph: [...upper, ...lower], terrainLevel: 1, impact: { x: 0, y: 0 } };
  const schedule = (variant, overrides = {}) => planRuntime(payload, { variant, event: { ...event, ...overrides } }).events
    .map(({ entity, time }) => [entity, time]);
  assert.deepEqual(schedule('base'), []);
  assert.deepEqual(schedule('walls'), []);
  assert.deepEqual(schedule('linked'), [['landing', 70]]);
  assert.deepEqual(schedule('base', { terrainLevel: 0 }), [['landing', 45]]);
  assert.deepEqual(schedule('walls', { terrainLevel: 0 }), [['landing', 45], ['blocked', 70]]);
  assert.deepEqual(schedule('linked', { terrainGraph: [upper[0], { ...upper[1], links: [] }, ...lower] }), []);
  assert.throws(() => schedule('base', { terrainLevel: .5 }), /Invalid game event terrain level/);
});

test('world fields keep their scheduled positions and ages across camera changes', () => {
  const effect = parseSpec(`effect fog {
    timeline length=1000ms
    cue at=10ms every=15ms target=world-field count=6 visual=glow lifetime=800ms
  }`);
  const scene = { width: 40, height: 20, worldBounds: { x: -20, y: 0, width: 120, height: 20 } };
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect, { scene })));
  const first = planRuntime(payload, { event: { camera: { x: 0, y: 10 } } });
  const later = planRuntime(payload, { event: { camera: { x: 80, y: 10 } } });
  assert.deepEqual(first.events, later.events);
  assert.equal(first.worldField, true);
  assert.deepEqual(first.events.map(({ x, y, time }) => [x, y, time]),
    [[-10, 10, 10], [10, 10, 25], [30, 10, 40], [50, 10, 55], [70, 10, 70], [90, 10, 85]]);
  assert.deepEqual(visibleEvents(first, 90), visibleEvents(later, 90));
  assert.throws(() => planRuntime(payload, { event: { worldBounds: { ...scene.worldBounds, width: 0 } } }), /world bounds/);
});

test('dense frames preserve priority, then allocate nearby particles within budget', () => {
  const spec = parseSpec(`effect density {
    timeline length=500ms visualLimit=3 particleLimit=9 lodNear=10px lodFar=100px
    cue name=warning at=5ms visual=ring priority=90
    cue name=far at=10ms visual=particles target=impact amount=30
    cue name=close at=10ms visual=particles amount=8 priority=10
    cue name=decoration at=11ms visual=flash offsetX=200px priority=-5
  }`);
  const stats = visibilityAt(planTimeline(spec, { origin: { x: 0, y: 0 }, impact: { x: 90, y: 0 } }), 20);
  assert.deepEqual(stats.visible.map(({ event }) => [event.name, event.amount]), [['warning', 17], ['far', 1], ['close', 8]]);
  assert.equal(stats.total, 4);
  assert.equal(stats.particles, 9);
});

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

test('frame and time boundaries agree after resizing the timeline and keep simultaneous keys stable', () => {
  const source = [
    'effect boundary {', '  timeline length=1s fps=24', '  marker name=arrival at=18f',
    '  cue name=flash at=12f visual=ring size=10px opacity=100% lifetime=10f',
    '  key cue=flash property=opacity at=6f value=50%',
    '  key cue=flash property=size at=250ms value=24px', '}',
  ].join('\n');
  const timeline = planTimeline(parseSpec(source));
  const frameCount = planTimeline(parseSpec(source.replace('length=1s', 'length=24f')));
  assert.equal(timeline.duration, frameCount.duration);
  assert.deepEqual(timeline.markers, frameCount.markers);
  assert.deepEqual(timeline.events, frameCount.events);
  assert.deepEqual(Object.keys(timeline.events[0].curves), ['opacity', 'size']);
  assert.equal(valueAt(timeline.events[0], 'size', 250), 24);
  assert.equal(valueAt(timeline.events[0], 'opacity', 250), 0.5);
  const longer = planTimeline(parseSpec(source.replace('length=1s', 'length=2s')));
  assert.equal(longer.duration, 2000);
  assert.deepEqual(longer.markers, timeline.markers);
  assert.equal(longer.events[0].time, timeline.events[0].time);
});

test('named variants replace authored properties while keeping base layers independently editable', () => {
  const source = `effect layered {
    timeline length=1000ms
    cue name=burst at=20ms visual=ring color=#656565
    cue name=tone at=20ms audio=bell pitch=300Hz
    variant name=metal cue=burst color=#5AE4FF
    variant name=metal cue=tone pitch=1080Hz
  }`;
  const effect = parseSpec(source);
  const base = planTimeline(effect);
  const replay = planTimeline(parseSpec(source), {}, {}, { variant: 'metal' });
  assert.equal(base.events[0].color, '#656565');
  assert.equal(base.events[1].pitch, 300);
  assert.equal(replay.events[0].color, '#5AE4FF');
  assert.equal(replay.events[1].pitch, 1080);
  assert.throws(() => parseSpec(source.replace('cue=tone pitch=1080Hz', 'cue=missing pitch=1080Hz')), /missing/);
});

test('runtime scene bindings use event, material, direction, target state and normalized strength', () => {
  const effect = parseSpec(`effect contact {
    input name=strength min=1 max=40 default=8
    timeline length=600ms
    cue name=stone at=20ms when=hit material=stone visual=particles target=impact facing=relative offsetX=10px amount=$strength
    cue name=metal at=20ms when=hit material=metal audio=bell
    cue name=find at=20ms when=hit target=nearest count=2 spread=100px visual=arc
    cue name=follow at=20ms when=hit target=attached visual=ring
    cue name=prepare at=0ms when=reload audio=whoosh
  }`);
  const scene = {
    event: 'hit', material: 'stone', impact: { x: 80, y: 25 }, direction: 90, strength: 54,
    origin: { x: 0, y: 0 }, target: { id: 'player', x: 44, y: 10 },
    entities: [{ id: 'hidden', x: 2, y: 0, active: false }, { id: 'live', x: 6, y: 0 }],
  };
  assert.equal(planTimeline(effect, scene).events.length, 3);
  const [burst, arc, follow] = planTimeline(effect, scene).events;
  assert.deepEqual([burst.x, burst.y, burst.facingOffset, burst.amount], [80, 35, 90, 40]);
  assert.equal(arc.entity, 'live');
  assert.deepEqual([follow.entity, follow.follows], ['player', true]);
  assert.deepEqual(planTimeline(effect, { ...scene, event: 'reload' }).events.map(({ name }) => name), ['prepare']);
});

test('dense plans bound visible layers and apply per-point retrigger policies', () => {
  const effect = parseSpec(`effect crowd {
    timeline length=3000ms visualLimit=3
    cue name=spawn at=10ms every=1ms count=500 lifetime=1000ms target=area visual=particles
    cue name=replace at=600ms every=20ms count=3 lifetime=90ms overlap=restart visual=ring
    cue name=hold at=600ms every=20ms count=3 lifetime=90ms overlap=ignore visual=flash
  }`);
  const plan = planTimeline(effect);
  assert.equal(visibilityAt(plan, 550).total, 500);
  assert.equal(visibleEvents(plan, 550).length, 3);
  assert.deepEqual(plan.events.filter(({ name }) => name === 'replace').map(({ activeFor }) => activeFor), [20, 20, 90]);
  assert.equal(plan.events.filter(({ name }) => name === 'hold').length, 1);
  assert.deepEqual(visibleEvents(plan, 550), visibleEvents(planTimeline(effect), 550));
});

test('all bundled examples parse and the projectile and material previews select the intended layers', () => {
  for (const [name, example] of Object.entries(examples)) {
    const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    const effect = compileDocument(read(`examples/${name}.gspec`), read);
    if (effect.kind === 'pack') {
      const [sequence] = effect.sequences.values();
      if (!sequence) {
        assert.ok(effect.tilesets.size || effect.environments.size || effect.gameKits.size ||
          [...effect.assets.values()].some(({ image, effect: asset }) => image || asset?.timeline), name);
        continue;
      }
      const preview = planPackSequence(effect, sequence.name, { scene: sampleScene(effect, 15) });
      assert.ok(preview.instances.some(({ asset }) => asset === sequence.plays[0].asset), name);
      continue;
    }
    if (!effect.timeline) continue;
    const scene = { ...sampleScene(effect, 15), material: example.material };
    const plan = planTimeline(effect, scene);
    assert.ok(plan.events.length, name);
    if (name === 'projectile_lab') {
      const flight = plan.events.find(({ name }) => name === 'flight');
      assert.deepEqual([flight.fromX, flight.x, flight.visual], [scene.origin.x, scene.impact.x, 'tracer']);
      assert.ok(plan.events.some(({ name }) => name === 'stone_crack'));
      const metal = planTimeline(effect, { ...scene, material: 'metal', event: 'hit' }, {}, { variant: 'steel' });
      assert.ok(metal.events.some(({ name, pitch }) => name === 'metal_chime' && pitch === 1250));
      assert.ok(!metal.events.some(({ name }) => name === 'muzzle' || name === 'stone_crack'));
    }
    if (name === 'material_lab') {
      assert.ok(plan.events.some(({ name }) => name === 'shards'));
      assert.ok(!plan.events.some(({ name }) => name === 'splash'));
    }
  }
});
