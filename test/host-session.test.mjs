import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSpec } from '../runtime/spec.mjs';
import { serializeRuntime, planRuntime } from '../runtime/runtime.mjs';
import { createGSpecPlayer } from '../runtime/web-pack-player.mjs';
import { sampleScene } from '../web/samples.mjs';
import { createHostPlayback, hostRecordingSchema, hostReplay, hostTrace, readHostRecording, reimportHostPrefab,
  selectHostPlayback } from '../runtime/host-session.mjs';

const fixture = () => JSON.parse(readFileSync(new URL('../integrations/host-recording.json', import.meta.url)));
const payload = (file) => {
  const effect = parseSpec(readFileSync(new URL('../examples/' + file + '.gspec', import.meta.url), 'utf8'));
  return serializeRuntime(effect, { scene: sampleScene(effect, 7) });
};

test('read in pixel and millisecond units, sort players, and reject invalid coordinates and clocks on load', () => {
  const value = fixture();
  assert.deepEqual(value.units, hostRecordingSchema.properties.units.const);
  assert.deepEqual(readHostRecording({ ...value, casts: [...value.casts].reverse() }).map(({ player }) => player), ['blue', 'orange']);
  value.casts[0].event.impact.x = NaN;
  assert.throws(() => readHostRecording(value), /casts\[0\].event.*impact/);
  value.casts[0].event.impact.x = 160;
  value.casts[0].event.anchorTracks.receiver[2].at = -1;
  assert.throws(() => readHostRecording(value), /anchor receiver time/);
});

test('engine recording and preview planner agree on placement, beam obstacle tracks and marker timing', () => {
  const value = fixture();
  const effect = payload('editor_rehearsal');
  const [first, second] = hostReplay(effect, value);
  const [cast] = readHostRecording(value);
  const preview = planRuntime(effect, { event: cast.event });
  assert.equal(first.startMs, 720);
  assert.equal(second.startMs, 1130);
  assert.ok(first.plan.beamDuel.samples.length > 1);
  assert.ok(preview.anchorScene.anchorTracks.receiver.length > 1);
  assert.deepEqual(preview.events.map(({ x, y, time }) => [x, y, time]),
    first.plan.events.map(({ x, y, timeMs }) => [x, y, timeMs]));
  assert.notDeepEqual(first.plan.events, second.plan.events);
});

test('late corrections preserve the current clock, and a recycled player has its own audio and markers', () => {
  const marks = [], corrections = [], starts = [], stops = [];
  const player = createHostPlayback({ onMarker: ({ name }) => marks.push(name), onContact: (row) => corrections.push(row),
    startAudio: (plan, overrides) => { starts.push(overrides); return () => stops.push(plan.durationMs); } });
  const plan = { markers: [{ name: 'cast', timeMs: 0 }, { name: 'hidden', timeMs: 225 }, { name: 'end', timeMs: 400 }], durationMs: 500 };
  player.attach(plan, { gain: 42 });
  player.rate(2);
  assert.equal(player.advance(56), 112);
  assert.equal(player.advance(80, true), 272);
  assert.equal(player.correctContact({ id: 'contact', at: 150, point: { x: 2, y: 4 } }), true);
  assert.equal(player.correctContact({ id: 'contact', at: 150, point: { x: 2, y: 4 } }), false);
  assert.equal(corrections[0].presentationAt, 272);
  player.cancel();
  player.attach(plan, { gain: 20 });
  assert.equal(player.advance(5), 5);
  assert.deepEqual(marks, ['cast', 'cast']);
  assert.deepEqual(starts, [{ gain: 42 }, { gain: 20 }]);
  assert.deepEqual(stops, [500]);
});

test('web playback suppresses skipped background markers and discards old callbacks on disposal', () => {
  const visibility = new EventTarget();
  const fired = [];
  const player = createGSpecPlayer({ duration: 1000, manifest: { frames: [{ timeMs: 0 }], markers: [
    { name: 'cast', timeMs: 0 }, { name: 'skipped', timeMs: 170 }, { name: 'next', timeMs: 600 },
  ] } }, { visibility, onMarker: ({ name }) => fired.push(name) });
  player.start();
  player.advance(10);
  visibility.hidden = true;
  visibility.dispatchEvent(new Event('visibilitychange'));
  visibility.hidden = false;
  visibility.dispatchEvent(new Event('visibilitychange'));
  player.advance(500);
  player.advance(620);
  player.dispose();
  assert.deepEqual(fired, ['cast', 'next']);
});

test('runtime capabilities use bake fallback and preserve user-owned prefab properties on reimport', () => {
  assert.equal(selectHostPlayback(['mesh'], ['atlas'], { frames: [{}] }).mode, 'baked');
  assert.throws(() => selectHostPlayback(['mesh'], ['atlas']), /No baked frames/);
  const previous = { nodes: [{ id: 'emit', userSettings: { layer: 8 }, connections: ['Impact'] }, { id: 'my-emitter', custom: true }] };
  const generated = { nodes: [{ id: 'emit', settings: { layer: 0, gain: 25 } }, { id: 'motion' }] };
  const merged = reimportHostPrefab(previous, generated);
  assert.deepEqual(merged.nodes[0].settings, { layer: 8, gain: 25 });
  assert.deepEqual(merged.nodes[0].connections, ['Impact']);
  assert.ok(merged.nodes.some(({ id }) => id === 'my-emitter'));
});

test('blade, duel and boundary report normalized coordinates and the same audio schedule for four engine targets', () => {
  const recording = fixture();
  for (const name of ['tide_katana', 'energy_arena', 'violet_enclosure']) {
    const effect = payload(name);
    const scenario = structuredClone(recording);
    if (name === 'violet_enclosure') {
      scenario.casts[0].event.domains = effect.selection.scene.domains;
      delete scenario.casts[0].event.domainPaths;
    }
    const [cast] = hostReplay(effect, scenario);
    const [web, unity, godot, gamemaker] = ['web', 'unity', 'godot', 'gamemaker'].map((target) => hostTrace(cast.plan, target));
    assert.ok(web.cues.length, name);
    assert.deepEqual(godot.cues, web.cues);
    assert.deepEqual(gamemaker.cues, web.cues);
    assert.deepEqual(unity.markers, web.markers);
    unity.cues.forEach(({ pose, ...cue }, index) => {
      const { pose: baseline, ...unscaled } = web.cues[index];
      assert.deepEqual(cue, unscaled);
      assert.ok(Math.abs(pose.x * 100 - baseline.x) <= 1e-8);
      assert.ok(Math.abs(-pose.y * 100 - baseline.y) <= 1e-8);
    });
  }
});
