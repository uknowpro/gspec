import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(process.argv[2] ?? join(root, 'release'));
const binary = resolve(process.argv[3] ?? join(root, 'dist', 'desktop-host', process.platform === 'win32' ? 'gspec.exe' : 'gspec'));
const version = (await readFile(join(root, 'VERSION'), 'utf8')).trim();
const label = process.env.PACKAGE_LABEL ?? 'v' + version;
assert.match(label, /^v\d+\.\d+\.\d+(?:-check-\d+)?$/);
const packs = ['fire_breath_collection', 'blizzard_front_kit', 'ballistics_range_pack',
  'platform_contacts_pack', 'puzzle_board_pack', 'shifting_weather_pack', 'prop_interaction_pack'];
const cache = join(root, '.cache');
await mkdir(cache, { recursive: true });
const staging = await mkdtemp(join(cache, 'sample-release-'));
await mkdir(join(staging, 'examples'));
await mkdir(output, { recursive: true });
await Promise.all(packs.map((name) => copyFile(join(root, 'examples', name + '.gspec'), join(staging, 'examples', name + '.gspec'))));

function gspec(args) {
  const result = spawnSync(binary, args, { encoding: 'utf8', windowsHide: true, timeout: 540_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return result.stdout.trim();
}

const jobs = packs.map((name) => ({ file: 'examples/' + name + '.gspec', bundle: true, profile: 'samples',
  ...(name === 'fire_breath_collection' && { preset: 'showcase' }),
  ...(name === 'blizzard_front_kit' && { preset: 'whiteout' }),
  ...(name === 'shifting_weather_pack' && { preset: 'rain_shift' }) }));
const plan = join(staging, 'samples.json');
await writeFile(plan, JSON.stringify({ project: '.', profiles: { samples: { width: 320, height: 180, fps: 20, includeSources: true } }, jobs }));
const results = gspec(['export', '--timeout', '8m', plan]).split('\n').map((line) => JSON.parse(line));
assert.equal(results.length, packs.length);
const archives = results.map(({ output, error }) => {
  assert.ok(!error && output, error);
  const source = join(staging, output);
  const checked = JSON.parse(gspec(['verify', source]));
  assert.ok(checked.files > 8 && checked.frames > 0);
  console.log(output, checked.files, checked.frames);
  return source;
});
const target = join(output, 'gspec-samples-' + label + '.zip');
const bundle = JSON.parse(gspec(['builds', 'bundle', '--output', target, ...archives]));
assert.equal(bundle.archives, packs.length);
assert.deepEqual(JSON.parse(gspec(['verify', target])), bundle);
const restored = join(staging, 'restored');
await mkdir(restored);
gspec(['builds', 'unpack', '--into', restored, target]);
for (const source of archives) {
  assert.deepEqual(JSON.parse(gspec(['verify', join(restored, basename(source))])), JSON.parse(gspec(['verify', source])));
}
console.log(JSON.stringify(bundle));
