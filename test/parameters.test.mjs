import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSpec } from '../runtime/spec.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { motionPoint } from '../runtime/motion.mjs';
import { planTimeline } from '../runtime/timeline.mjs';

const source = `gspec 1
effect adjustable {
  timeline length=3000ms
  input name=distance default=200 min=100 max=400 unit=px label="Travel distance" group="Motion"
  input name=speed default=400 min=200 max=800 unit=px/s
  input name=launch default=200 min=100 max=400 unit=ms
  input name=height default=-35 min=-90 max=0 unit=px
  input name=shade type=color default=#FF8833
  input name=texture type=choice default=dot choices=dot,streak
  input name=silent type=boolean default=false
  input name=sparks type=range default=40:120 min=0 max=400 unit=px/s
  derive name=arrival unit=ms value=$launch+$distance/$speed
  derive name=middle unit=ms value="$launch + ($arrival - $launch) / 2"
  derive name=half unit=px value=$distance/2
  marker name=hit at=$arrival
  motion name=orb
  pose motion=orb at=$launch x=0px
  pose motion=orb at=$middle x=$half y=$height
  pose motion=orb sync=@hit x=$distance
  cue at=0ms sync=@hit visual=particles audio=impact color=$shade shape=$texture mute=$silent
    speedMin=$sparks.min speedMax=$sparks.max
  preset name=long inputs=distance:320,texture:streak,silent:true,sparks:35:210,shade:#7FC1FF
}`;

test('typed inputs and dimensional expressions drive poses and sound on the same marker', () => {
  const spec = parseSpec(source);
  assert.equal(spec.inputs.distance.label, 'Travel distance');
  const runtime = serializeRuntime(spec, { scene: { origin: { x: 10, y: 60 } } });
  assert.equal(runtime.version, 3);
  const plan = planRuntime(JSON.parse(JSON.stringify(runtime)), { preset: 'long', inputs: { speed: 640 } });
  assert.deepEqual(plan.markers, [{ name: 'hit', timeMs: 700 }]);
  assert.deepEqual(motionPoint(plan.motions[0], 450, { x: 0, y: 0 }), { x: 170, y: 25, scale: 1 });
  assert.deepEqual(motionPoint(plan.motions[0], 700, { x: 0, y: 0 }), { x: 330, y: 60, scale: 1 });
  const [impact] = plan.events;
  assert.equal(impact.time, 700);
  assert.equal(impact.shape, 'streak');
  assert.equal(impact.color, '#7FC1FF');
  assert.equal(impact.mute, true);
  assert.deepEqual([impact.speedMin, impact.speedMax], [35, 210]);
  assert.equal(planTimeline(spec, {}, { distance: 400, speed: 200 }).events[0].time, 2200);
});

test('rejects circular formulas, incompatible units and invalid typed presets', () => {
  assert.throws(() => parseSpec(source.replace('$launch+$distance/$speed', '$middle')), /Circular formula/);
  assert.throws(() => parseSpec(source.replace('x=$distance', 'x=$arrival')), /Incompatible units/);
  assert.throws(() => parseSpec(source.replace('texture:streak', 'texture:triangle')), /Choose one/);
  assert.throws(() => parseSpec(source.replace('sparks:35:210', 'sparks:210:35')), /lower bound/);
  assert.throws(() => parseSpec(source.replace('y=$height', 'y=$shade')), /needs a numeric parameter/);
});
