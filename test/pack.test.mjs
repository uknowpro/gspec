import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { compileDocument, isPack, packAsset, packDependencies, packImageRenderer, packPNGReferences, parsePack, renamePackAsset, renamePackImports, resolvePackAsset } from '../runtime/pack.mjs';
import { formatPackSource, packFieldHint, packVersionPreview } from '../runtime/pack-authoring.mjs';
import { planTimeline, valueAt } from '../runtime/timeline.mjs';
import { planPackSequence } from '../runtime/pack-runtime.mjs';
import { choosePackSound, mixPackSequence, sequenceAudioPlan } from '../runtime/pack-audio.mjs';
import { serializeRuntimePack } from '../runtime/pack-payload.mjs';
import { planEngineEvent, planEngineJSON } from '../runtime/engine-plan.mjs';
import { rgbaPNG } from '../web/export-assets.mjs';
import { buildSpriteAtlas } from '../web/pack-atlas.mjs';

const sample = await readFile(new URL('../examples/thunder_kit.gspec', import.meta.url), 'utf8');
const residue = await readFile(new URL('../examples/part_tail_embers.gspec', import.meta.url), 'utf8');
const read = (path) => path === 'examples/part_tail_embers.gspec' ? residue : undefined;
const images = await readFile(new URL('../examples/ember_breath_kit.gspec', import.meta.url), 'utf8');

test('a pack compiles inline and linked assets into independent effect plans', () => {
  assert.ok(isPack(sample));
  assert.deepEqual(packDependencies(sample), ['examples/part_tail_embers.gspec']);
  assert.deepEqual(packDependencies(sample, read), []);
  const pack = compileDocument(sample, read);
  assert.equal(pack.name, 'thunder_kit');
  assert.deepEqual([...pack.assets.keys()], ['warning', 'strike', 'thunder', 'thunder_glass', 'residue']);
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
  const visibleSound = sample.replace('audio "lightning" {', 'visual "glow" {\n      }\n      audio "lightning" {');
  assert.throws(() => parsePack(visibleSound, read), /sound asset/);
  const invalid = sample.replace(/(size\s*=\s*)(?:derived\.|\$)radius/, '$1nope');
  assert.throws(() => parsePack(invalid, read), (error) => error.line === invalid.split('\n').findIndex((row) => row.includes('nope')) + 1);
});

test('shared inputs and named pack presets resolve across assets with local precedence', () => {
  const pack = parsePack(sample, read);
  assert.equal(pack.inputs.intensity.default, 66);
  assert.equal(packAsset(pack, 'thunder').effect.inputs.intensity.default, 75);
  const preset = resolvePackAsset(pack, 'thunder', { preset: 'crystal', inputs: { intensity: 90 } });
  assert.deepEqual(preset.inputs, { intensity: 57 });
  const scene = { origin: { x: 10, y: 120 }, impact: { x: 80, y: 80 } };
  const plan = planPackSequence(pack, 'storm', { scene, preset: 'crystal' });
  const warning = plan.parameterBindings.find(({ step, field }) => step === 'warning' && field === 'size');
  assert.equal(warning.value, 53.8);
  assert.equal(plan.instances.find(({ step }) => step === 'strike').plan.events[0].color, '#E2ABFF');
  assert.equal(plan.instances.find(({ step }) => step === 'rumble').plan.events[0].gain, 0.57);
  assert.throws(() => resolvePackAsset(pack, 'warning', { inputs: { absent: 55 } }), /Unknown pack input/);
});

test('play steps start together or follow named markers and stop with live events', () => {
  const pack = parsePack(sample, read);
  const scene = { origin: { x: 20, y: 60 }, impact: { x: 60, y: 90 } };
  const plan = planPackSequence(pack, 'storm', { scene, signals: [
    { name: 'impact', at: 420, data: { impact: { x: 155, y: 99 }, direction: 31, material: 'stone' } },
    { name: 'cancel', at: 450 },
  ] });
  assert.deepEqual(plan.instances.map(({ asset, at, end }) => [asset, at, end]), [
    ['warning', 0, 360], ['strike', 290, 450], ['thunder', 330, 450], ['residue', 420, 450],
  ]);
  assert.deepEqual(plan.markers.map(({ name, timeMs }) => [name, timeMs]), [['charged', 240], ['contact', 305]]);
  assert.equal(plan.trace.find(({ step }) => step === 'rumble').status, 'stopped');
  const stoppedEarly = planPackSequence(pack, 'storm', { scene, signals: [{ name: 'cancel', at: 200 }] });
  assert.deepEqual(stoppedEarly.instances.map(({ asset }) => asset), ['warning']);
  const stoppedBeforeOffset = planPackSequence(pack, 'storm', { scene, signals: [{ name: 'cancel', at: 256 }] });
  assert.deepEqual(stoppedBeforeOffset.instances.map(({ asset }) => asset), ['warning']);
  assert.throws(() => parsePack(sample.replace('after  = warning.charged', 'after  = rumble.contact'), read), /cycle/);
  assert.throws(() => parsePack(sample.replace('warning.charged', 'warning.missing'), read), /Unknown marker/);
});

test('surface pools filter takes and avoid repeating the last eligible sound', () => {
  const pack = parsePack(sample, read);
  const pool = pack.pools.get('impacts');
  const history = new Map();
  assert.equal(choosePackSound(pool, { material: 'glass', speed: 25, history }).name, 'rolling');
  assert.equal(choosePackSound(pool, { material: 'glass', speed: 195, history }).name, 'glass');
  assert.equal(choosePackSound(pool, { material: 'glass', speed: 195, history }).name, 'rolling');
  const plan = planPackSequence(pack, 'surface_echo', { soundHistory: history, signals: [
    { name: 'impact', at: 110, data: { material: 'glass', impactSpeed: 195 } },
    { name: 'impact', at: 390, data: { material: 'glass', impactSpeed: 195 } },
  ] });
  assert.deepEqual(plan.instances.map(({ take }) => take), ['glass', 'rolling']);
  assert.equal(sequenceAudioPlan(plan).events[0].pitchOffset, -2);
  assert.ok(mixPackSequence(plan, 8000).rms > 0.005);
});

test('global audio bus admission applies across separate sound instances', () => {
  const pack = parsePack(sample.replace('voiceLimit = 8', 'voiceLimit = 1'), read);
  const plan = planPackSequence(pack, 'surface_echo', { signals: [
    { name: 'impact', at: 110, data: { material: 'stone' } },
    { name: 'impact', at: 140, data: { material: 'stone' } },
  ] });
  const mixed = mixPackSequence(plan, 8000, new Map(), { includeStems: true });
  assert.equal(mixed.voices, 1);
  assert.ok(mixed.dropped >= 1);
  assert.ok(mixed.stems.has('thunder__crack'));
});

test('renaming an asset updates its pool, plays, and preset overrides without changing step labels', () => {
  const renamed = renamePackAsset(sample, 'thunder', 'low_roll');
  const pack = parsePack(renamed, read);
  assert.equal(pack.assets.has('thunder'), false);
  assert.equal(pack.pools.get('impacts').takes[0].asset, 'low_roll');
  assert.equal(pack.sequences.get('storm').plays.find(({ name }) => name === 'rumble').asset, 'low_roll');
  assert.equal(pack.presets.get('crystal').overrides.get('low_roll').inputs.intensity, 57);
  assert.throws(() => renamePackAsset(sample, 'thunder', 'strike'), /unique/);
});

test('serialized packs expose isolated assets and live sequences to engine callers', () => {
  const pack = parsePack(sample, read);
  const payload = JSON.parse(JSON.stringify(serializeRuntimePack(pack)));
  const isolated = planEngineEvent(payload, { asset: 'thunder', preset: 'crystal' });
  assert.equal(isolated.durationMs, 1150);
  assert.equal(isolated.events[0].gain, 0.57);
  assert.ok(isolated.events.every(({ visual }) => visual === 'none'));
  const planned = JSON.parse(planEngineJSON(JSON.stringify(payload), JSON.stringify({ sequence: 'storm', signals: [
    { name: 'impact', at: 370, data: { direction: 22, impact: { x: 203, y: 80 } } },
    { name: 'cancel', at: 440 },
  ] })));
  assert.ok(planned.markers.some(({ name }) => name === 'strike.contact'));
  assert.ok(planned.events.some(({ asset, timeMs }) => asset === 'residue' && timeMs === 370));
  assert.ok(planned.events.every(({ timeMs, durationMs }) => timeMs + durationMs <= 440));
});

test('image packs render repeatable source images and share a palette with timed effects', () => {
  assert.deepEqual(packDependencies(images), []);
  const pack = parsePack(images);
  const defaults = packImageRenderer(pack);
  const blue = packImageRenderer(pack, { preset: 'blue_ember' });
  const icon = blue('breath_icon');
  assert.deepEqual(icon.metadata.pivot, { x: 24, y: 24 });
  assert.deepEqual([...icon.pixels.slice(0, 4)], [0, 0, 0, 0]);
  assert.notDeepEqual(icon.pixels, defaults('breath_icon').pixels);
  assert.deepEqual(icon.pixels, packImageRenderer(pack, { preset: 'blue_ember' })('breath_icon').pixels);
  const noise = defaults('cinder_noise');
  for (let y = 0; y < noise.height; y++) {
    const start = y * noise.width * 4;
    assert.deepEqual(noise.pixels.subarray(start, start + 4), noise.pixels.subarray(start + (noise.width - 1) * 4, start + noise.width * 4));
  }
  assert.deepEqual(blue('cast_gauge').metadata.border, { left: 7, top: 6, right: 7, bottom: 6 });
  const cast = planPackSequence(pack, 'cast', { preset: 'blue_ember' });
  assert.ok(cast.instances[0].plan.events.some(({ name, color }) => name === 'jet' && color === '#73CBFF'));
  assert.equal(cast.instances[1].at, 200);
});

test('generated image dependencies follow renames and static images cannot play as cues', () => {
  const renamed = renamePackAsset(images, 'flame_mask', 'heat_texture');
  const pack = parsePack(renamed);
  assert.ok(pack.assets.get('breath_icon').image.layers.some(({ texture }) => texture === 'heat_texture'));
  assert.ok(pack.assets.get('breath').effect.cues.some(({ sprite }) => sprite === 'pack-sprites/heat_texture.sprite.json'));
  assert.throws(() => parsePack(images.replace('asset = breath', 'asset = breath_icon')), /cue-based asset/);
  assert.throws(() => parsePack(images.replace('texture = cinder_noise', 'texture = breath_icon')), /Unknown pack texture/);
  assert.throws(() => parsePack(images.replace('pack-sprites/flame_mask', 'pack-sprites/missing')), /Unknown generated image/);
  assert.throws(() => parsePack(images.replace('7,6,7,6', '7,8,7,8')), /nonempty center/);
});

test('standalone images and explicitly exported pack assets preserve dependencies across aliases', () => {
  const texture = `gspec 1
texture "falloff" {
  width = 9
  height = 9
  from = #FF0000
}
`;
  const owner = images.replace('preset "blue_ember"', 'export "breath" {\n  }\n  export "breath_icon" {\n  }\n  preset "blue_ember"');
  const consumer = `gspec 1
pack "combined" {
  asset "stencil" {
    path = "source/falloff.gspec"
    kind = texture
  }
  asset "icon" {
    path = "source/magic.gspec"
    source = "breath_icon"
  }
  asset "effect_alias" {
    path = "source/magic.gspec"
    source = "breath"
  }
}
`;
  const files = new Map([['source/falloff.gspec', texture], ['source/magic.gspec', owner]]);
  const read = (name) => files.get(name);
  const standalone = compileDocument(texture);
  assert.equal(packImageRenderer(standalone)('falloff').width, 9);
  const pack = parsePack(consumer, read);
  const render = packImageRenderer(pack);
  assert.equal(render('stencil').metadata.kind, 'texture');
  assert.equal(render('icon').metadata.name, 'icon');
  assert.deepEqual(render('icon').pixels, packImageRenderer(parsePack(owner))('breath_icon').pixels);
  assert.ok(pack.assets.get('effect_alias').effect.cues.some(({ sprite }) => sprite === 'pack-sprites/effect_alias/flame_mask.sprite.json'));
  assert.equal(render('effect_alias/flame_mask').metadata.width, 96);
  const original = consumer.replace('source = "breath_icon"', 'source = "flame_mask"');
  assert.throws(() => parsePack(original, read), (error) => /No exported asset/.test(error.message) && error.related[0].path === 'source/magic.gspec');

  const renamedOwner = renamePackAsset(owner, 'breath_icon', 'skill_icon');
  assert.ok(parsePack(renamedOwner).exports.has('skill_icon'));
  files.set('source/magic.gspec', renamedOwner);
  const updated = renamePackImports(consumer, 'source/magic.gspec', 'breath_icon', 'skill_icon');
  assert.equal(parsePack(updated, read).assets.get('icon').imported.name, 'skill_icon');
});

test('pack dependency walks report nested missing imports and locate cycles across files', () => {
  const file = (name, dependency) => `gspec 1\npack "${name}" {\n  asset "linked" {\n    path = "${dependency}"\n    source = "linked"\n  }\n}`;
  const top = file('top', 'a.gspec');
  const a = file('a', 'b.gspec');
  const b = file('b', 'a.gspec');
  assert.deepEqual(packDependencies(top, (path) => path === 'a.gspec' ? a : undefined), ['b.gspec']);
  const read = (path) => path === 'a.gspec' ? a : b;
  for (const fn of [packDependencies, parsePack]) assert.throws(() => fn(top, read), (error) =>
    /a\.gspec → b\.gspec → a\.gspec/.test(error.message) && error.line === 3 && error.related.some(({ path }) => path === 'b.gspec'));
});

test('formatting and adding a version preserve the legacy image and its comments', () => {
  const source = 'texture "water" {\r\n # keep comment\r\n width = 16 // source width\r\n\r\nheight = 8\r\n}\r\n';
  const formatted = formatPackSource(source);
  assert.equal(formatted, 'texture "water" {\r\n  # keep comment\r\n  width = 16 // source width\r\n\r\n  height = 8\r\n}\r\n');
  assert.match(packFieldHint(source, source.indexOf('height')), /width.*height.*mode/);
  const upgrade = packVersionPreview(formatted);
  assert.equal(upgrade.added, 'gspec 1');
  assert.deepEqual(packImageRenderer(parsePack(source))('water').pixels, packImageRenderer(parsePack(upgrade.source))('water').pixels);
  assert.equal(packVersionPreview(upgrade.source), null);
  assert.throws(() => parsePack(upgrade.source.replace('gspec 1', 'gspec 2')), /Unsupported pack language version/);
});

test('a shared palette exports ordered swatches, drives exact remaps, and themes a timed pack', async () => {
  const palette = await readFile(new URL('../examples/cinder_colors.gspec', import.meta.url), 'utf8');
  const foundry = await readFile(new URL('../examples/palette_foundry.gspec', import.meta.url), 'utf8');
  const read = (path) => path === 'examples/cinder_colors.gspec' ? palette : undefined;
  const pack = parsePack(foundry, read);
  const standalone = packImageRenderer(parsePack(palette))('cinder_colors');
  assert.deepEqual(standalone.metadata.swatches.map(({ name }) => name), ['ember', 'core', 'shadow', 'heat_1', 'heat_2', 'heat_3']);
  assert.equal(standalone.metadata.swatches[4].color, '#FF9B63');
  assert.deepEqual([...standalone.pixels.slice(0, 4)], [255, 120, 64, 255]);
  const image = packImageRenderer(pack, { preset: 'moonlight' })('emblem');
  const pixel = (x, y) => [...image.pixels.slice(4 * (y * image.width + x), 4 * (y * image.width + x + 1))];
  assert.deepEqual(pixel(20, 10), [113, 186, 252, 255]);
  assert.deepEqual(pixel(20, 30), [228, 247, 255, 255]);
  assert.deepEqual(packImageRenderer(pack, { preset: 'moonlight' })('theme').metadata.swatches[0], { name: 'ember', color: '#71BAFC' });
  const plan = planPackSequence(pack, 'activate', { preset: 'moonlight' });
  const event = plan.instances[0].plan.events[0];
  assert.equal(event.color, '#71BAFC');
  assert.equal(valueAt(event, 'color', 110), '#B8CFD5');
  assert.equal(valueAt(event, 'opacity', 420), 0);
  assert.equal(valueAt(event, 'bloom', 150), 9);
  assert.equal(plan.instances[1].plan.events[0].gain, 0.25);
  const note = resolvePackAsset(pack, 'note', { preset: 'moonlight' });
  assert.deepEqual(note.overridesApplied.volume, { base: 46, value: 25, source: 'asset preset' });
  assert.throws(() => packImageRenderer(pack, { inputs: { theme: { ember: '#FFFFFF' } } })('emblem'), /Palette is missing core/);
});

test('procedural textures support repeat axes, seed and size overrides, and periodic frames', async () => {
  const source = await readFile(new URL('../examples/prism_reef.gspec', import.meta.url), 'utf8');
  const pack = parsePack(source);
  const render = packImageRenderer(pack);
  const origin = render('caustics');
  const middle = render('caustics', 773);
  assert.notDeepEqual(middle.pixels, origin.pixels);
  assert.deepEqual(render('caustics', 2000).pixels, origin.pixels);
  const checkEdges = (image) => {
    const { width, height, pixels } = image;
    for (let y = 0; y < height; y++) {
      const start = y * width * 4;
      assert.deepEqual(pixels.slice(start, start + 4), pixels.slice(start + width * 4 - 4, start + width * 4));
    }
  };
  checkEdges(origin);
  checkEdges(middle);
  const override = { texture: { asset: 'caustics', width: 32, height: 18, seed: 0 } };
  const changed = packImageRenderer(pack, override)('caustics');
  assert.deepEqual([changed.width, changed.height], [32, 18]);
  assert.deepEqual(packImageRenderer(pack, override)('caustics').pixels, changed.pixels);
  assert.notDeepEqual(packImageRenderer(pack, { texture: { ...override.texture, seed: 53 } })('caustics').pixels, changed.pixels);
  assert.throws(() => packImageRenderer(pack, { texture: { asset: 'caustics', width: 0 } }), /Texture overrides/);
  const orb = render('orb');
  assert.notDeepEqual(render('orb', 450).pixels, orb.pixels);
  assert.deepEqual(render('orb', 1800).pixels, orb.pixels);
  assert.throws(() => parsePack(source.replace('scrollX = 1', 'scrollX = 0.5')), /whole cycles/);
  const packed = render('reef_data');
  assert.deepEqual([...packed.pixels.slice(0, 4)], [origin.pixels[0], origin.pixels[2], orb.pixels[0], 255]);
  const renamed = renamePackAsset(source, 'caustics', 'floodlight');
  assert.deepEqual(packImageRenderer(parsePack(renamed))('reef_data').pixels, packed.pixels);
  assert.throws(() => parsePack(source.replace('caustics.r', 'reef_data.b')), /Image dependencies form a cycle/);
});

test('pattern modes generate distinct texels and packed PNG keeps hidden color data', async () => {
  const source = (body) => 'texture "pattern" {\n  width = 19\n  height = 23\n' + body + '\n}';
  const samples = ['stripes', 'checker', 'dots', 'grid', 'ripples'].map((mode) =>
    packImageRenderer(parsePack(source('  mode = ' + mode)))('pattern').pixels.join(','));
  assert.equal(new Set(samples).size, samples.length);
  const nonRepeat = packImageRenderer(parsePack(source('  mode = noise\n  repeatX = false')))('pattern');
  assert.notDeepEqual(nonRepeat.pixels.slice(0, 4), nonRepeat.pixels.slice(72, 76));
  const png = await rgbaPNG(2, 1, Uint8Array.of(255, 14, 9, 0, 7, 58, 201, 1));
  const view = new DataView(png.buffer);
  const idatLength = view.getUint32(33);
  assert.deepEqual([...inflateSync(png.slice(41, 41 + idatLength))], [0, 255, 14, 9, 0, 7, 58, 201, 1]);
});

test('coverage masks combine geometry, morphology, height channels, and selective recoloring', async () => {
  const source = await readFile(new URL('../examples/furnace_seal.gspec', import.meta.url), 'utf8');
  const render = packImageRenderer(parsePack(source));
  const rgba = (image, x, y) => [...image.pixels.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];
  const stencil = render('crest');
  assert.equal(rgba(stencil, 64, 55)[3], 0);
  assert.equal(rgba(stencil, 64, 32)[3], 255);
  assert.ok(stencil.pixels.some((value, index) => index % 4 === 3 && value > 0 && value < 255));
  const expanded = packImageRenderer(parsePack(source.replace('feather = 2px', 'feather = 2px\n    expand = 4px')))('crest');
  const eroded = packImageRenderer(parsePack(source.replace('feather = 2px', 'expand = -4px')))('crest');
  const area = ({ pixels }) => pixels.reduce((sum, value, index) => sum + (index % 4 === 3 ? value : 0), 0);
  assert.ok(area(expanded) > area(stencil) && area(stencil) > area(eroded));
  const distance = render('crest_distance');
  assert.ok(rgba(distance, 64, 55)[0] < 128 && rgba(distance, 64, 32)[0] > 128);
  const normal = render('normal');
  const flow = render('heat_flow');
  assert.ok(normal.pixels.some((value, index) => index % 4 === 2 && value < 250));
  assert.ok(flow.pixels.some((value, index) => index % 4 === 0 && value !== 128));
  const sprite = render('seal');
  assert.equal(rgba(sprite, 1, 1)[3], 0);
  const pixel = (32 * sprite.width + 64) * 4 + 3;
  assert.equal(sprite.auxiliary.silhouette[pixel], sprite.pixels[pixel]);
  assert.ok(sprite.auxiliary.emission[pixel] > 0 && sprite.auxiliary.emission[pixel] < sprite.pixels[pixel]);
  const unchanged = packImageRenderer(parsePack(source.replace('hue = 12deg', 'hue = 0deg')))('seal');
  assert.ok(sprite.pixels.some((value, index) => index % 4 < 3 && value !== unchanged.pixels[index]));
  assert.deepEqual([...sprite.pixels.filter((_, index) => index % 4 === 3)], [...unchanged.pixels.filter((_, index) => index % 4 === 3)]);
  assert.throws(() => parsePack(source.replace('texture = crest', 'texture = ember_shards')), /ember_shards → ember_shards/);
  const renamed = renamePackAsset(source, 'crest', 'rim');
  assert.deepEqual(packImageRenderer(parsePack(renamed))('seal').pixels, sprite.pixels);
});

test('PNG layers, nested transforms, and trimmed atlases retain sprite geometry and anchors', async () => {
  const source = await readFile(new URL('../examples/relay_tokens.gspec', import.meta.url), 'utf8');
  const path = 'sprite-samples/relay_core.png';
  const pack = parsePack(source);
  assert.deepEqual([...packPNGReferences(pack)], [path]);
  assert.throws(() => packImageRenderer(pack)('relay_token'), /Could not read PNG layer/);
  const pngs = new Map([[path, { width: 2, height: 2, pixels: Uint8Array.of(245, 164, 32, 255, 20, 180, 240, 64, 20, 0, 0, 0, 50, 120, 15, 255) }]]);
  const render = packImageRenderer(pack, {}, pngs);
  const token = render('relay_token');
  const alert = packImageRenderer(pack, { preset: 'alert' }, pngs)('relay_token');
  assert.notDeepEqual(alert.pixels, token.pixels);
  assert.deepEqual(token.metadata.anchors.emitter, [32, 17]);
  assert.deepEqual(token.metadata.anchors, alert.metadata.anchors);
  const image = packImageRenderer(parsePack(renamePackAsset(source, 'relay_token', 'token')), {}, pngs);
  assert.deepEqual(image('token').pixels, token.pixels);
  assert.notDeepEqual(packImageRenderer(parsePack(source.replace('flipX = true', 'flipX = false')), {}, pngs)('relay_token').pixels, token.pixels);
  const { manifest, pages } = await buildSpriteAtlas(pack.atlases.get('relay_hud'), { image: render });
  const [online, remote, charge] = manifest.frames;
  assert.equal(remote.sharedWith, 'online');
  assert.deepEqual([remote.x, remote.y], [online.x, online.y]);
  assert.deepEqual(online.anchors.emitter, [32, 17]);
  assert.deepEqual([charge.sourceWidth, charge.sourceHeight], [64, 64]);
  assert.ok(charge.width < charge.sourceWidth && charge.offsetX > 0);
  const page = pages.find(({ file }) => file === online.file);
  const offset = (online.y * page.width + online.x) * 4;
  assert.deepEqual(page.pixels.slice(offset - 4, offset), page.pixels.slice(offset, offset + 4));
});
