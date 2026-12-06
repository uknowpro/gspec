import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { compileDocument, isPack, packAsset, packDependencies, parsePack } from '../runtime/pack.mjs';
import { planTimeline } from '../runtime/timeline.mjs';

const sample = await readFile(new URL('../examples/thunder_kit.gspec', import.meta.url), 'utf8');
const residue = await readFile(new URL('../examples/part_tail_embers.gspec', import.meta.url), 'utf8');
const read = (path) => path === 'examples/part_tail_embers.gspec' ? residue : undefined;

test('a pack compiles inline and linked assets into independent effect plans', () => {
  assert.ok(isPack(sample));
  assert.deepEqual(packDependencies(sample), ['examples/part_tail_embers.gspec']);
  assert.deepEqual(packDependencies(sample, read), []);
  const pack = compileDocument(sample, read);
  assert.equal(pack.name, 'thunder_kit');
  assert.deepEqual([...pack.assets.keys()], ['warning', 'strike', 'thunder', 'residue']);
  const thunder = planTimeline(packAsset(pack, 'thunder').effect);
  assert.equal(thunder.duration, 1150);
  assert.equal(thunder.visualEvents.length, 0);
  assert.deepEqual(thunder.events.map(({ audio }) => audio), ['lightning', 'thunder']);
  const strike = planTimeline(packAsset(pack, 'strike').effect);
  assert.equal(strike.events[0].time, 15);
  assert.equal(strike.events[0].visual, 'bolt');
  assert.equal(compileDocument(residue).name, 'part_tail_embers');
});

test('pack validation reports source locations and rejects invalid links and names', () => {
  assert.throws(() => parsePack(sample), /Pack asset not found/);
  assert.throws(() => parsePack(sample.replace('"residue"', '"strike"'), read), /Duplicate pack asset: strike/);
  assert.throws(() => parsePack(sample.replace('examples/part_tail_embers.gspec', '../part_tail_embers.gspec'), read), /project-relative/);
  assert.throws(() => parsePack(sample.replace('audio=lightning lifetime', 'visual=glow audio=lightning lifetime'), read), /sound asset/);
  const invalid = sample.replace('size      = 50px', 'size      = nope');
  assert.throws(() => parsePack(invalid, read), (error) => error.line === invalid.split('\n').findIndex((row) => row.includes('nope')) + 1);
});
