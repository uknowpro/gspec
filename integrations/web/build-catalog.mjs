#!/usr/bin/env node
// Builds a web game folder from GSpec export archives:
//
//   node integrations/web/build-catalog.mjs --output public/fx [--runtime] \
//     gspec-output/web-levels/leveled_fireball.levels.json gspec-output/spark.zip
//
// Each `.zip` contributes its frame manifests, pages and WAV. Each `.levels.json` (written by
// a batch job with "levels") contributes every level of one effect. The command merges entries
// into <output>/catalog.json, which `gspec.loadCatalog()` reads. With --runtime it also copies
// gspec-web.mjs, audio-mixer.mjs and web-pack-player.mjs so the game pins this GSpec version.
// The GSpec CLI does the same without a source checkout: `gspec web --output <folder> --runtime`,
// or a batch job with a "web" folder. Level sounds are stored once per content in the effect
// folder, and catalog.json and the runtime files record the GSpec version and commit.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const plainName = (name) => typeof name === 'string' && /^[\w.-]+$/.test(name) && name !== '.' && name !== '..';
const MAX_ENTRY = 256 << 20;

// Minimal ZIP reader for GSpec archives (stored and deflated entries).
export function readZip(buffer) {
  let end = -1;
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 65_557); at--) {
    if (buffer.readUInt32LE(at) === 0x06054b50) { end = at; break; }
  }
  if (end < 0) throw new Error('Not a ZIP archive.');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const entries = new Map();
  for (let index = 0; index < count; index++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('Corrupt ZIP directory.');
    const method = buffer.readUInt16LE(at + 10);
    const compressed = buffer.readUInt32LE(at + 20);
    const size = buffer.readUInt32LE(at + 24);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extra = buffer.readUInt16LE(at + 30);
    const comment = buffer.readUInt16LE(at + 32);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extra + comment;
    if (name.endsWith('/')) continue;
    if (size > MAX_ENTRY) throw new Error(`ZIP entry too large: ${name}`);
    entries.set(name, () => {
      if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error(`Corrupt ZIP entry: ${name}`);
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + compressed);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data, { maxOutputLength: size });
      throw new Error(`Unsupported ZIP compression in ${name}`);
    });
  }
  return entries;
}

const here = dirname(fileURLToPath(import.meta.url));

// The GSpec version of this checkout and, when git can tell, its commit.
export async function gspecStamp(root = join(here, '..', '..')) {
  const stamp = { version: (await readFile(join(root, 'VERSION'), 'utf8')).trim() };
  try {
    const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    stamp.commit = git('rev-parse', 'HEAD');
    stamp.modified = git('status', '--porcelain', '--untracked-files=no') !== '';
  } catch {}
  return stamp;
}

// The first line of each copied runtime file. `gspec web` writes the same line.
export function runtimeHeader(stamp) {
  const commit = stamp.commit ? ` (commit ${stamp.commit}${stamp.modified ? ', modified' : ''})` : '';
  return `// GSpec web runtime ${stamp.version}${commit}. Copied by GSpec; regenerate it rather than editing.\n`;
}

// "<stem>-<first 12 hex digits of SHA-256>.<ext>"
export function sharedAudioName(name, data) {
  const extension = extname(name);
  return `${basename(name, extension)}-${createHash('sha256').update(data).digest('hex').slice(0, 12)}${extension}`;
}

// Copies each frame manifest of an archive and the files it names into `folder`. With
// `sharedAudio`, sounds go to that folder under a content hash so equal level sounds share a file.
async function extractArchive(file, folder, sharedAudio) {
  const entries = readZip(await readFile(file));
  const manifests = [...entries.keys()].filter((name) => name.endsWith('.frames.json'));
  if (!manifests.length) throw new Error(`${file} has no .frames.json; export a visual job.`);
  await mkdir(folder, { recursive: true });
  const written = [];
  for (const name of manifests) {
    const directory = name.includes('/') ? name.slice(0, name.lastIndexOf('/') + 1) : '';
    const manifest = JSON.parse(entries.get(name)().toString('utf8'));
    const needed = new Set(manifest.frames?.map((frame) => frame.file ?? manifest.atlas));
    if (manifest.audio && !sharedAudio) needed.add(manifest.audio);
    const read = (item) => {
      if (!plainName(item)) throw new Error(`Unexpected file reference ${item} in ${name}`);
      const entry = entries.get(directory + item);
      if (!entry) throw new Error(`${file} is missing ${directory + item}`);
      return entry();
    };
    for (const item of needed) await writeFile(join(folder, item), read(item));
    let manifestBytes = entries.get(name)();
    if (manifest.audio && sharedAudio) {
      const data = read(manifest.audio);
      const shared = sharedAudioName(manifest.audio, data);
      await writeFile(join(sharedAudio, shared), data);
      manifestBytes = JSON.stringify({ ...manifest, audio: '../' + shared }, null, 2) + '\n';
    }
    await writeFile(join(folder, basename(name)), manifestBytes);
    written.push({ name: basename(name, '.frames.json'), file: join(folder, basename(name)) });
  }
  return written;
}

const webPath = (from, to) => relative(from, to).split('\\').join('/');

export async function buildCatalog({ output, inputs, runtime = false, log = () => {} }) {
  output = resolve(output);
  await mkdir(output, { recursive: true });
  const catalogFile = join(output, 'catalog.json');
  let catalog = { version: 1, kind: 'gspec-web-catalog', effects: {} };
  try {
    catalog = JSON.parse(await readFile(catalogFile, 'utf8'));
    catalog.effects ??= {};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  for (const input of inputs) {
    if (input.endsWith('.levels.json')) {
      const levels = JSON.parse(await readFile(input, 'utf8'));
      if (levels.kind !== 'gspec-levels' || !Array.isArray(levels.levels) || !plainName(levels.effect)) {
        throw new Error(`${input} is not a GSpec levels manifest.`);
      }
      const entry = { ...catalog.effects[levels.effect], levels: {} };
      delete entry.frames;
      // The effect folder belongs to this build: clear it so removed levels and old sounds go.
      const effectFolder = join(output, levels.effect);
      await rm(effectFolder, { recursive: true, force: true });
      await mkdir(effectFolder, { recursive: true });
      for (const { level, archive } of levels.levels) {
        const written = await extractArchive(resolve(dirname(input), archive), join(effectFolder, `level-${level}`), effectFolder);
        entry.levels[level] = webPath(output, written[0].file);
      }
      catalog.effects[levels.effect] = entry;
      log(`${levels.effect}: levels ${Object.keys(entry.levels).join(', ')}`);
    } else if (input.endsWith('.zip')) {
      const stem = basename(input, '.zip').replace(/--[0-9a-f]{20}$/, '');
      for (const { name, file } of await extractArchive(input, join(output, stem))) {
        const previous = catalog.effects[name];
        catalog.effects[name] = { ...(typeof previous === 'object' ? previous : {}), frames: webPath(output, file) };
        log(`${name}: ${catalog.effects[name].frames}`);
      }
    } else {
      throw new Error(`Expected .zip or .levels.json inputs: ${input}`);
    }
  }
  const stamp = await gspecStamp();
  catalog.gspec = stamp;
  await writeFile(catalogFile, JSON.stringify(catalog, null, 2) + '\n');
  if (runtime) {
    const header = runtimeHeader(stamp);
    const copy = async (from, name) => writeFile(join(output, name), header + await readFile(from, 'utf8'));
    await copy(join(here, 'gspec-web.mjs'), 'gspec-web.mjs');
    await copy(join(here, 'audio-mixer.mjs'), 'audio-mixer.mjs');
    await copy(join(here, '..', '..', 'runtime', 'web-pack-player.mjs'), 'web-pack-player.mjs');
    log('runtime: gspec-web.mjs, audio-mixer.mjs, web-pack-player.mjs');
  }
  return catalog;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--output');
  const output = at >= 0 ? args[at + 1] : undefined;
  const runtime = args.includes('--runtime');
  const inputs = args.filter((arg, index) => !arg.startsWith('--') && (at < 0 || index !== at + 1));
  if (!output || !inputs.length) {
    console.error('usage: node integrations/web/build-catalog.mjs --output <folder> [--runtime] <archive.zip|effect.levels.json>...');
    process.exit(2);
  }
  buildCatalog({ output, inputs, runtime, log: (line) => console.log(line) }).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
