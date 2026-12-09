import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createGSpecAudioMixer } from '../integrations/web/audio-mixer.mjs';
import { buildCatalog, readZip, sharedAudioName } from '../integrations/web/build-catalog.mjs';
import { createGSpecWeb, createTintCache, drawGSpecFrameTransformed, levelURL, normalizeCatalog } from '../integrations/web/gspec-web.mjs';
import { createGSpecImageCache, loadGSpecAnimation } from '../runtime/web-pack-player.mjs';
import { exportLevelJobs, expandLevelJobs, levelManifest } from '../web/level-export.mjs';

const manifest = (duration = 100, extra = {}) => ({ version: 2, pivot: { x: 4, y: 4 },
  frames: [{ file: 'page.png', timeMs: 0, durationMs: duration / 2, x: 0, y: 0, width: 8, height: 8 },
    { file: 'page.png', timeMs: duration / 2, durationMs: duration / 2, x: 8, y: 0, width: 8, height: 8 }], ...extra });
const fakeAnimation = (url, extra) => ({ url, manifest: manifest(100, extra), duration: 100, images: new Map([['page.png', { url }]]),
  audioURL: undefined, closed: 0, close() { this.closed++; } });

function system(options = {}) {
  const loads = [];
  const gspec = createGSpecWeb({ base: 'https://game.test/fx/', visibility: null,
    catalog: { effects: { hit: 'hit.frames.json', boom: { frames: 'boom.frames.json', priority: 1 },
      fireball: { levels: { 1: 'fb1.json', 3: 'fb3.json', 5: 'fb5.json' } } } },
    load: async (url) => { loads.push(url); return fakeAnimation(url); }, ...options });
  return { gspec, loads };
}

test('effect instances and players are pooled across plays', async () => {
  const { gspec, loads } = system();
  await gspec.preload(['hit']);
  for (let wave = 0; wave < 50; wave++) {
    for (let index = 0; index < 20; index++) assert.ok(gspec.play('hit', { x: index }));
    gspec.update(16);
    gspec.update(120); // past the 100 ms clip: every instance finishes
  }
  const stats = gspec.stats();
  assert.equal(stats.active, 0);
  assert.equal(stats.started, 1000);
  assert.equal(stats.finished, 1000);
  assert.equal(stats.created, 20);
  assert.equal(stats.playersCreated, 20);
  assert.deepEqual(loads, ['https://game.test/fx/hit.frames.json']);
});

test('a recycled handle keeps a new id and stale ids stop nothing', async () => {
  const { gspec } = system();
  await gspec.preload(['hit']);
  const first = gspec.play('hit');
  const id = first.id;
  gspec.update(0);
  gspec.update(200);
  const second = gspec.play('hit');
  assert.equal(second, first, 'the record is reused');
  assert.notEqual(second.id, id);
  assert.equal(gspec.stop(id), false);
  assert.equal(gspec.isActive(second.id), true);
});

test('markers reach the instance that owns the pooled player', async () => {
  const { gspec } = system({ load: async (url) => fakeAnimation(url, { markers: [{ name: 'hit', timeMs: 40 }] }) });
  await gspec.preload(['hit']);
  const seen = [];
  const a = gspec.play('hit', { onMarker: (marker, handle) => seen.push([marker.name, handle.x]), x: 1 });
  gspec.update(0);
  gspec.update(50);
  gspec.update(100);
  assert.equal(a.active, false);
  gspec.play('hit', { onMarker: (marker, handle) => seen.push([marker.name, handle.x]), x: 2 });
  gspec.update(0);
  gspec.update(50);
  assert.deepEqual(seen, [['hit', 1], ['hit', 2]]);
});

test('the instance budget steals the oldest or lowest priority, or drops the new effect', async () => {
  const oldest = system({ maxInstances: 3 }).gspec;
  await oldest.preload();
  const ends = [];
  const [a, b] = [oldest.play('hit', { onEnd: (reason) => ends.push(['a', reason]) }), oldest.play('boom')];
  oldest.play('hit');
  const aId = a.id;
  assert.ok(oldest.play('hit'));
  assert.equal(oldest.isActive(aId), false);
  assert.deepEqual(ends, [['a', 'stolen']]);
  assert.equal(oldest.stats().active, 3);
  assert.equal(oldest.stats().stolen, 1);
  // A priority 0 play cannot steal the priority 1 boom, so the oldest priority 0 hit goes.
  assert.ok(oldest.play('hit'));
  assert.equal(b.active, true);

  const lowest = system({ maxInstances: 2, policy: 'lowest-priority' }).gspec;
  await lowest.preload();
  const boom = lowest.play('boom');
  const hit = lowest.play('hit');
  assert.ok(lowest.play('boom', { priority: 1 }));
  assert.equal(hit.active, false);
  assert.equal(boom.active, true);
  assert.equal(lowest.play('hit'), null, 'nothing below priority 0 to steal');
  assert.equal(lowest.stats().dropped, 1);

  const strict = system({ maxInstances: 1, policy: 'drop-new' }).gspec;
  await strict.preload();
  const kept = strict.play('hit');
  assert.equal(strict.play('boom', { priority: 9 }), null);
  assert.equal(kept.active, true);
  assert.throws(() => system({ policy: 'random' }));
});

test('per-effect caps and per-update start limits bound mass spawns', async () => {
  const { gspec } = system({ maxStartsPerUpdate: 5 });
  await gspec.preload();
  let started = 0;
  for (let index = 0; index < 20; index++) if (gspec.play('boom', { maxInstances: 3 })) started++;
  assert.equal(started, 5);
  assert.equal(gspec.stats().active, 3);
  gspec.update(16);
  assert.ok(gspec.play('hit'));
});

test('instances queued before their pages load start on the first update after loading', async () => {
  let finish;
  const gspec = createGSpecWeb({ base: 'https://game.test/', visibility: null, catalog: { effects: { slow: 'slow.json' } },
    load: () => new Promise((done) => { finish = () => done(fakeAnimation('slow')); }) });
  const handle = gspec.play('slow', { x: 3 });
  await Promise.resolve();
  gspec.update(16);
  assert.equal(gspec.stats().pending, 1);
  const calls = [];
  assert.equal(gspec.draw({ drawImage: (...args) => calls.push(args) }), 0);
  finish();
  await new Promise((done) => setTimeout(done, 0));
  gspec.update(16);
  assert.equal(handle.elapsed, 0);
  assert.equal(gspec.draw({ drawImage: (...args) => calls.push(args) }), 1);
  assert.equal(calls.length, 1);
});

test('levels resolve to the highest exported level at or below the request', async () => {
  const effects = normalizeCatalog({ effects: { fireball: { levels: { 5: 'c.json', 1: 'a.json', 3: 'b.json' } },
    spark: 'spark.json' } }, 'https://game.test/fx/');
  const fireball = effects.get('fireball');
  assert.deepEqual(fireball.levels.map(({ level }) => level), [1, 3, 5]);
  assert.equal(levelURL(fireball, 4), 'https://game.test/fx/b.json');
  assert.equal(levelURL(fireball, 9), 'https://game.test/fx/c.json');
  assert.equal(levelURL(fireball, 0), 'https://game.test/fx/a.json');
  assert.equal(levelURL(fireball), 'https://game.test/fx/a.json');
  assert.equal(levelURL(effects.get('spark'), 3), 'https://game.test/fx/spark.json');
  const { gspec, loads } = system();
  gspec.play('fireball', { level: 4 });
  await gspec.preload(['fireball'], { levels: [5] });
  assert.deepEqual(loads, ['https://game.test/fx/fb3.json', 'https://game.test/fx/fb5.json']);
  assert.deepEqual(gspec.levels('fireball'), [1, 3, 5]);
  assert.throws(() => gspec.play('missing'), /Unknown GSpec effect/);
});

test('single-atlas manifests and shared pages decode each image once', async () => {
  const atlasManifest = (frames) => ({ version: 2, pivot: { x: 2, y: 2 }, atlas: 'effects.png',
    frames: frames.map((x, index) => ({ timeMs: index * 10, durationMs: 10, x, y: 0, width: 4, height: 4 })) });
  const files = { 'https://game.test/fx/a.frames.json': atlasManifest([0, 4]), 'https://game.test/fx/b.frames.json': atlasManifest([8]) };
  const fetched = [];
  const fetcher = async (url) => {
    const key = String(url);
    fetched.push(key);
    return { ok: true, url: key, json: async () => structuredClone(files[key]), blob: async () => key };
  };
  let closed = 0;
  const decode = async (blob) => ({ blob, width: 16, height: 4, close() { closed++; } });
  const images = createGSpecImageCache({ fetcher, decode });
  const a = await loadGSpecAnimation('https://game.test/fx/a.frames.json', { fetcher, decode, images });
  const b = await loadGSpecAnimation('https://game.test/fx/b.frames.json', { fetcher, decode, images });
  assert.equal(a.manifest.frames[1].file, 'effects.png');
  assert.equal(a.images.get('effects.png'), b.images.get('effects.png'));
  assert.equal(fetched.filter((url) => url.endsWith('effects.png')).length, 1);
  a.close();
  await Promise.resolve();
  assert.equal(closed, 0);
  b.close();
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(closed, 1);
  assert.equal(images.size, 0);
  // Per-frame files keep working, and a bad atlas name is rejected.
  files['https://game.test/fx/c.frames.json'] = { ...atlasManifest([0]), atlas: '../x.png' };
  await assert.rejects(loadGSpecAnimation('https://game.test/fx/c.frames.json', { fetcher, decode }), /atlas path/);
});

function recorder() {
  const calls = [];
  const context = { globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '' };
  for (const name of ['save', 'restore', 'translate', 'rotate', 'scale', 'drawImage', 'fillRect']) {
    context[name] = (...args) => calls.push([name, ...args.map((value) => typeof value === 'object' ? value.label ?? 'canvas' : value)]);
  }
  return { calls, context };
}

test('transformed draws flip, scale, rotate, fade and tint around the pivot', () => {
  const animation = { manifest: manifest(), duration: 100, images: new Map([['page.png', { label: 'page' }]]) };
  const plain = recorder();
  drawGSpecFrameTransformed(plain.context, animation, 60, { x: 10, y: 20 });
  assert.deepEqual(plain.calls, [['drawImage', 'page', 8, 0, 8, 8, 6, 16, 8, 8]]);

  const moved = recorder();
  drawGSpecFrameTransformed(moved.context, animation, 0, { x: 10, y: 20, flipX: true, scale: 2, rotation: Math.PI / 2, alpha: .5, blend: 'lighter' },
    undefined, 100, 0);
  assert.deepEqual(moved.calls, [['save'], ['translate', 110, 20], ['rotate', Math.PI / 2], ['scale', -2, 2],
    ['drawImage', 'page', 0, 0, 8, 8, -4, -4, 8, 8], ['restore']]);
  assert.equal(moved.context.globalAlpha, .5);
  assert.equal(moved.context.globalCompositeOperation, 'lighter');

  const hidden = recorder();
  drawGSpecFrameTransformed(hidden.context, animation, 0, { alpha: 0 });
  assert.deepEqual(hidden.calls, []);

  const made = [];
  const tints = createTintCache({ limit: 2, createCanvas(width, height) {
    const canvas = recorder();
    made.push(canvas);
    return { width, height, label: 'tinted', getContext: () => canvas.context };
  } });
  const tinted = recorder();
  for (let index = 0; index < 3; index++) drawGSpecFrameTransformed(tinted.context, animation, 0, { tint: '#FF0000' }, tints);
  assert.equal(made.length, 1, 'the tinted frame is cached');
  assert.deepEqual(made[0].calls.map(([name]) => name), ['drawImage', 'fillRect', 'drawImage']);
  assert.equal(made[0].context.globalCompositeOperation, 'destination-in');
  assert.ok(tinted.calls.some((call) => call[0] === 'drawImage' && call[1] === 'tinted'));
  drawGSpecFrameTransformed(tinted.context, animation, 60, { tint: '#FF0000', tintMode: 'fill' }, tints);
  drawGSpecFrameTransformed(tinted.context, animation, 60, { tint: '#00FF00' }, tints);
  assert.equal(made.length, 3);
  assert.equal(made[1].context.globalCompositeOperation, 'source-atop');
  assert.equal(tints.size, 2, 'least recently used entries are evicted');
  assert.throws(() => drawGSpecFrameTransformed(recorder().context, animation, 0, { tint: '#FFFFFF' }), /tint cache/);
});

test('system draw honours layers and per-instance transforms', async () => {
  const { gspec } = system();
  await gspec.preload();
  gspec.play('hit', { x: 1, layer: 2 });
  gspec.play('boom', { x: 2, layer: -1, flipX: true });
  gspec.play('hit', { x: 3 });
  gspec.update(0);
  const { calls, context } = recorder();
  assert.equal(gspec.draw(context, { offsetX: 100 }), 3);
  // Transformed draws translate to the position and draw at the pivot offset (-4).
  const order = calls.filter((call) => call[0] === 'translate' || call[0] === 'drawImage' && call[6] > 0)
    .map((call) => call[0] === 'translate' ? call[1] : call[6]);
  assert.deepEqual(order, [102, 99, 97]);
});

function fakeAudio() {
  const sources = [];
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1 }, pan: { value: 0 } });
  const context = {
    currentTime: 0,
    destination: node(),
    createGain: node,
    createStereoPanner: node,
    createBufferSource() {
      const source = { ...node(), playbackRate: { value: 1 }, started: false, stopped: false,
        start(when, offset) { this.started = true; this.offset = offset; }, stop() { this.stopped = true; } };
      sources.push(source);
      return source;
    },
    decodeAudioData: async (data) => ({ duration: 1, data }),
  };
  return { context, sources };
}

test('the audio mixer caps voices globally and per sound and throttles retriggers', async () => {
  const { context, sources } = fakeAudio();
  let time = 0;
  const fetched = [];
  const mixer = createGSpecAudioMixer({ context, maxVoices: 3, maxPerSound: 2, minIntervalMs: 30, now: () => time,
    fetcher: async (url) => { fetched.push(url); return { ok: true, arrayBuffer: async () => url }; } });
  await mixer.preload(['hit.wav', 'boom.wav', 'zap.wav']);
  assert.equal(fetched.length, 3);
  mixer.play('hit.wav', false);
  mixer.play('hit.wav', false);
  assert.equal(mixer.stats().throttled, 1);
  time = 40;
  mixer.play('hit.wav', false);
  time = 80;
  mixer.play('hit.wav', false); // third hit steals the first hit voice
  assert.equal(sources[0].stopped, true);
  assert.equal(mixer.stats().voices, 2);
  time = 120;
  mixer.play('boom.wav', { priority: 1 });
  time = 160;
  mixer.play('zap.wav', false); // global cap: the oldest priority 0 voice (second hit) goes
  assert.equal(sources[1].stopped, true);
  assert.equal(sources[2].stopped, false);
  assert.equal(mixer.stats().voices, 3);
  time = 200;
  const stopZap = mixer.play('zap.wav', { priority: -1 });
  assert.equal(mixer.stats().dropped, 1, 'a lower-priority sound cannot steal');
  stopZap();
  mixer.limit('boom.wav', { minIntervalMs: 0, maxPerSound: 1 });
  const stopBoom = mixer.play('boom.wav', { priority: 1 });
  assert.equal(sources[3].stopped, true, 'per-sound override replaces the earlier boom');
  stopBoom();
  stopBoom();
  assert.equal(mixer.stats().voices, 2);
  sources[4].onended?.();
  mixer.stopAll();
  assert.equal(mixer.stats().voices, 0);
  assert.equal(mixer.stats().stolen, 3);
});

test('sounds started before decoding begin late at the elapsed offset', async () => {
  const { context, sources } = fakeAudio();
  let time = 0;
  let resolve;
  const mixer = createGSpecAudioMixer({ context, now: () => time,
    fetcher: async () => ({ ok: true, arrayBuffer: () => new Promise((done) => { resolve = done; }) }) });
  mixer.play('late.wav', false);
  const cancelled = mixer.play('late.wav', { loop: true });
  assert.equal(mixer.stats().throttled, 1);
  cancelled();
  time = 250;
  await new Promise((done) => setTimeout(done, 0));
  resolve('bytes');
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(sources.length, 1);
  assert.equal(sources[0].offset, .25);
});

test('effects route their sound through the mixer with their priority', async () => {
  const played = [];
  const audio = { play: (url, options) => { played.push([url, options.priority]); return () => played.push(['stop', url]); } };
  const gspec = createGSpecWeb({ base: 'https://game.test/', visibility: null, audio, catalog: { effects: { hit: { frames: 'a.json', priority: 4 } } },
    load: async (url) => ({ ...fakeAnimation(url), audioURL: 'https://game.test/hit.wav' }) });
  await gspec.loadCatalog({ effects: { more: 'b.json' } });
  assert.deepEqual(gspec.effects(), ['hit', 'more']);
  await gspec.preload(['hit']);
  const handle = gspec.play('hit');
  handle.stop();
  assert.deepEqual(played, [['https://game.test/hit.wav', 4], ['stop', 'https://game.test/hit.wav']]);
});

test('level jobs expand into per-level exports and a relative manifest', async () => {
  const jobs = expandLevelJobs({ file: 'fx/fireball.gspec', fps: 30, inputs: { tint: '#FF0000' }, outputDir: 'web', levels: [1, 3,
    { level: 5, preset: 'max' }, { level: 7, inputs: { tint: '#00FF00' } }] });
  assert.deepEqual(jobs.map(({ level, job }) => [level, job.outputDir, job.inputs, job.preset]), [
    [1, 'web/level-1', { tint: '#FF0000', level: 1 }, undefined],
    [3, 'web/level-3', { tint: '#FF0000', level: 3 }, undefined],
    [5, 'web/level-5', { tint: '#FF0000' }, 'max'],
    [7, 'web/level-7', { tint: '#00FF00', level: 7 }, undefined]]);
  assert.equal(jobs[0].job.levels, undefined);
  assert.equal(jobs[0].job.fps, 30);
  assert.equal(expandLevelJobs({ levels: [2], levelInput: 'rank' })[0].job.inputs.rank, 2);
  assert.equal(expandLevelJobs({ levels: [2] })[0].job.outputDir, 'levels/level-2');
  assert.throws(() => expandLevelJobs({ levels: [] }), /levels/);
  assert.throws(() => expandLevelJobs({ levels: [1, 1] }), /twice/);
  assert.throws(() => expandLevelJobs({ levels: [1.5] }), /integers/);
  assert.throws(() => expandLevelJobs({ levels: [1], resolutions: [] }), /resolutions/);
  assert.throws(() => expandLevelJobs({ levels: [{ level: 1, width: 4 }] }), /Unsupported/);
  assert.throws(() => expandLevelJobs({ levels: [1], outputDir: '../x' }), /folder/);

  assert.deepEqual(levelManifest({ effect: 'fireball', source: 'fx/fireball.gspec', manifestPath: 'gspec-output/web/fireball.levels.json',
    levels: [{ level: 3, output: 'gspec-output/web/level-3/fireball.zip' }, { level: 1, output: 'gspec-output/web/level-1/fireball--0123.zip' }] }).levels,
  [{ level: 1, archive: 'level-1/fireball--0123.zip' }, { level: 3, archive: 'level-3/fireball.zip' }]);

  const saved = [];
  const result = await exportLevelJobs({ file: 'fx/fireball.gspec', levels: [1, 2] }, {
    exportOne: async (job) => ({ output: `gspec-output/${job.outputDir}/fireball.zip` }),
    effectName: () => 'fireball', outputPath: (name) => 'gspec-output/' + name,
    save: async (name, bytes) => saved.push([name, JSON.parse(new TextDecoder().decode(bytes))]) });
  assert.equal(result.output, 'gspec-output/levels/fireball.levels.json');
  assert.deepEqual(result.out.map(({ level }) => level), [1, 2]);
  assert.equal(saved[0][0], 'levels/fireball.levels.json');
  assert.deepEqual(saved[0][1].levels, [{ level: 1, archive: 'level-1/fireball.zip' }, { level: 2, archive: 'level-2/fireball.zip' }]);
  const failed = await exportLevelJobs({ file: 'a.gspec', levels: [1, 2] }, { exportOne: async () => ({ error: 'boom' }),
    effectName: () => 'a', save: async () => assert.fail('no manifest after a failure') });
  assert.match(failed.error, /Level 1: boom/);
});

// A stored (uncompressed) ZIP writer, enough for build-catalog fixtures.
function storedZip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(nameBytes.length, 28);
    header.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data);
    central.push(header, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

test('build-catalog extracts archives and level manifests into a web catalog', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gspec-web-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const frames = (page) => JSON.stringify({ ...manifest(), atlas: page, frames: manifest().frames.map(({ file, ...frame }) => frame), audio: 'fx.wav' });
  const archive = (page) => storedZip({ 'fx.frames.json': frames(page), [page]: 'png', 'fx.wav': 'wav', 'fx.vfx.json': '{}' });
  await writeFile(join(folder, 'spark--0123456789abcdef0123.zip'), storedZip({ 'spark.frames.json': JSON.stringify(manifest()), 'page.png': 'png' }));
  for (const level of [1, 2]) {
    await (await import('node:fs/promises')).mkdir(join(folder, `level-${level}`));
    await writeFile(join(folder, `level-${level}`, 'fx.zip'), archive(`fx-${level}.png`));
  }
  await writeFile(join(folder, 'fx.levels.json'), JSON.stringify({ version: 1, kind: 'gspec-levels', effect: 'fx', input: 'level',
    levels: [{ level: 1, archive: 'level-1/fx.zip' }, { level: 2, archive: 'level-2/fx.zip' }] }));
  assert.equal(readZip(await readFile(join(folder, 'level-1', 'fx.zip'))).size, 4);
  const output = join(folder, 'public');
  await writeFile(join(folder, 'existing.json'), '');
  const catalog = await buildCatalog({ output, inputs: [join(folder, 'spark--0123456789abcdef0123.zip'), join(folder, 'fx.levels.json')], runtime: true });
  assert.deepEqual(catalog.effects, { spark: { frames: 'spark/spark.frames.json' },
    fx: { levels: { 1: 'fx/level-1/fx.frames.json', 2: 'fx/level-2/fx.frames.json' } } });
  assert.equal(await readFile(join(output, 'fx', 'level-2', 'fx-2.png'), 'utf8'), 'png');
  // Both levels have the same sound: it is stored once, in the effect folder, by content hash.
  const shared = sharedAudioName('fx.wav', Buffer.from('wav'));
  assert.match(shared, /^fx-[0-9a-f]{12}\.wav$/);
  assert.equal(await readFile(join(output, 'fx', shared), 'utf8'), 'wav');
  for (const level of [1, 2]) {
    assert.equal(JSON.parse(await readFile(join(output, 'fx', `level-${level}`, 'fx.frames.json'), 'utf8')).audio, '../' + shared);
    await assert.rejects(readFile(join(output, 'fx', `level-${level}`, 'fx.wav')));
  }
  assert.match(catalog.gspec.version, /^\d+\.\d+\.\d+$/);
  assert.match(catalog.gspec.commit, /^[0-9a-f]{40}$/);
  const runtimeFile = await readFile(join(output, 'gspec-web.mjs'), 'utf8');
  assert.ok(runtimeFile.startsWith(`// GSpec web runtime ${catalog.gspec.version} (commit ${catalog.gspec.commit}`));
  assert.match(runtimeFile, /createGSpecWeb/);
  assert.match(await readFile(join(output, 'web-pack-player.mjs'), 'utf8'), /export async function loadGSpecAnimation/);
  // A later run merges into the catalog instead of replacing it.
  await writeFile(join(folder, 'extra.zip'), storedZip({ 'extra.frames.json': JSON.stringify(manifest()), 'page.png': 'png' }));
  const merged = await buildCatalog({ output, inputs: [join(folder, 'extra.zip')] });
  assert.deepEqual(Object.keys(merged.effects).sort(), ['extra', 'fx', 'spark']);
  await writeFile(join(folder, 'bad.zip'), storedZip({ 'bad.frames.json': JSON.stringify({ ...manifest(), frames: [{ ...manifest().frames[0], file: '../x.png' }] }) }));
  await assert.rejects(buildCatalog({ output, inputs: [join(folder, 'bad.zip')] }), /Unexpected file reference/);
});

test('startAt and offsetMs start an effect part-way and skip markers before the start', async () => {
  let now = 1000;
  const { gspec } = system({ clock: () => now, load: async (url) => fakeAnimation(url, { markers: [{ name: 'early', timeMs: 20 }, { name: 'late', timeMs: 70 }] }) });
  await gspec.preload(['hit']);
  const seen = [];
  const onMarker = (marker, handle) => seen.push([handle.x, marker.name]);
  const offset = gspec.play('hit', { x: 1, offsetMs: 40, onMarker });
  assert.equal(offset.elapsed, 40);
  // An event that happened 60 ms ago in the game's clock.
  const late = gspec.play('hit', { x: 2, startAt: now - 60, onMarker });
  // An event shown behind a 50 ms interpolation delay: it waits, then starts at zero.
  const future = gspec.play('hit', { x: 3, startAt: now + 50, onMarker });
  gspec.update(0);
  assert.equal(late.elapsed, 60);
  assert.equal(gspec.draw({ drawImage() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, set globalAlpha(v) {}, get globalAlpha() { return 1; } }), 2,
    'the future effect is not drawn yet');
  now += 50;
  gspec.update(50);
  assert.equal(future.elapsed, 0);
  now += 30;
  gspec.update(30);
  assert.deepEqual(seen, [[1, 'late'], [2, 'late'], [3, 'early']]);
  // A start past the end finishes the effect without drawing or a sound.
  assert.equal(gspec.play('hit', { offsetMs: 500 }), null);
  const tooLate = gspec.play('hit', { startAt: now - 500 });
  gspec.update(0);
  assert.equal(tooLate.active, false);
  assert.equal(gspec.stats().skipped, 2);
  assert.throws(() => gspec.play('hit', { offsetMs: -1 }), /offsetMs/);
  assert.throws(() => gspec.play('hit', { startAt: 'soon' }), /startAt/);
});

test('effects played in a hidden page are skipped, dropped or kept', async () => {
  let now = 0;
  const page = { hidden: true, addEventListener() {}, removeEventListener() {} };
  const make = (hidden) => system({ clock: () => now, visibility: page, hidden, maxHiddenInstances: 2 }).gspec;
  const skip = make('skip-late');
  await skip.preload(['hit']);
  for (let index = 0; index < 5; index++) skip.play('hit');
  assert.equal(skip.count, 2, 'the hidden budget holds');
  assert.equal(skip.stats().stolen, 3);
  now = 1000; // the tab comes back a second later: the 100 ms effects already ended
  page.hidden = false;
  skip.update(1000);
  assert.equal(skip.count, 0);
  assert.equal(skip.stats().skipped, 2);
  page.hidden = true;
  now = 2000;
  const recent = skip.play('hit');
  now = 2030;
  page.hidden = false;
  skip.update(30);
  assert.equal(recent.elapsed, 30, 'a recent effect shows only what is left');

  const drop = make('drop');
  await drop.preload(['hit']);
  page.hidden = true;
  assert.equal(drop.play('hit'), null);
  assert.equal(drop.stats().dropped, 1);

  const keep = make('keep');
  await keep.preload(['hit']);
  const kept = keep.play('hit');
  now = 5000;
  page.hidden = false;
  keep.update(16);
  assert.equal(kept.elapsed, 0, "kept effects start from the beginning");
  assert.throws(() => make('later'), /hidden must be/);
});

test('the audio mixer resumes on the first gesture and starts sounds at an offset', async () => {
  const { context, sources } = fakeAudio();
  let resumed = 0;
  context.state = 'suspended';
  context.resume = async () => { resumed++; context.state = 'running'; };
  const listeners = new Map();
  const target = { addEventListener: (type, listener) => listeners.set(type, listener), removeEventListener: (type) => listeners.delete(type) };
  const mixer = createGSpecAudioMixer({ context, unlockTarget: target, fetcher: async () => ({ ok: true, arrayBuffer: async () => 'x' }) });
  assert.deepEqual([...listeners.keys()].sort(), ['keydown', 'pointerdown', 'touchend']);
  listeners.get('keydown')();
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(resumed, 1);
  assert.equal(listeners.size, 0, 'listeners go once the context runs');
  await mixer.preload(['a.wav']);
  mixer.play('a.wav', { offset: .25 });
  assert.equal(sources[0].offset, .25);
  mixer.play('a.wav', { offset: 2 }); // past the one-second sound
  assert.equal(sources.length, 1);
  const quiet = new Map();
  createGSpecAudioMixer({ context, autoUnlock: false, unlockTarget: { addEventListener: (type) => quiet.set(type, true) } });
  assert.equal(quiet.size, 0);
});
