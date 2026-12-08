import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { engineSpatialFrame, planEngineEvent, planEngineJSON } from '../runtime/engine-plan.mjs';
import { sceneFromGameEvent } from '../runtime/game-event.mjs';
import { namedPreset, serializeRuntime } from '../runtime/runtime.mjs';
import { billboardFaces, collapseFrame, spatialMaskAllows, spatialOccluders, spatialPlacement, spatialRibbonPoints, stagePoint, surfaceProjection } from '../runtime/spatial-stage.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/projected_depth_course.gspec', import.meta.url), 'utf8'));
const presetPlan = (preset, extra = {}) => {
  const values = { ...namedPreset(effect, preset).inputs, ...extra };
  const scene = sampleScene(effect, 12, values);
  return { scene, plan: planTimeline(effect, scene, values), values };
};
const { plan, scene } = presetPlan('top_down');
const find = (name, current = plan) => current.events.find((effect) => effect.name === name);

test('projecting depth and height independently preserves the ground shadow and scales blur', () => {
  const point = { x: 123, y: 117, depth: 92, height: 35 };
  const camera = plan.spatial.projection;
  const elevated = stagePoint(point, camera, 360, 200);
  const grounded = stagePoint({ ...point, height: 0 }, camera, 360, 200);
  const near = stagePoint({ ...point, depth: 0 }, camera, 360, 200);
  assert.equal(elevated.x, grounded.x);
  assert.equal(elevated.groundY, grounded.y);
  assert.equal(elevated.y, grounded.y - point.height * elevated.scale);
  assert.ok(elevated.scale < 1 && near.scale === 1);
  const prism = find('flight_prism');
  const frame = spatialPlacement(plan, prism, 470, 700);
  assert.ok(frame.shadow.y - frame.y > 25);
  assert.ok(frame.blur > 0.9 && spatialPlacement(plan, prism, 35, 265).blur < frame.blur);
  assert.ok(spatialOccluders(plan, frame).length > spatialOccluders(plan, spatialPlacement(plan, prism, 930, 1160)).length);
  const [nearActor, nextActor] = spatialOccluders(plan);
  assert.ok(nearActor.x + nearActor.width > nextActor.x);
  assert.ok(spatialOccluders(plan).some(({ silhouette, hull }) => silhouette && hull.length === 14));
});

test('orthographic and perspective previews share world positions and rotate billboard face selection', () => {
  const perspective = presetPlan('top_down');
  const parallel = presetPlan('top_down', { projection: 'parallel' });
  const p = spatialPlacement(perspective.plan, find('flight_prism'), 475, 705);
  const o = spatialPlacement(parallel.plan, find('flight_prism', parallel.plan), 475, 705);
  assert.deepEqual(o.source, p.source);
  assert.ok(o.scale > p.scale && o.y !== p.y);
  assert.equal(billboardFaces(0, 4).face, 0);
  assert.equal(billboardFaces(90, 4).face, 1);
  const thin = billboardFaces(43, 4);
  assert.ok(thin.blend > 0 && thin.blend < 1 && thin.next === 1);
  const airborne = presetPlan('air_lane');
  assert.notEqual(spatialPlacement(airborne.plan, find('flight_prism', airborne.plan), 475, 705).billboard.face, p.billboard.face);
});

test('twisted ribbon shares world-unit texture distance and front/back rails in exported geometry', () => {
  const event = find('twisted_path');
  const rails = spatialRibbonPoints(plan, event, 1090);
  const { plan: orthogonal } = presetPlan('top_down', { projection: 'parallel' });
  assert.deepEqual(rails.map(({ textureDistance }) => textureDistance),
    spatialRibbonPoints(orthogonal, find('twisted_path', orthogonal), 1090).map(({ textureDistance }) => textureDistance));
  assert.ok(rails.some((point) => point.edge.y > point.y) && rails.some((point) => point.edge.y < point.y));
  assert.ok(rails.at(-1).textureDistance > rails[0].textureDistance);
  const path = engineSpatialFrame(plan, 1090).rows.find(({ name }) => name === event.name);
  assert.ok(path.mesh.doubleSided && path.mesh.faces.length > 30);
  assert.ok(path.mesh.faces.every(({ uv, depth }) => uv[0][0] <= uv[1][0] &&
    uv[0][1] === 0 && uv[2][1] === 1 && Number.isFinite(depth)));
});

test('normal-aligned decals, camera-facing rings and bouncing debris use separate physical settings', () => {
  const ring = find('facing_ring');
  const at = spatialPlacement(plan, ring, 50, 600);
  const aligned = spatialPlacement(plan, { ...ring, ringCameraAlign: 100 }, 50, 600);
  assert.ok(at.ring.angle > aligned.ring.angle && at.ring.aspect < aligned.ring.aspect);
  const decal = find('imported_impact');
  const placement = spatialPlacement(plan, decal, 22, 1642);
  assert.deepEqual([placement.source.x, placement.source.y], [259, 123]);
  assert.deepEqual(placement.surface, surfaceProjection(decal.spatialNormal));
  assert.ok(placement.surface.aspect < 0.8 && Math.abs(placement.surface.angle) > 90);
  const slick = collapseFrame(12, 52, 300, 0.55, 0.05, 1.2);
  const rough = collapseFrame(12, 52, 300, 0.55, 0.85, 1.2);
  assert.ok(slick.distanceTime > rough.distanceTime);
  assert.equal(slick.height, rough.height);
  const debris = find('loose_chunk');
  const low = spatialPlacement(plan, debris, 0, 1620);
  assert.ok(spatialMaskAllows(plan, debris, low));
  assert.equal(spatialMaskAllows(plan, debris, { ...low, source: { ...low.source, height: 68 } }), false);
  assert.equal(spatialMaskAllows(plan, debris, { ...low, source: { ...low.source, x: 360 } }), false);
  assert.ok(visibilityAt(plan, 1630).visible.some(({ event }) => event.name === 'loose_chunk'));
});

test('host trajectories and contacts replay through one format for aerial, side-scrolling, and top-down effects', () => {
  const baseline = serializeRuntime(effect, { scene });
  const external = planEngineEvent(baseline, { event: { spatialContacts: [
    { track: 'lance', at: 1800, kind: 'impact', point: { x: 227, y: 105 }, normal: { x: 0.4, y: 0, z: 0.9 } },
  ] }, sampleAtMs: 1820, engine: 'unity', pixelsPerUnit: 50 });
  assert.equal(external.events.find(({ name }) => name === 'imported_impact').timeMs, 1800);
  const frame = external.spatial.rows.find(({ name }) => name === 'imported_impact');
  assert.deepEqual([frame.engine.x, frame.engine.y, frame.engine.depth], [4.54, -2.1, 0.28]);
  for (const name of ['top_down', 'side_view', 'air_lane']) {
    const { plan: sample, scene: settings, values } = presetPlan(name);
    const exported = serializeRuntime(effect, { scene: settings, inputs: values });
    const before = engineSpatialFrame(sample, 1310).rows.find(({ name }) => name === 'high_beam');
    const bridge = JSON.parse(planEngineJSON(JSON.stringify(exported), JSON.stringify({ sampleAtMs: 1310 })));
    assert.deepEqual(bridge.spatial.rows.find(({ name }) => name === 'high_beam').source, before.source);
    assert.ok(bridge.optics.find(({ name }) => name === 'high_beam').from.y < settings.anchors.launch.y);
  }
  assert.throws(() => sceneFromGameEvent({ projection: { focalLength: 0 } }), /projection/);
});
