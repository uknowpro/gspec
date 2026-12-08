import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentContract, parseComposedSpec } from '../runtime/components.mjs';
import { readInputValue } from '../runtime/parameters.mjs';
import { effectSchemaMarkdown, formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { parseSpec, SpecError } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { completionAt, formatEffectSelection } from '../web/editor-tools.mjs';

const structured = `gspec 1
effect "measured" {
  timeline {
    length = 900ms
    fps    = 24
  }
  input "aim" {
    type    = vector
    unit    = px
    min     = [-20, 0]
    max     = [20, 100]
    default = [2, 40]
    step    = 2
  }
  input "style" {
    type    = choice
    default = sharp
    choices = [
      soft,
      sharp,
    ]
  }
  input "color" {
    type    = color
    default = #abc
  }
  derive "delay" {
    unit  = ms
    value = 6f + 0.1s
  }
  cue "flash" {
    timing {
      at = derived.delay
    }
    placement {
      offsetY = input.aim.y
    }
    visual "ring" {
      color = input.color
    }
  }
  caption {
    at = 0ms
    duration = 500ms
    text = """
      say "go"
      // literal line
    """ // live caption
  }
  preset "soft" {
    inputs = {
      style = soft,
      aim   = 8:50,
    }
  }
}
`;

test('block collections, multiline text and frame formulas round-trip through formatting and playback', () => {
  const effect = parseSpec(structured);
  assert.deepEqual(effect.inputs.aim.axisMin, [-20, 0]);
  assert.deepEqual(effect.presets[0].inputs, { style: 'soft', aim: [8, 50] });
  assert.throws(() => readInputValue(effect.inputs.aim, [3, 50]), /increments of 2/);
  assert.deepEqual(readInputValue(effect.inputs.aim, [-99, 120], false), [-20, 100]);
  assert.equal(effect.captions[0].text, 'say "go"\n// literal line');
  const event = planTimeline(effect).events[0];
  assert.equal(event.time, 350);
  assert.equal(event.color, '#aabbcc');
  const formatted = formatEffectBlocks(structured);
  assert.match(formatted, /\/\/ live caption/);
  assert.equal(formatted.match(/\/\/ literal line/g).length, 1);
  assert.deepEqual(parseSpec(formatted).captions.map(({ text }) => text), [effect.captions[0].text]);
  assert.equal(formatEffectBlocks(formatted), formatted);
});

test('formatting complete selections keeps the rest of the source and contextual completion matches the docs', async () => {
  const source = 'effect "selection" {\n  timeline length=900ms\n  cue name=ring at=0ms visual=ring\n}\n';
  const start = source.indexOf('  cue name=');
  const next = formatEffectSelection(source, start, source.lastIndexOf('}'));
  assert.match(next, /timeline length=900ms/);
  assert.match(next, /cue "ring" \{\n\s+timing \{\n\s+at = 0ms/);
  const partial = 'effect "selection" {\n  cue "ring" {\n    visual "particles" {\n      particles {\n        speedM';
  assert.equal(completionAt(partial, partial.length).value, 'speedMin = ');
  const manual = await readFile(new URL('../docs/block-schema.md', import.meta.url), 'utf8');
  assert.equal(manual.replace(/\r\n/g, '\n'), effectSchemaMarkdown());
  assert.throws(() => parseSpec(structured.replace('offsetY = input.aim.y', 'ofsetY = input.aim.y')), /Did you mean offsetY/);
});

test('missing root and nested braces report their own opening locations', () => {
  const prefix = '\uFEFFgspec 1\r\neffect "nested" {\r\n\tcue "ring" {\r\n\t  timing {\r\n\t\tat = 0ms\r\n';
  assert.throws(() => parseSpec(prefix), (error) => error instanceof SpecError && error.line === 4 && error.column === 4 && /Close the timing block/.test(error.message));
  assert.throws(() => parseSpec(prefix + '\t  }\r\n\t}\r\n'), (error) => error instanceof SpecError && error.line === 2 && error.column === 1 && /Close the effect block/.test(error.message));
});

test('scoped settings and duplicate declarations identify where to edit', () => {
  assert.throws(() => parseSpec(structured.replace('offsetY = input.aim.y', 'acolor = #abc')), (error) => {
    assert.match(error.message, /Unknown setting in placement/);
    assert.doesNotMatch(error.message, /Did you mean color/);
    return true;
  });
  assert.throws(() => parseSpec(structured.replace('offsetY = input.aim.y', 'at = 300ms')), /Move it to the timing block/);
  for (const [before, inserted, earliest, pattern] of [
    ['    fps    = 24', '    fps    = 24\n    fps = 30', '    fps    = 24', /최초 선언은 (\d+)행/],
    ['    placement {', '    timing {\n      at = 20ms\n    }\n    placement {', '    timing {', /First declared on line (\d+)/],
  ]) {
    const source = structured.replace(before, inserted);
    const lines = source.split('\n');
    assert.throws(() => parseSpec(source), (error) => {
      assert.equal(Number(pattern.exec(error.message)?.[1]), lines.indexOf(earliest) + 1);
      assert.ok(error.line > lines.indexOf(earliest) + 1);
      return true;
    });
  }
});

test('collection errors identify entries in multiline maps and UTF-16 CRLF source', () => {
  const check = (text, token, expected) => {
    const source = '\uFEFF' + text.replaceAll('\n', '\r\n');
    const lines = source.split('\r\n');
    const index = lines.findIndex((line) => line.includes(token));
    assert.ok(index >= 0);
    assert.throws(() => parseSpec(source), (error) =>
      error instanceof SpecError && error.line === index + 1 && error.column === lines[index].indexOf(token) + 1 && expected.test(error.message));
  };
  check(structured.replace('      sharp,', '      broken entry,'), 'broken entry', /list of comma-separated/);
  check(structured.replace('      sharp,', '      "invalid]",'), '"invalid]"', /list of comma-separated/);
  check(structured.replace('    choices = [\n      soft,\n      sharp,\n    ]', '    choices = [soft, "🌨️", broken value]'), 'broken value', /list of comma-separated/);
  check(structured.replace('      aim   = 8:50,', '      style = sharp,'), 'style = sharp', /distinct name/);
});

test('formatting preserves BOM, CRLF, multiline text and marker evaluation', () => {
  const expanded = structured.replace('  cue "flash" {', '  marker "launch" {\n    at = 6f\n  }\n  cue "flash" {')
    .replace('      say "go"', '      폭풍 🌨️\n\n      say "go" at C:\\wind');
  const source = '\uFEFF' + expanded.replaceAll('\n', '\r\n');
  const formatted = formatEffectBlocks(source);
  assert.ok(formatted.startsWith('\uFEFFgspec 1\r\n'));
  assert.doesNotMatch(formatted, /(?<!\r)\n/);
  const original = parseSpec(source);
  const next = parseSpec(formatted);
  assert.equal(original.captions[0].text, '폭풍 🌨️\n\nsay "go" at C:\\wind\n// literal line');
  assert.equal(next.captions[0].text, original.captions[0].text);
  const playback = (effect) => planTimeline(effect).events.map(({ line, ...event }) => event);
  assert.deepEqual(playback(next), playback(original));
  assert.deepEqual(next.markers.map(({ name, at }) => ({ name, at })), original.markers.map(({ name, at }) => ({ name, at })));
});

test('component contracts expose declared markers and reject incompatible attachments', () => {
  const part = `effect part {
  template {
    phase             = flight
    requires          = anchor
    exportMarkers     = [pulse]
    compatibleAnchors = [tip]
  }
  timeline length=100ms
  marker name=pulse at=4ms
  cue name=glow at=0ms visual=glow
}`;
  const caller = `effect host {
  timeline length=300ms
  marker name=start at=0ms
  use path=part.gspec as=part sync=@start anchor=tip
  cue name=background at=0ms visual=ring
}`;
  assert.deepEqual(componentContract(part), { phase: 'flight', inputs: [], markers: ['pulse'], anchors: ['tip'], needsAnchor: true });
  assert.equal(planTimeline(parseComposedSpec(caller, () => part)).events[1].anchor, 'tip');
  assert.throws(() => parseComposedSpec(caller.replace('anchor=tip', 'anchor=wrong'), () => part), /Compatible component anchors/);
  assert.throws(() => componentContract(part.replace('[pulse]', '[missing]')), /Unknown exported component markers/);
});
