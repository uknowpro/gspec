import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function releaseVersion(source = root) {
  const [version, desktop, lock] = await Promise.all([
    readFile(join(source, 'VERSION'), 'utf8'),
    readFile(join(source, 'desktop/package.json'), 'utf8').then(JSON.parse),
    readFile(join(source, 'desktop/package-lock.json'), 'utf8').then(JSON.parse),
  ]);
  const value = version.trim();
  const tag = 'v' + value;
  if (!/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(tag)) throw new Error('VERSION must be a stable version.');
  for (const [file, actual] of [
    ['desktop/package.json', desktop.version],
    ['desktop/package-lock.json', lock.version],
    ['desktop/package-lock.json root package', lock.packages?.['']?.version],
  ]) {
    if (actual !== value) throw new Error(`${file} version ${actual} does not match VERSION ${value}.`);
  }
  return tag;
}

export function releaseAssetNames(tag) {
  return [
    `gspec-desktop-${tag}-linux-x64.deb`,
    `gspec-desktop-${tag}-windows-x64-setup.exe`,
    `gspec-samples-${tag}.zip`,
    `gspec-${tag}-linux-x64.tar.gz`,
    `gspec-${tag}-windows-x64.zip`,
  ];
}

async function fileDigest(path) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}

function checksumEntries(text) {
  const entries = new Map();
  for (const line of text.trimEnd().split(/\r?\n/)) {
    const match = /^([a-f0-9]{64}) {2}(\S+)$/.exec(line);
    if (!match) throw new Error('Malformed SHA256SUMS entry.');
    const [, digest, name] = match;
    if (entries.has(name)) throw new Error(`Duplicate checksum entry: ${name}.`);
    entries.set(name, digest);
  }
  return entries;
}

export async function auditRelease(directory, tag, { source = root, writeManifest = false } = {}) {
  const expectedTag = await releaseVersion(source);
  if (tag !== expectedTag) throw new Error(`Release tag ${tag} does not match ${expectedTag}.`);
  const expected = releaseAssetNames(tag);
  const files = await readdir(directory);
  const missing = expected.filter((name) => !files.includes(name));
  if (missing.length) throw new Error(`Missing release packages: ${missing.join(', ')}.`);
  const extra = files.filter((name) => /\.(?:zip|tar\.gz|deb|exe)$/i.test(name) && !expected.includes(name));
  if (extra.length) throw new Error(`Unexpected release packages: ${extra.join(', ')}.`);

  const assets = [];
  for (const name of expected) {
    const path = join(directory, name);
    const stat = await lstat(path);
    if (!stat.isFile() || !stat.size) throw new Error(`Empty or invalid release package: ${name}.`);
    assets.push({ name, size: stat.size, sha256: await fileDigest(path) });
  }
  const path = join(directory, 'SHA256SUMS');
  if (writeManifest && !files.includes('SHA256SUMS')) {
    const manifest = assets.map(({ name, sha256 }) => `${sha256}  ${name}\n`).join('');
    await writeFile(path, manifest, { flag: 'wx' });
  }
  const entries = checksumEntries(await readFile(path, 'utf8'));
  const unlisted = assets.filter(({ name }) => !entries.has(name)).map(({ name }) => name);
  if (unlisted.length) throw new Error(`Missing checksum entries: ${unlisted.join(', ')}.`);
  const alsoListed = [...entries.keys()].filter((name) => !expected.includes(name));
  if (alsoListed.length) throw new Error(`Unexpected checksum entries: ${alsoListed.join(', ')}.`);
  for (const { name, sha256 } of assets) {
    if (entries.get(name) !== sha256) throw new Error(`Checksum mismatch: ${name}.`);
  }
  return { tag, assets };
}

function assetCompatibility(name) {
  if (name.includes('-setup.exe')) return { platform: 'Windows x64', installation: 'Per-user installer', features: ['Desktop', 'In-app updates'] };
  if (name.endsWith('.deb')) return { platform: 'Ubuntu 24.04 x64', installation: 'Debian package', features: ['Desktop', 'System launcher'] };
  if (name.includes('-samples-')) return { platform: 'Any', installation: 'Extract to a project', features: ['Source samples', 'Rendered packs'] };
  return { platform: name.endsWith('.zip') ? 'Windows x64' : 'Linux x64', installation: 'Extract and run',
    features: ['Local editor in a browser', 'CLI export'] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [directory, tag, option, ...rest] = process.argv.slice(2);
  try {
    if (!directory || !tag || rest.length || (option !== undefined && option !== '--write')) {
      throw new Error('Usage: node desktop/release-audit.mjs <directory> <tag> [--write]');
    }
    const audited = await auditRelease(directory, tag, { writeManifest: option === '--write' });
    if (option === '--write') await writeFile(join(directory, 'release-assets.json'), JSON.stringify({
      tag, commit: process.env.GITHUB_SHA, state: 'verified', assets: audited.assets.map((asset) => ({ ...asset, ...assetCompatibility(asset.name) })),
      verification: ['quality-Windows.json', 'quality-Linux.json'],
    }, null, 2) + '\n');
    console.log(JSON.stringify(audited));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
