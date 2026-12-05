import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { encodeWav, parseSpec, synthesizeEffect, synthesizeStorm } from '../runtime/effect.mjs';
import { planStorm, stormOrigin } from '../runtime/storm.mjs';

for (const name of ['ground_impact', 'violet_rift', 'thunder_domain']) {
  test(`${name} produces playable PCM audio`, async () => {
    const source = await readFile(new URL(`../examples/${name}.gspec`, import.meta.url), 'utf8');
    const effect = parseSpec(source);
    assert.equal(effect.name, name);
    const samples = effect.storm
      ? synthesizeStorm(effect, planStorm(effect, stormOrigin).strikes)
      : synthesizeEffect(effect);
    assert.ok(samples.some((sample) => Math.abs(sample) > 0.05));
    assert.ok(samples.every((sample) => Number.isFinite(sample) && Math.abs(sample) <= 1));
    const wav = Buffer.from(encodeWav(samples, 44100));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(24), 44100);
    assert.equal(wav.readUInt32LE(40), samples.length * 2);
  });
}

test('the default storm covers both sides of the terrain', async () => {
  const source = await readFile(new URL('../examples/thunder_domain.gspec', import.meta.url), 'utf8');
  const { strikes } = planStorm(parseSpec(source), stormOrigin);
  assert.equal(strikes.length, 9);
  assert.equal(new Set(strikes.map(({ tile }) => tile)).size, 9);
  assert.equal(strikes[0].time, 0.7);
  assert.equal(strikes.at(-1).time, 0.884);
  assert.ok(strikes.some(({ tile }) => tile < stormOrigin));
  assert.ok(strikes.some(({ tile }) => tile > stormOrigin));
});
