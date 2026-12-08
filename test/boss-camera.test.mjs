import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { cameraAt, cameraFraming, cameraViewport, screenFlowAngle } from '../runtime/camera.mjs';
import { planEngineEvent } from '../runtime/engine-plan.mjs';
import { namedPreset, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { impactAt, planTimeline, presentationClocks, visibilityAt } from '../runtime/timeline.mjs';
import { sampleScene } from '../web/samples.mjs';

const effect = parseSpec(await readFile(new URL('../examples/boss_camera_sequence.gspec', import.meta.url), 'utf8'));
const select = (preset, more = {}) => {
  const inputs = { ...namedPreset(effect, preset).inputs, ...more };
  const scene = sampleScene(effect, 12, inputs);
  return { scene, plan: planTimeline(effect, scene, inputs), inputs };
};
const { plan, scene } = select('normal');
const find = (name, current = plan) => current.events.find((item) => item.name === name);
const active = (current, time, name) => visibilityAt(current, impactAt(current, time).time, undefined, time).visible
  .find(({ event }) => event.name === name);

test('apex and contact framing keep both moving actors inside multiple aspect ratios', () => {
  for (const aspect of [16 / 9, 4 / 3, 9 / 16]) {
    for (const time of [735, 1050, 1280, 1420, 2060]) {
      const subjects = cameraFraming(plan, time, aspect);
      assert.equal(subjects.length, 2);
      assert.ok(subjects.every(({ clipped }) => !clipped), [aspect, time, JSON.stringify(subjects)].join(' '));
    }
  }
  assert.ok(cameraAt(plan, 735).scale > 125);
  assert.ok(cameraAt(plan, 735, { aspect: 9 / 16 }).scale < cameraAt(plan, 735).scale);
  assert.equal(cameraAt(plan, 1020).focusPoint.x < 140, true);
  assert.ok(cameraAt(plan, 1270).focusPoint.x > cameraAt(plan, 1120).focusPoint.x);
  assert.ok(cameraAt(plan, 1420).focusPoint.x > 245 && cameraAt(plan, 1420).focusBlur >= 6);
  assert.equal(cameraViewport(plan, 9 / 16).width, 112.5);
  assert.ok(cameraFraming(plan, 1420, 9 / 16, [{ name: 'wide_skill', x: 350, y: 85 }]).at(-1).clipped);
});

test('screen and world effects share the playhead and hard cuts choose whether to carry particles', () => {
  const ray = find('impact_ray'), lines = find('camera_flow'), particles = find('charged_filaments');
  assert.equal(ray.time, lines.time);
  assert.equal(ray.space, 'world');
  assert.equal(lines.space, 'screen');
  assert.ok(active(plan, 1210, ray.name) && active(plan, 1210, lines.name));
  const fast = screenFlowAngle(plan, 1270, -8, 180);
  assert.ok(Math.abs(fast + 8) > 0.35);
  assert.equal(screenFlowAngle(plan, 1270, -8, 0), -8);
  assert.ok(active(plan, 1050, particles.name) && active(plan, 2010, particles.name));
  assert.equal(particles.stateEnd, 2050);
  assert.equal(active(plan, 2070, particles.name), undefined);
});

test('contact timing matches silent and subdued profiles while the presentation clock slows', () => {
  const subdued = select('subdued').plan, silent = select('silent').plan;
  const normal = find('contact_mark');
  for (const current of [subdued, silent]) assert.equal(find('contact_mark', current).time, normal.time);
  assert.equal(find('contact_mark', silent).gain, 0);
  assert.ok(find('contact_mark', subdued).gain < normal.gain);
  const clock = presentationClocks(plan, 1470);
  assert.equal(clock.wall, 1470);
  assert.ok(clock.visual < clock.motion && clock.motion < clock.wall);
  assert.equal(find('inverted_contact').screenScope, 'scene');
  assert.equal(find('gray_echo').screenScope, 'all');
  assert.equal(find('inverted_contact').lifetime, 2 * 1000 / 30);
  assert.ok(active(plan, 1470, 'gray_echo'));
  assert.equal(active(plan, 1487, 'inverted_contact'), undefined);
});

test('concurrent camera shake honors each blend strategy and targets one viewport', () => {
  const contact = 1490;
  const first = impactAt({ ...plan, impacts: [plan.impacts[0]] }, contact);
  const second = impactAt({ ...plan, impacts: [plan.impacts[1]] }, contact);
  const priority = impactAt({ ...plan, impacts: [
    { ...plan.impacts[0], shakePriority: 0 }, { ...plan.impacts[1], shakePriority: 80 },
  ] }, contact);
  const avg = impactAt({ ...plan, shakeMix: 'average' }, contact);
  assert.equal(priority.offsetX, second.offsetX);
  assert.equal(avg.offsetY, (first.offsetY + second.offsetY) / 2);
  assert.notEqual(impactAt({ ...plan, shakeMix: 'max' }, contact).offsetY, avg.offsetY);
  const right = select('right_view').plan;
  assert.equal(cameraAt(right, 1460).scale, 100);
  assert.equal(impactAt(right, contact).offsetX, 0);
  assert.equal(find('inverted_contact', right), undefined);
  assert.equal(find('contact_mark', right).time, find('contact_mark').time);
});

test('cancelled shots return from the sampled composition and can start again on a cut', () => {
  const canceled = select('canceled').plan;
  const start = cameraAt(canceled, 1255), midway = cameraAt(canceled, 1430);
  assert.equal(start.x, cameraAt(plan, 1255).x);
  assert.ok(Math.abs(midway.x) < Math.abs(start.x));
  assert.equal(cameraAt(canceled, 1640).scale, 100);
  assert.ok(cameraAt(canceled, 2050).scale > 105);
  const engine = planEngineEvent(serializeRuntime(effect, { scene }), { event: {
    cameraCancels: [{ at: 1255, returnMs: 385, view: 'left' }],
  }, sampleAtMs: 1430 });
  assert.equal(engine.director.cameraView, 'left');
  assert.deepEqual(engine.director.camera, midway);
  assert.ok(engine.director.clocks.visual < engine.director.clocks.wall);
  assert.ok(engine.events.find(({ name }) => name === 'inverted_contact').feedback.frames === 2);
});
