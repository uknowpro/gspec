import assert from 'node:assert/strict';
import test from 'node:test';
import { expandedSource, parseComposedSpec } from '../runtime/components.mjs';
import { formatInputValue } from '../runtime/parameters.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline, valueAt } from '../runtime/timeline.mjs';

const spec = `gspec 1
effect parameter_lab {
  timeline length=1.5s fps=30 seed=369 seedScope=cast
  input name=placement type=vector default=12:-24 min=-70 max=70 unit=px
  input name=inks type=palette default=core:#C7F8FF/edge:#426AFE
  input name=fade type=curve default=0:1/0.5:0.3/1:0
  input name=detailed type=boolean default=true
  input name=power default=60 min=0 max=100 unit=% visibleWhen=detailed:true
  derive name=radius unit=px value=map($power,0%,100%,20px,120px)
  require name=coverage left=$placement.x op=lte right=$radius
  cue name=signal at=3f target=area spread=20px visual=ring offsetX=$placement.x offsetY=$placement.y color=$inks.core
    size=$radius opacityCurve=$fade lifetime=0.5s
}`;

test('typed coordinates, palette and envelope work together with remapping and units', () => {
  const effect = parseSpec(spec);
  const plan = planTimeline(effect, { origin: { x: 0, y: 0 } });
  const event = plan.events[0];
  assert.equal(plan.duration, 1500);
  assert.deepEqual([event.time, event.lifetime, event.offsetX, event.offsetY, event.size, event.color], [100, 500, 12, -24, 80, '#C7F8FF']);
  assert.ok(Math.abs(valueAt(event, 'opacity', 250) - 0.3) < 1e-8);
  assert.deepEqual(effect.inputs.power.visibleWhen, { name: 'detailed', value: 'true' });
  assert.equal(plan.parameterValues.radius.from, 'formula');
  assert.deepEqual(plan.parameterBindings.find(({ field }) => field === 'offsetY'), { cue: 'signal', field: 'offsetY', input: '$placement.y', value: -24 });
  const payload = JSON.parse(JSON.stringify(serializeRuntime(effect)));
  assert.deepEqual(planRuntime(payload, { inputs: { inks: 'core:#AABBCC/edge:#334455' } }).events[0].color, '#AABBCC');
  assert.equal(formatInputValue(effect.inputs.fade.default), '0:1/0.5:0.3/1:0');
  assert.throws(() => planRuntime(payload, { inputs: { placement: [67, 0], power: 1 } }), /coverage/);
  assert.throws(() => parseSpec(spec.replace('$placement.x op=lte', '$inks.core op=lte')), /coverage|units/);
});

test('seed scopes keep each effect or layer repeatable and allow distinct casts', () => {
  const positions = ({ events }) => events.map(({ name, x, y }) => [name, x, y]);
  const first = planTimeline(parseSpec(spec), { sourceId: 'actor', castId: 'a' });
  const second = planTimeline(parseSpec(spec), { sourceId: 'actor', castId: 'b' });
  assert.notDeepEqual(positions(first), positions(second));
  const asset = parseSpec(spec.replace('seedScope=cast', 'seedScope=asset'));
  assert.deepEqual(positions(planTimeline(asset, { sourceId: 'a' })), positions(planTimeline(asset, { sourceId: 'b' })));
  const layer = spec.replace('seedScope=cast', 'seedScope=layer');
  const inserted = layer.replace('  cue name=signal', '  cue name=other at=8f visual=ring target=area count=10\n  cue name=signal');
  assert.deepEqual(positions(planTimeline(parseSpec(layer))), positions(planTimeline(parseSpec(inserted))).filter(([name]) => name === 'signal'));
});

test('exporting expanded source preserves resolved component defaults and markers', () => {
  const host = `effect wide {\n  timeline length=750ms\n  marker name=impact at=200ms\n  use path=parts/shell.gspec as=shell sync=@impact\n}`;
  const part = `effect shell {\n  template phase=impact\n  timeline length=550ms\n  input name=inks type=palette default=main:#66AAFF\n  cue name=outline at=20ms color=$inks.main visual=ring\n}`;
  const expanded = expandedSource(host, () => part);
  assert.ok(!expanded.includes('use path='));
  assert.match(expanded, /\$shell_inks.main/);
  const original = planTimeline(parseComposedSpec(host, () => part));
  const exported = planTimeline(parseSpec(expanded));
  assert.deepEqual(exported.events.map(({ name, time, color }) => [name, time, color]), original.events.map(({ name, time, color }) => [name, time, color]));
});
