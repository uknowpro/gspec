import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { parsePack } from '../runtime/pack.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(root, '.cache');
await mkdir(cache, { recursive: true });
const workspace = await mkdtemp(join(cache, 'render-quality-'));
const host = resolve(process.argv[2] ?? join(root, 'dist', 'desktop-host', process.platform === 'win32' ? 'gspec.exe' : 'gspec'));
const folder = join(workspace, 'examples');
await mkdir(folder);
const genres = [
  ['projectile_lab', 'shooter', { width: 320, height: 180, fps: 20, material: 'metal' }],
  ['platform_contacts', 'platform', { width: 96, height: 72, fps: 16 }],
  ['puzzle_chain', 'puzzle', { width: 720, height: 400, fps: 16 }],
  ['snowfall_environment', 'weather', { width: 560, height: 180, fps: 10 }],
  ['reservoir_loop', 'ambience', { channels: 'audio' }],
];
const milestones = [
  ['tide_katana', [0, 377, 582]], ['energy_arena', [0, 210, 980, 1550]], ['violet_enclosure', [0, 200, 1220, 2280]],
];
const sourceNames = [...genres.map(([name]) => name), 'guided_fireball', 'walkway_control', ...milestones.map(([name]) => name)];
await Promise.all(sourceNames.map(async (name) =>
  writeFile(join(folder, name + '.gspec'), await readFile(join(root, 'examples', name + '.gspec')))));

const solid = 'gspec 1\npack "reference" {\n  sprite "badge" {\n    width = 32\n    height = 24\n' +
  '    layer "body" {\n      shape = rect\n      x = 8\n      y = 6\n      width = 16\n      height = 12\n      fill = #4F86B2\n    }\n' +
  '    layer "highlight" {\n      shape = rect\n      x = 13\n      y = 9\n      width = 6\n      height = 3\n      fill = #D5FFD9\n    }\n  }\n}\n';
const big = 'gspec 1\npack "capacity" {\n' + Array.from({ length: 24 }, (_, i) =>
  '  texture "layer_' + i + '" {\n    width = ' + (i < 6 ? 512 : 256) + '\n    height = 256\n    mode = noise\n    seed = ' + (i + 8) +
  '\n    from = #254863\n    to = #ABC7BA\n  }\n').join('') + '}\n';
const oversize = 'gspec 1\npack "oversize" {\n  texture "rotor" {\n    width = 512\n    height = 512\n    mode = angular\n' +
  '    loop = 2000ms\n    fps = 60\n    turns = 1\n    from = #28435A\n    to = #BDDECD\n  }\n}\n';
const missing = 'gspec 1\neffect missing_media {\n  timeline length=520ms\n  cue at=0ms audio=sample sample=audio/unavailable.wav\n}\n';
await Promise.all([
  writeFile(join(workspace, 'reference.gspec'), solid),
  writeFile(join(workspace, 'capacity.gspec'), big),
  writeFile(join(workspace, 'oversize.gspec'), oversize),
  writeFile(join(workspace, 'missing_media.gspec'), missing),
]);
const parseStart = performance.now();
assert.equal(parsePack(big).assets.size, 24);
const parseMs = performance.now() - parseStart;
const replay = { file: 'examples/guided_fireball.gspec', preset: 'swift', width: 264, height: 126, fps: 18, measure: true };
const jobs = [
  ...genres.map(([name, outputDir, values]) => ({ file: 'examples/' + name + '.gspec', measure: true, outputDir, ...values })),
  { file: 'capacity.gspec', bundle: true, outputDir: 'capacity' },
  { file: 'oversize.gspec', asset: 'rotor' },
  { file: 'missing_media.gspec', channels: 'audio', operation: 'fmt', writeSource: true },
  { ...replay, outputDir: 'repeat-first' },
  { ...replay, outputDir: 'repeat-second' },
  { file: 'examples/walkway_control.gspec', gameKit: 'walkway', measure: true, outputDir: 'engine' },
  { file: 'reference.gspec', asset: 'badge', outputDir: 'reference' },
  ...milestones.map(([name, times]) => ({ file: 'examples/' + name + '.gspec', mode: 'frames', channels: 'visual',
    width: 192, height: 108, frameTimesMs: times, measure: true, outputDir: 'milestones' })),
];
const plan = join(workspace, 'jobs.json');
await writeFile(plan, JSON.stringify({ project: '.', jobs }));

function run(args, exit = 0) {
  const result = spawnSync(host, args, { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 200_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, exit, result.stderr + result.stdout);
  assert.ok(result.stdout.trim(), result.stderr);
  return result.stdout.trim();
}

const buildStart = performance.now();
assert.match(run(['lint', '--project', workspace, 'reference.gspec']), /reference\.gspec: valid/);
assert.equal(JSON.parse(run(['inspect', '--project', workspace, 'reference.gspec'])).name, 'reference');
assert.match(run(['fmt', '--project', workspace, 'reference.gspec']), /pack "reference" \{/);
assert.equal(run(['export', '--dry-run', plan]).split('\n').length, jobs.length);
const output = run(['export', '--timeout', '180s', '--progress', plan], 1);
const report = output.split('\n').filter(Boolean).map((line) => JSON.parse(line));
const buildMs = performance.now() - buildStart;
assert.equal(report.length, jobs.length);
assert.deepEqual(report.filter(({ error }) => error).map(({ file }) => file), ['oversize.gspec', 'missing_media.gspec']);
assert.equal(await readFile(join(workspace, 'missing_media.gspec'), 'utf8'), missing);

function storedZip(bytes) {
  const files = new Map();
  let i = 0;
  while (bytes.readUInt32LE(i) === 0x04034b50) {
    const size = bytes.readUInt32LE(i + 18), length = bytes.readUInt16LE(i + 26), extra = bytes.readUInt16LE(i + 28);
    assert.equal(bytes.readUInt16LE(i + 8), 0);
    const name = bytes.subarray(i + 30, i + 30 + length).toString();
    const payload = i + 30 + length + extra;
    files.set(name, bytes.subarray(payload, payload + size));
    i = payload + size;
  }
  assert.equal(bytes.readUInt32LE(i), 0x02014b50);
  return files;
}

function rgba(bytes) {
  assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  assert.deepEqual([bytes[24], bytes[25], bytes[28]], [8, 6, 0]);
  const encoded = [];
  for (let i = 8; i < bytes.length;) {
    const length = bytes.readUInt32BE(i);
    if (bytes.toString('ascii', i + 4, i + 8) === 'IDAT') encoded.push(bytes.subarray(i + 8, i + length + 8));
    i += length + 12;
  }
  const samples = inflateSync(Buffer.concat(encoded));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = samples[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const current = y * stride + x;
      const left = x >= 4 ? pixels[current - 4] : 0;
      const up = y > 0 ? pixels[current - stride] : 0;
      const diagonal = x >= 4 && y > 0 ? pixels[current - stride - 4] : 0;
      const predicted = left + up - diagonal;
      const distances = [left, up, diagonal].map((value) => Math.abs(predicted - value));
      const paeth = [left, up, diagonal][distances.indexOf(Math.min(...distances))];
      const predictor = [0, left, up, Math.floor((left + up) / 2), paeth][filter];
      assert.notEqual(predictor, undefined);
      pixels[current] = (samples[y * (stride + 1) + 1 + x] + predictor) & 255;
    }
  }
  return { width, height, pixels, at: (x, y) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)] };
}

function wave(bytes) {
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  const chunks = new Map();
  for (let i = 12; i + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', i, i + 4), size = bytes.readUInt32LE(i + 4);
    chunks.set(type, bytes.subarray(i + 8, i + 8 + size));
    i += 8 + size + (size % 2);
  }
  const format = chunks.get('fmt ');
  assert.equal(format.readUInt32LE(4), 44100);
  return { samples: chunks.get('data').length / format.readUInt16LE(12), loop: chunks.get('smpl') };
}

const completed = new Map();
for (const row of report.filter(({ output }) => output)) {
  const filename = join(workspace, row.output);
  const verification = JSON.parse(run(['verify', filename]));
  const bytes = await readFile(filename);
  if (row.metrics) {
    assert.equal(row.metrics.outputBytes, bytes.length);
    assert.ok(row.metrics.estimatedBytes > 0);
    if (verification.frames) assert.ok(row.metrics.drawCalls >= verification.frames && row.metrics.maxFrameMs >= 0);
  }
  completed.set(row.job, { bytes, files: storedZip(bytes), verification });
}
const baselineFolder = join(root, 'test', 'fixtures', 'visual-baselines');
if (process.env.GSPEC_RECORD_BASELINES === '1') await mkdir(baselineFolder, { recursive: true });
for (const [index, [name, times]] of milestones.entries()) {
  const frames = [...completed.get(index + 13).files].filter(([file]) => file.endsWith('.png'));
  assert.equal(frames.length, times.length, name);
  for (const [file, pixels] of frames) {
    const path = join(baselineFolder, file);
    if (process.env.GSPEC_RECORD_BASELINES === '1') await writeFile(path, pixels);
    const expected = rgba(await readFile(path)), actual = rgba(pixels);
    assert.deepEqual([actual.width, actual.height], [expected.width, expected.height], file);
    let delta = 0;
    for (let i = 0; i < actual.pixels.length; i += 4) {
      const a = actual.pixels[i + 3], b = expected.pixels[i + 3];
      delta += Math.abs(a - b);
      for (let rgb = 0; rgb < 3; rgb++) delta += Math.abs(actual.pixels[i + rgb] * a - expected.pixels[i + rgb] * b) / 255;
    }
    assert.ok(delta / (actual.pixels.length * 255) < 0.018, 'Frame drift: ' + file);
  }
}
assert.deepEqual(completed.get(9).bytes, completed.get(10).bytes);
const rendered = completed.get(12).files;
const badge = rgba(rendered.get('badge.png'));
assert.deepEqual([badge.width, badge.height], [32, 24]);
assert.deepEqual(badge.at(7, 8), [0, 0, 0, 0]);
assert.deepEqual(badge.at(8, 8), [79, 134, 178, 255]);
assert.deepEqual(badge.at(15, 10), [213, 255, 217, 255]);
assert.equal(badge.pixels.filter((alpha, i) => i % 4 === 3 && alpha === 255).length, 192);
const wav = [...completed.get(5).files].find(([name]) => name.endsWith('.wav'));
assert.ok(wav);
const audio = wave(wav[1]);
assert.equal(audio.samples, 608580);
assert.ok(audio.loop && audio.loop.readUInt32LE(28) > 0);
const start = audio.loop.readUInt32LE(44), end = audio.loop.readUInt32LE(48);
assert.ok(end > start && end < audio.samples);
const kit = JSON.parse(completed.get(11).files.get('walkway.gamekit.json'));
const scan = kit.hitboxes.find(({ name }) => name === 'scan_attack');
const clip = JSON.parse(completed.get(11).files.get(scan.animation));
assert.equal(clip.markers.find(({ name }) => name === 'scan').timeMs, scan.timeMs);
assert.equal(scan.timeMs, 265);
for (const [i, [name, genre, dimensions]] of genres.entries()) {
  const output = completed.get(i + 1);
  if (dimensions.width) {
    const frameFile = [...output.files].find(([file]) => file.endsWith('.frames.json'));
    assert.ok(frameFile, name);
    const manifest = JSON.parse(frameFile[1]);
    assert.deepEqual([manifest.width, manifest.height], [dimensions.width, dimensions.height]);
    assert.ok(manifest.renderMetrics.nonempty > 0 && manifest.renderMetrics.nonempty <= manifest.frames.length);
    const fraction = manifest.renderMetrics.meanCoverage;
    if (genre === 'platform') assert.ok(fraction > .01 && fraction < .05);
    if (genre === 'puzzle') assert.ok(fraction > .04 && fraction < .16);
    if (genre === 'weather') assert.ok(fraction > .8 && manifest.renderMetrics.meanOpaque < .02);
  }
  const metrics = report[i].metrics;
  console.log(JSON.stringify({ genre, frames: output.verification.frames, ...metrics }));
}
const summary = { parseMs, buildMs, largePackBytes: completed.get(6).bytes.length, repeatBytes: completed.get(9).bytes.length,
  soundSamples: audio.samples, loopStart: start, loopEnd: end, handledFailures: 2,
  peakEstimatedBytes: Math.max(...report.map(({ metrics }) => metrics?.estimatedBytes ?? 0)),
  peakHeapBytes: Math.max(...report.map(({ metrics }) => metrics?.jsHeapBytes ?? 0)),
  maxFrameMs: Math.max(...report.map(({ metrics }) => metrics?.maxFrameMs ?? 0)),
  peakAudio: Math.max(...report.map(({ metrics }) => metrics?.truePeak ?? 0)) };
if (process.env.GSPEC_QUALITY_REPORT) {
  const target = resolve(process.env.GSPEC_QUALITY_REPORT);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify({ summary, jobs: report }, null, 2) + '\n');
}
console.log(JSON.stringify(summary));
