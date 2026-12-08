import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeWav } from '../runtime/audio.mjs';
import { componentContract, effectMediaReferences, expandedSource, parseComposedSpec, renameComponentAlias } from '../runtime/components.mjs';
import { resolveParameters } from '../runtime/parameters.mjs';
import { compareRecipes, recipeSchema, reviewRecipe } from '../runtime/recipe-review.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = read('examples/recipe_workbench.gspec');
const effect = parseComposedSpec(source, read);
const component = 'examples/recipe_orbit_component.gspec';
const root = (body) => `effect "proof" {\n  timeline length=1600ms\n${body}\n}`;
const row = (effect, name) => effect.cues.find((cue) => cue.name === name);

test('nested defaults preserve their origin and bounded repeats preserve source lines', () => {
  const copies = effect.cues.filter(({ name }) => name.startsWith('volley_'));
  assert.equal(copies.length, 6);
  assert.equal(new Set(copies.map(({ line }) => line)).size, 1);
  assert.equal(copies[0].fieldOrigins.color.group, 'projectiles');
  assert.equal(copies[0].fieldOrigins.lifetime.group, 'skill');
  assert.equal(row(effect, 'shock').fieldOrigins.size, undefined);
  const plan = planTimeline(effect);
  const first = plan.events.find(({ name }) => name === 'volley_bolt_1');
  assert.equal(plan.events.find(({ name }) => name === 'volley_bolt_2').time - first.time, 50);
  assert.equal(first.curves.size[0].value, 102);
  assert.equal(planTimeline(effect, {}, { detail: 'quiet' }).events.filter(({ name }) => name.startsWith('volley_')).length, 0);
  assert.equal(formatEffectBlocks(source), source);
});

test('a typed theme shares a color and a WAV and exposes both through the engine', () => {
  const data = planRuntime(serializeRuntime(effect)).events;
  const strike = data.find(({ name }) => name === 'shock');
  assert.equal(strike.color, '#76DCAF');
  assert.equal(strike.sample, 'examples/media/mineral_grit.wav');
  assert.deepEqual([...effectMediaReferences(effect).soundPaths], [strike.sample]);
  const schema = recipeSchema(effect);
  assert.equal(schema.properties.fan.items['x-unit'], 'px');
  assert.equal(schema.properties.fan.items.maximum, 130);
  assert.equal(schema.properties.colors.additionalProperties.anyOf.length, 2);
  assert.equal(schema.properties.core_internal_gain, undefined);
  assert.equal(schema.properties.core_reach, undefined);
  assert.equal(schema['x-constraints'][0].name, 'minimum_charge');
  assert.equal(schema['x-marker-orders'][0].name, 'attack_order');
});

test('component contracts pass whole curves and ranges while keeping internal values private', () => {
  const contract = componentContract(read(component));
  assert.deepEqual(contract.publicInputs, ['curve', 'reach']);
  assert.deepEqual(contract.values, ['curve', 'reach']);
  assert.deepEqual(contract.markers, ['ready']);
  const inputs = { fan: [44, 108], luminance: [[0, 0.8], [1, 0]] };
  const lookup = resolveParameters(effect, inputs);
  assert.deepEqual(lookup('core_reach').value, [44, 108]);
  assert.deepEqual(lookup('core_curve').value, inputs.luminance);
  assert.ok(effect.inputs.core_internal_gain.private);
  const invalid = source.replace('marker.core_ready', 'marker.core_internal_end');
  assert.throws(() => parseComposedSpec(invalid, read), /does not expose @core_internal_end/);
  assert.throws(() => parseComposedSpec(source.replace('revision = 3', 'revision = 2'), read), /revision 2.*revision 3/);
});

test('marker ordering reports boundary failures with the path and resolved inputs', () => {
  const fixture = parseSpec(root([
    '  input name=hold default=300 min=80 max=850 unit=ms',
    '  marker name=begin at=$hold',
    '  marker name=release at=600ms',
    '  order name=onset ordered=begin,release markerGap=46ms',
    '  cue name=flash at=0ms sync=@release visual=flash',
  ].join('\n')));
  const review = reviewRecipe(fixture, 'effects/charge.gspec');
  const error = review.diagnostics.find(({ inputs }) => inputs.hold === 850);
  assert.equal(error.path, 'effects/charge.gspec');
  assert.equal(error.preset, 'bounds');
  assert.equal(error.trace.hold.value, 850);
  assert.match(error.message, /begin before release/);
  assert.throws(() => planTimeline(fixture, {}, { hold: 850 }), /Marker order/);
});

test('key formulas check units and ranges, with failures attributed to their preset', () => {
  const body = [
    '  input name=span default=120 min=50 max=1200 unit=px',
    '  cue name=flash at=0ms visual=ring size=$span',
    '  key cue=flash at=40ms property=size formula="$span * 2"',
  ].join('\n');
  assert.equal(planTimeline(parseSpec(root(body))).events[0].curves.size[0].value, 240);
  assert.throws(() => parseSpec(root(body + '\n  preset name=bad inputs=span:1200')), /bad: Key size/);
  assert.throws(() => parseSpec(root(body.replace('$span * 2', '$span + 2ms'))), /compatible units/);
});

test('a preset reports dependent layers whose source group is disabled', () => {
  const fixture = parseSpec(root([
    '  input name=mode type=choice choices=show,hide default=show',
    '  cue name=source at=0ms visual=sprite sprite=sprite-samples/steel-burst.sprite.json enabled=mode:show',
    '  cue name=dependent at=0ms sync=source.flash visual=ring',
    '  preset name=hide_source inputs=mode:hide',
  ].join('\n')));
  const report = reviewRecipe(fixture, 'effects/pulse.gspec');
  assert.ok(report.diagnostics.some(({ preset, setting, message }) => preset === 'hide_source' && setting === 'sync' && /source is disabled/.test(message)));
});

test('renaming a component preserves original local names and updates external references and preset keys', () => {
  const renamed = renameComponentAlias(source, 'core', 'outer');
  assert.match(renamed, /marker\.outer_ready/);
  assert.match(renamed, /(?:input\.|\$)outer_reach\.max/);
  assert.match(renamed, /quieter/);
  const composed = parseComposedSpec(renamed, read);
  assert.equal(planTimeline(composed).markers.find(({ name }) => name === 'outer_ready').timeMs, 690);
  const prefab = root('  use as=core path=examples/recipe_orbit_component.gspec sync=@begin\n  marker name=begin at=0ms\n  cue at=0ms visual=glow\n  preset name=original inputs=core_reach:36:48');
  assert.match(renameComponentAlias(prefab, 'core', 'outer'), /original inputs=outer_reach:36:48/);
});

test('a long recipe produces matching scheduled events, frames and nonempty PCM when expanded', () => {
  const expanded = expandedSource(source, read);
  assert.ok(!/cuegroup|repeat "volley"/.test(expanded));
  const bytes = Uint8Array.from(readFileSync(new URL('../examples/media/mineral_grit.wav', import.meta.url))).buffer;
  const assets = new Map([['examples/media/mineral_grit.wav', decodeWav(bytes)]]);
  for (const inputs of [{}, { detail: 'quiet', travel: 675, fan: [72, 127] }]) {
    const result = compareRecipes(effect, parseSpec(expanded), { assets, inputs });
    assert.ok(result.events && result.frames && result.audio && result.frameCount >= 9 && result.sampleCount === 41600, JSON.stringify(result));
  }
});
