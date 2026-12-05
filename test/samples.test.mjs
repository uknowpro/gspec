import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mixTimelineAudio } from '../runtime/audio.mjs';
import { examples, sampleScene } from '../web/samples.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';

test('combat, puzzle, and weather use the shared cue runtime', async () => {
  for (const [name, expectedScene] of [['arc_circuit', 'targets'], ['puzzle_chain', 'puzzle'], ['after_the_rain', 'weather']]) {
    const spec = parseSpec(await readFile(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8'));
    const scene = sampleScene(spec, 15);
    assert.equal(scene.scene, expectedScene);
    assert.ok(examples[name].title);
    const plan = planTimeline(spec, scene);
    assert.ok(plan.events.length > 5);
    assert.ok(mixTimelineAudio(plan, 8000).some((value) => Math.abs(value) > 0.01));
  }
});
