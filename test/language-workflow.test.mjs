import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentContract, parseComposedSpec } from '../runtime/components.mjs';
import { readInputValue } from '../runtime/parameters.mjs';
import { effectSchemaMarkdown, formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { parseSpec } from '../runtime/spec.mjs';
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
