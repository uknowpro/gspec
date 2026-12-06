import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseSpec } from '../runtime/spec.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';
import { sampleScene } from '../web/samples.mjs';

const groups = {
  guided_fire_arrow: ['single', 'volley', 'piercing', 'lob'],
  guided_fireball: ['swift', 'high_arc', 'split', 'ricochet', 'ember_field'],
  frost_spell: ['instant_freeze', 'moving_storm', 'shattering_waves'],
  flame_breath_spell: ['quick_breath', 'sustained_breath', 'sweeping_breath', 'afterfire'],
  storm_patterns: ['single_bolt', 'chain_bolt', 'ground_current', 'storm_field'],
  snowfall_environment: ['gentle_snow', 'drifting_gusts', 'whiteout'],
  range_patterns: ['single', 'burst', 'piercing', 'area'],
  shooter_ricochet: ['ricochet', 'pierce', 'direct'],
  platform_contacts: ['light_feet', 'heavy_feet'],
  board_feedback: ['visual_only', 'jade_board'],
  reward_reveal: ['pickup', 'upgrade', 'legendary'],
};

test('every built-in family preset plans visual output with its local resources', async () => {
  for (const [name, presets] of Object.entries(groups)) {
    const effect = parseSpec(await readFile(new URL('../examples/' + name + '.gspec', import.meta.url), 'utf8'));
    const sprites = new Set([...effect.cues, ...(effect.motions ?? [])].map(({ sprite }) => sprite).filter(Boolean));
    for (const sprite of sprites) {
      const data = JSON.parse(await readFile(new URL('../' + sprite, import.meta.url), 'utf8'));
      assert.equal(data.version, 1);
      assert.ok(data.images.length);
    }
    for (const preset of presets) {
      const selected = effect.presets.find((entry) => entry.name === preset);
      assert.ok(selected, name + ' ' + preset);
      const scene = sampleScene(effect, 15, selected.inputs);
      const plan = planRuntime(serializeRuntime(effect, { scene }), { preset });
      assert.ok(plan.events.some(({ visual }) => visual !== 'none'), name + ' ' + preset);
      if (preset === 'split' || preset === 'volley') assert.equal(plan.flight.branches.length, 2);
      if (preset === 'ricochet') assert.equal(plan.flight.contacts[0].kind, 'bounce');
      if (name === 'storm_patterns' && preset === 'ground_current') {
        const tiles = plan.events.filter(({ name: cue }) => cue === 'arcs');
        assert.ok(tiles.length > 3 && tiles[0].x !== tiles.at(-1).x);
      }
      if (preset === 'shattering_waves') assert.equal(plan.events.filter((event) => event.name === 'ice_wave').length, 4);
      if (preset === 'visual_only') assert.ok(plan.events.every(({ mute, audio }) => mute || audio === 'none'));
    }
  }
});
