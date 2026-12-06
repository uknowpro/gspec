import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import test from 'node:test';
import { contourCollider, convexPolygon, createKitPlayer, kitAudioWindows, kitScenario } from '../runtime/game-kit.mjs';
import { buildGameMesh, meshOBJ } from '../runtime/game-mesh.mjs';
import { packImageRenderer, parsePack, renamePackAsset } from '../runtime/pack.mjs';
import { exportGameKit } from '../web/game-kit-export.mjs';

const source = readFileSync(new URL('../examples/walkway_control.gspec', import.meta.url), 'utf8');
const pack = parsePack(source);
const kit = pack.gameKits.get('walkway');
const render = packImageRenderer(pack);

test('alpha contours, edited collider points and hitbox cels are exported with sprite-relative sockets', () => {
  const contour = contourCollider(render('sentry'), 48, 10);
  assert.ok(convexPolygon(contour));
  assert.equal(contour.length, 10);
  assert.ok(contour.some(([x]) => x >= 55));
  const manual = [[0, 0], [20, 0], [20, 12], [0, 10]];
  const changed = { contours: { shell: manual }, boxes: { scan_attack: { x: 9, y: -15, width: 21, height: 16 } } };
  const images = { image: render, raster: render };
  const built = exportGameKit(kit, images, pack.assets, { gameKitTarget: kit.name, gameKitEdits: changed },
    new Map([['sentry', 'images/sentry.png'], ['scan_glass', 'images/scan_glass.png']]), (name) => 'assets/' + name + '/');
  const binary = built.files.find(({ name }) => name === built.name).bytes;
  const data = JSON.parse(new TextDecoder().decode(binary));
  assert.deepEqual(data.colliders[0].points, manual);
  assert.deepEqual(data.hitboxes[1].box, changed.boxes.scan_attack);
  assert.equal(data.hitboxes[1].timeMs, 265);
  assert.equal(data.hitboxes[1].sourceFrame, 1);
  assert.equal(data.hitboxes[1].animation, 'assets/sentry_check/sentry_check.frames.json');
  assert.deepEqual(data.prefabs[1].sockets.map(({ name, position }) => [name, position]),
    [['hand', [-18, -13]], ['muzzle', [0, -13]], ['foot', [-30, 4]], ['inventory', [-42, -20]]]);
  assert.notDeepEqual(data.zones[0].trigger, data.zones[0].display);
  for (const mesh of data.meshes) {
    const bytes = built.files.find(({ name }) => name === mesh.material).bytes;
    const material = new TextDecoder().decode(bytes);
    assert.equal(posix.normalize(posix.join(posix.dirname(mesh.material), /^map_Kd (.*)$/m.exec(material)[1])), mesh.image);
  }
  assert.equal(parsePack(renamePackAsset(source, 'sentry', 'unit')).gameKits.get('walkway').colliders[0].sprite, 'unit');
});

test('host events use trigger bounds, play, repeat, stop and destroy nested prefab parts', () => {
  assert.equal(kitScenario(kit, 130).parts.length, 0);
  const playing = kitScenario(kit, 600);
  assert.ok(playing.parts.some(({ id, name, at, material, occlusion }) => id === 'barrier_unit/check/spark' &&
    name === 'range_spark' && at[0] === 180 && material === 'metal' && occlusion === 'ignore'));
  assert.ok(playing.parts.some(({ id }) => id === 'operator_prompt/glyph'));
  assert.equal(kitScenario(kit, 1200).parts[0].age, 20);
  assert.deepEqual(kitScenario(kit, 1600).stopped, ['barrier_unit']);
  assert.equal(kitScenario(kit, 1600).parts.length, 0);
  assert.deepEqual(kitScenario(kit, 2050).stopped, []);
  assert.equal(kitScenario(kit, 2050).history.at(-1).action, 'destroy');
  const windows = kitAudioWindows(kit, pack.assets);
  assert.deepEqual(windows.map(({ asset, at, end }) => [asset, at, end]),
    [['relay_click', 540, 1100], ['relay_click', 460, 840]]);
  const player = createKitPlayer(kit);
  assert.equal(player.enter('service_lane', 0, [0, 0]), false);
  assert.equal(player.enter('service_lane', 1, [110, 110]), true);
  assert.ok(player.seek(2).parts.length);
  assert.throws(() => player.seek(1), /monotonically/);
  assert.throws(() => parsePack(source.replace('prefab = ping_packet', 'prefab = barrier_unit')), /cycle/);
});

test('OBJ meshes contain complete UVs, outward cylinder normals and a wrapped seam', () => {
  for (const spec of kit.meshes) {
    const mesh = buildGameMesh(spec);
    const obj = meshOBJ(spec, mesh);
    assert.equal(mesh.vertices.length, mesh.uvs.length);
    assert.ok(mesh.normals.flat().every(Number.isFinite));
    assert.equal(obj.split('\n').filter((line) => line.startsWith('f ')).length, mesh.faces.length);
    assert.ok(mesh.faces.every((indices) => indices.every((index) => index < mesh.vertices.length)));
    if (spec.kind === 'billboard') assert.deepEqual(mesh.vertices[0], [-.9, -.025000000000000022, 0]);
    if (spec.kind === 'ribbon') assert.deepEqual([mesh.uvs[0], mesh.uvs.at(-1)], [[0, 0], [1, 1]]);
    if (spec.kind === 'cylinder') {
      assert.equal(mesh.faces.length, spec.segments * 4);
      assert.ok(mesh.normals[0][0] > .95);
      assert.deepEqual(mesh.uvs[spec.segments * 2], [1, 0]);
      assert.ok(Math.abs(mesh.vertices[0][2] - mesh.vertices[spec.segments * 2][2]) < 1e-7);
    }
  }
});
