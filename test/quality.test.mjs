import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { mixTimelineChannels } from '../runtime/audio.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { examples, sampleScene } from '../web/samples.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { inspectSpritePixels, spriteFrameAt } from '../runtime/sprites.mjs';
import { validateSpritePackage } from '../web/sprite-project.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { indexTerrainTiles, propagationPoints } from '../runtime/terrain-wave.mjs';

const read = (filename) => readFile(new URL(`../${filename}`, import.meta.url), 'utf8');
const loadEffect = async (name) => parseSpec(await read(`examples/${name}.gspec`));
const clips = new Map();

async function loadClip(path) {
  if (!clips.has(path)) clips.set(path, validateSpritePackage(JSON.parse(await read(path))));
  return clips.get(path);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [left, up, diagonal] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return left <= up && left <= diagonal ? a : up <= diagonal ? b : c;
}

function rgbaPng(encoded) {
  const png = Buffer.from(encoded, 'base64');
  assert.equal(png[24], 8);
  assert.equal(png[25], 6);
  assert.equal(png[28], 0);
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const chunks = [];
  for (let offset = 8; offset + 12 <= png.length;) {
    const size = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    if (type === 'IDAT') chunks.push(png.subarray(offset + 8, offset + 8 + size));
    offset += size + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const rgba = new Uint8Array(stride * height);
  assert.equal(raw.length, (stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    const filter = raw[row];
    for (let x = 0; x < stride; x++) {
      const index = y * stride + x;
      const a = x >= 4 ? rgba[index - 4] : 0;
      const b = y > 0 ? rgba[index - stride] : 0;
      const c = x >= 4 && y > 0 ? rgba[index - stride - 4] : 0;
      rgba[index] = raw[row + 1 + x] + [0, a, b, (a + b) >>> 1, paeth(a, b, c)][filter];
    }
  }
  return { width, height, rgba };
}

test('sprite fixtures have transparent start and end and retain soft alpha at the peak', async () => {
  for (const name of ['ember-burst', 'steel-burst', 'dust-plume']) {
    const asset = await loadClip(`sprite-samples/${name}.sprite.json`);
    const page = rgbaPng(asset.images[0]);
    const frames = asset.clip.frames.map((frame) => {
      const rows = Array.from({ length: frame.height }, (_, y) => Buffer.from(page.rgba.subarray(
        ((frame.y + y) * page.width + frame.x) * 4, ((frame.y + y) * page.width + frame.x + frame.width) * 4)));
      return inspectSpritePixels(Buffer.concat(rows), frame.width, frame.height);
    });
    assert.equal(frames[0].visible, 0);
    assert.equal(frames.at(-1).visible, 0);
    const peak = asset.clip.markers[0];
    assert.ok(frames[peak.frame].soft > 0);
    assert.deepEqual(spriteFrameAt(asset.clip, peak.time).pivot, [32, 39]);
  }
});

const cases = [
  ['counter_step', 'parry_tone', { event: 'parry' }],
  ['range_patterns', 'flight', {}, 'pierce'],
  ['crowd_pulse', 'warning', {}],
  ['mine_resonance', 'wet_tiles', { event: 'resonate' }],
  ['load_test', 'timber', { event: 'collapse', contact: 'break', stressRatio: 0.95, impactSpeed: 150 }],
  ['screen_alert', 'alarm', { event: 'warning', urgency: 95 }],
  ['board_feedback', 'win_line', { event: 'win', board: { origin: { x: 41, y: 77 }, cellSize: 12, winningLine: [[3, 5], [4, 5]] } }],
  ['window_hours', 'right_focus', { event: 'dialogue', sceneId: 'later', speaker: 'right' }],
  ['signal_relay', 'contact_tone', {}, 'backup'],
  ['relay_intercept', 'redirect_snap', { material: 'metal' }, 'slow'],
  ['inspection_cycle', 'scan_start', {}],
  ['recovery_drill', 'recoil_glint', {}],
  ['pressure_front', 'arrival_wave', {}, 'thermal'],
  ['landing_profile', 'splash', { material: 'water' }],
];

test('every genre fixture produces the expected cue and stays inside declared budgets', async () => {
  for (const [name, expectedCue, event, variant] of cases) {
    const spec = await loadEffect(name);
    const scene = sceneFromGameEvent(event, sampleScene(spec, 15));
    const paths = spec.cues.map(({ sprite }) => sprite).filter(Boolean);
    const spriteClips = Object.fromEntries(await Promise.all(paths.map(async (path) => [path, (await loadClip(path)).clip])));
    const plan = planTimeline(spec, scene, {}, { variant, spriteClips });
    const matching = plan.events.filter((item) => item.name === expectedCue);
    assert.ok(matching.length, name);
    if (name === 'counter_step') assert.equal(matching[0].time, 689);
    if (name === 'range_patterns') assert.equal(matching.length, 3);
    if (name === 'mine_resonance') {
      assert.ok(matching.every(({ entity }) => scene.terrainGraph.find(({ id }) => id === entity).level === -1));
      const sameLevel = planTimeline(spec, scene, {}, { variant: 'same_level', spriteClips });
      assert.ok(sameLevel.events.some(({ name }) => name === 'shock_route'));
      assert.ok(!sameLevel.events.some(({ name }) => name === 'wet_tiles'));
    }
    if (name === 'board_feedback') assert.deepEqual(matching.map(({ x, y }) => [x, y]), [[77, 137], [89, 137]]);
    if (name === 'window_hours') assert.equal(plan.sceneId, 'later');
    if (name === 'pressure_front') assert.equal(matching[0].time, 990);
    if (name === 'landing_profile') {
      assert.equal(matching[0].time, plan.markers.find(({ name }) => name === 'landing').timeMs);
      assert.equal(plan.events.some(({ name }) => name === 'dust'), false);
    }
    for (const now of [examples[name].poster, ...matching.map(({ time }) => time + 12)]) {
      const stats = visibilityAt(plan, now);
      assert.ok(stats.visible.length <= plan.visualLimit, name);
      if (plan.particleLimit) assert.ok(stats.particles <= plan.particleLimit, name);
    }
    const mix = mixTimelineChannels(plan, 8000);
    assert.ok(mix.voices <= plan.voiceLimit);
    assert.ok(mix.left.every(Number.isFinite));
  }
});

test('economy preview culls remote world particles and keeps near cue positions and seeds', () => {
  const effect = parseSpec(`effect wide_field {
  timeline length=1600ms seed=748 visualLimit=600 particleLimit=18000
  cue at=0ms count=500 target=world-field visual=particles amount=45 size=8px lifetime=1500ms
  cue at=0ms target=screen visual=veil priority=100 color=#ABCDEF
}`);
  const scene = { worldBounds: { x: -1500, y: -800, width: 3000, height: 1600 } };
  const plan = planTimeline(effect, scene);
  const viewport = { x: 0, y: 0, width: 360, height: 200 };
  const authored = visibilityAt(plan, 90, undefined, 90, undefined, { profile: 'authored', viewport });
  const economy = visibilityAt(plan, 90, undefined, 90, undefined, { profile: 'economy', viewport });
  assert.equal(authored.visible.length, 501);
  assert.equal(economy.total, authored.total);
  assert.ok(economy.culled > 400 && economy.particles <= 680 && economy.visible.length <= 96);
  assert.ok(economy.visible.some(({ event }) => event.visual === 'veil'));
  const original = new Map(plan.events.map((event) => [event.id, event]));
  assert.ok(economy.visible.every(({ event }) => event.seed === original.get(event.id).seed && event.x === original.get(event.id).x));
  assert.deepEqual(visibilityAt(plan, 90), authored);
});

test('indexed terrain planning preserves order and rebuilds after host tile changes', () => {
  const terrain = Array.from({ length: 64 * 48 }, (_, i) => ({ id: String(i), col: i % 64, row: Math.floor(i / 64), x: i % 64 * 10, y: Math.floor(i / 64) * 10 }));
  const rules = { count: 24, spread: 110 };
  const point = { x: 0, y: 0 };
  assert.deepEqual(propagationPoints(terrain, point, rules), propagationPoints(undefined, point, rules, indexTerrainTiles(terrain)));
  const effect = parseSpec(`effect tiles {
  timeline length=800ms seed=693
  cue at=0ms target=propagate visual=ring count=24 spread=110px
  cue at=20ms target=propagate visual=glow count=24 spread=110px
}`);
  const scene = { origin: point, terrainGraph: terrain };
  const first = planTimeline(effect, scene);
  assert.equal(first.events[0].entity, '0');
  terrain[0].blocked = true;
  const second = planTimeline(effect, scene);
  assert.equal(second.events[0].entity, '1');
  assert.ok(second.events.every(({ entity }) => entity !== '0'));
});
