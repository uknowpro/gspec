import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentImports, parseComposedSpec } from '../runtime/components.mjs';
import { serializeRuntime } from '../runtime/runtime.mjs';
import { cueFields, parseSpec, readSpecCommands, SpecError } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { editSelectedCues, formatStructuredSource, insertStatement, writeStatementSetting } from '../web/editor-tools.mjs';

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
  const scoped = source.replace('amount   = 52', 'gain = 52%');
  assert.throws(() => parseSpec(scoped), (error) => error instanceof SpecError &&
    error.line === scoped.split('\n').findIndex((row) => row.includes('gain = 52%')) + 1 && error.message.includes('particles'));
  const invalid = source.replace('52', 'oops');
  const index = invalid.split('\n').findIndex((row) => row.includes('oops'));
  assert.throws(() => parseSpec(invalid), (error) => error.line === index + 1 && error.column === invalid.split('\n')[index].indexOf('oops') + 1);
  assert.throws(() => parseSpec(source.replace('color    = "#88D6FF"', 'type = "ring"')), /visual.*type/);
  assert.throws(() => parseSpec(source.replace('    key "opacity" {', '    bus "fx" {')), /inside cue/);
});

test('inspector changes preserve nesting, comments, CRLF and other cues', () => {
  const windows = source.replace(/\r?\n/g, '\r\n').replace('amount   = 52', 'amount   = 52 // profile');
  const [first, second] = parseSpec(windows).cues;
  const changed = writeStatementSetting(windows, first.line, 'amount', '58');
  assert.ok(changed.includes('amount   = 58 // profile\r\n'));
  const retimed = editSelectedCues(changed, [first, second], cueFields().find(({ key }) => key === 'at'), 20, { relative: true });
  const plan = planTimeline(parseSpec(retimed));
  assert.deepEqual(plan.events.map(({ time, amount }) => [time, amount]), [[440, 58], [440, 17]]);
  assert.ok(!/(?<!\r)\n/.test(retimed));
  const renamedChannel = writeStatementSetting(retimed, first.line, 'visual', 'ring');
  assert.ok(renamedChannel.includes('visual "ring" {'));
  const appended = insertStatement(retimed, 'cue name=legacy at=700ms visual=glow');
  assert.equal(parseSpec(appended).cues.at(-1).name, 'legacy');
  assert.deepEqual(serializeRuntime(parseSpec(formatStructuredSource(retimed))), serializeRuntime(parseSpec(retimed)));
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
