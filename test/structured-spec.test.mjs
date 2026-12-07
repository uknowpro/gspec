import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { componentImports, parseComposedSpec } from '../runtime/components.mjs';
import { serializeRuntime } from '../runtime/runtime.mjs';
import { formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { formatPackBlocks, isPackDocument } from '../runtime/pack.mjs';
import { cueFields, parseSpec, readSpecCommands, SpecError } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { editSelectedCues, insertStatement, writeStatementSetting } from '../web/editor-tools.mjs';

const source = await readFile(new URL('../examples/nested_surge.gspec', import.meta.url), 'utf8');

test('nested blocks and compact commands use the same plan and runtime payload', () => {
  const { name, commands } = readSpecCommands(source);
  const compact = [
    'gspec 1',
    'effect ' + name + ' {',
    ...commands.map(({ name, assignments }) => '  ' + [name, ...assignments.map(({ word }) => word)].join(' ')),
    '}',
  ].join('\n');
  const authored = parseSpec(source);
  const equivalent = parseSpec(compact);
  assert.deepEqual(serializeRuntime(authored), serializeRuntime(equivalent));
  assert.equal(authored.motions[0].name, 'core');
  assert.equal(authored.joints[0].motion, 'core');
  assert.equal(authored.keyframes[0].cue, 'ring');
  const timeline = planTimeline(authored, undefined, { power: 85 }, { variant: 'dusk' });
  const surge = timeline.events.find(({ name }) => name === 'surge');
  assert.deepEqual([surge.time, surge.visual, surge.audio, surge.amount], [420, 'particles', 'force', 31]);
  assert.ok(surge.size > 50 && surge.gain === 0.85);
  assert.equal(timeline.events.find(({ name }) => name === 'ring').color, '#FFE7AC');
});

test('scope errors and invalid values point to the authored setting', () => {
  const scoped = source.replace(/amount\s*=\s*52/, 'gain = 52%');
  assert.throws(() => parseSpec(scoped), (error) => error instanceof SpecError &&
    error.line === scoped.split('\n').findIndex((row) => row.includes('gain = 52%')) + 1 && error.message.includes('particles'));
  const invalid = source.replace('52', 'oops');
  const index = invalid.split('\n').findIndex((row) => row.includes('oops'));
  assert.throws(() => parseSpec(invalid), (error) => error.line === index + 1 && error.column === invalid.split('\n')[index].indexOf('oops') + 1);
  assert.throws(() => parseSpec(source.replace(/color\s*=\s*#88D6FF/, 'type = "ring"')), /visual.*type/);
  assert.throws(() => parseSpec(source.replace('    key "opacity" {', '    bus "fx" {')), /inside cue/);
});

test('inspector changes preserve nesting, comments, CRLF and other cues', () => {
  const windows = source.replace(/\r?\n/g, '\r\n').replace(/(amount\s*=\s*52)/, '$1 // profile');
  const [first, second] = parseSpec(windows).cues;
  const changed = writeStatementSetting(windows, first.line, 'amount', '58');
  assert.match(changed, /amount\s*=\s*58 \/\/ profile\r\n/);
  const retimed = editSelectedCues(changed, [first, second], cueFields().find(({ key }) => key === 'at'), 20, { relative: true });
  const plan = planTimeline(parseSpec(retimed));
  assert.deepEqual(plan.events.map(({ time, amount }) => [time, amount]), [[440, 58], [440, 17]]);
  assert.ok(!/(?<!\r)\n/.test(retimed));
  const renamedChannel = writeStatementSetting(retimed, first.line, 'visual', 'ring');
  assert.ok(renamedChannel.includes('visual "ring" {'));
  const appended = insertStatement(retimed, 'cue name=legacy at=700ms visual=glow');
  assert.equal(parseSpec(appended).cues.at(-1).name, 'legacy');
  assert.deepEqual(serializeRuntime(parseSpec(formatEffectBlocks(retimed))), serializeRuntime(parseSpec(retimed)));
});

test('component blocks, list values and compact syntax can be mixed', () => {
  const caller = [
    'effect "caller" {', '  timeline length=700ms', '  marker name=hit at=120ms',
    '  use "echo" {', '    path = "effects/chime.gspec"', '    sync = marker.hit', '  }',
    '  input "style" {', '    type = "choice"', '    default = "round"', '    choices = ["round", "sharp"]', '  }', '}',
  ].join('\n');
  const module = [
    'effect "chime" {', '  timeline length=200ms', '  template phase=impact', '  cue "spark" {',
    '    timing {', '      at = 0ms', '    }', '    visual "glow" {', '      color = "#FFFFFF"', '    }', '  }', '}',
  ].join('\n');
  assert.equal(componentImports(caller)[0].lastLine, 7);
  const combined = parseComposedSpec(caller, (path) => path === 'effects/chime.gspec' ? module : undefined);
  assert.deepEqual(combined.inputs.style.choices, ['round', 'sharp']);
  assert.equal(planTimeline(combined).events[0].name, 'echo_spark');
  assert.equal(planTimeline(combined).events[0].time, 120);
});

test('formatting converts compact source without losing comments, labels, or cue behavior', () => {
  const compact = [
    'gspec 1 // header note', 'effect "demo" { // effect note',
    '  // Visual settings', '  timeline length=900ms', '  input name=power default=5 min=1 max=10',
    '  marker name=impact at=240ms', '  cue name=burst at=0ms sync=@impact visual=particles amount=$power audio=bell attack=5ms // cue note',
    '  variant name=bright cue=burst color=#A8FCFF', '  caption at=0ms text="Wait, then cast." duration=400ms', '} // end note',
  ].join('\r\n');
  const formatted = formatEffectBlocks(compact);
  assert.deepEqual(serializeRuntime(parseSpec(formatted)), serializeRuntime(parseSpec(compact)));
  assert.match(formatted, /visual "particles" \{\r\n\s+particles \{\r\n\s+amount = input\.power/);
  assert.match(formatted, /audio "bell" \{\r\n\s+envelope \{/);
  assert.match(formatted, /sync\s*=\s*marker\.impact/);
  for (const comment of ['header note', 'effect note', 'Visual settings', 'cue note', 'end note']) assert.ok(formatted.includes(comment));
  assert.equal(formatEffectBlocks(formatted), formatted);
});

test('editor inserts settings into the owning blocks and bundles only block declarations', async () => {
  const first = insertStatement(source, 'key cue=ring property=size at=100ms value=58px ease=linear');
  const second = insertStatement(insertStatement(first, 'cue name=accent at=0ms visual=glow'), 'variant name=dusk cue=accent opacity=81%');
  const commands = readSpecCommands(second).commands;
  const ring = commands.find(({ name, assignments }) => name === 'cue' && assignments.some(({ word }) => word === 'name=ring'));
  const key = commands.find(({ name, assignments }) => name === 'key' && assignments.some(({ word }) => word === 'property=size'));
  assert.ok(key.line > ring.line && key.line < ring.block.end);
  assert.equal((second.match(/variant "dusk"/g) ?? []).length, 1);
  const variant = commands.find(({ name, assignments }) => name === 'variant' && assignments.some(({ word }) => word === 'cue=accent'));
  assert.ok(variant.block.variant.end > variant.line);
  assert.equal(parseSpec(second).variants.find(({ cue }) => cue === 'accent').overrides.opacity, 81);

  const exampleDir = new URL('../examples/', import.meta.url);
  for (const file of (await readdir(exampleDir)).filter((name) => name.endsWith('.gspec'))) {
    const text = await readFile(new URL(file, exampleDir), 'utf8');
    assert.equal(isPackDocument(text) ? formatPackBlocks(text) : formatEffectBlocks(text), text, file);
  }
});
