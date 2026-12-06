import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { mixTimelineAudio } from '../runtime/audio.mjs';
import { compileDocument } from '../runtime/pack.mjs';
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

test('featured sound cues render audible audio and can be turned off independently of visuals', async () => {
  const names = ['flame_breath_spell', 'guided_fireball', 'guided_fire_arrow', 'refracted_breath', 'frost_spell',
    'shooter_ricochet', 'platform_contacts', 'storm_patterns', 'surface_response', 'reward_reveal', 'aurora_bastion',
    'snowfall_environment', 'dusk_rainline', 'blizzard_front_kit'];
  for (const name of names) {
    const text = await readFile(new URL('../examples/' + name + '.gspec', import.meta.url), 'utf8');
    const spec = name === 'blizzard_front_kit'
      ? compileDocument(text, (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')).assets.get('rime_ground').effect
      : parseSpec(text);
    const scene = sampleScene(spec, 15);
    const muted = Object.hasOwn(spec.inputs, 'silent') ? { silent: true }
      : Object.hasOwn(spec.inputs, 'wind_volume') ? { wind_volume: 0 } : { rain_volume: 0 };
    const plan = planTimeline(spec, scene);
    const silent = planTimeline(spec, scene, muted);
    assert.ok(mixTimelineAudio(plan, 8000).some((value) => Math.abs(value) > .02), name);
    assert.ok(mixTimelineAudio(silent, 8000).every((value) => value === 0), name);
    const visualTimes = ({ events }) => events.filter(({ visual }) => visual && visual !== 'none')
      .map(({ name, visual, time }) => [name, visual, time]);
    assert.deepEqual(visualTimes(silent), visualTimes(plan), name);
  }
});
