import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { auditRelease, releaseAssetNames, releaseVersion } from '../desktop/release-audit.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'gspec-release-audit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const assets = join(root, 'release');
  await Promise.all([mkdir(join(root, 'desktop')), mkdir(assets)]);
  const version = '0.7.2';
  const tag = 'v' + version;
  const names = releaseAssetNames(tag);
  await Promise.all([
    writeFile(join(root, 'VERSION'), version + '\r\n'),
    writeFile(join(root, 'desktop/package.json'), JSON.stringify({ version })),
    writeFile(join(root, 'desktop/package-lock.json'), JSON.stringify({ version, packages: { '': { version } } })),
    ...names.map((name) => writeFile(join(assets, name), name)),
  ]);
  return { root, assets, tag, names, manifest: join(assets, 'SHA256SUMS') };
}

test('release audit verifies five named packages and writes stable checksums', async (t) => {
  const { root, assets, tag, names, manifest } = await fixture(t);
  assert.equal(await releaseVersion(root), tag);
  const first = await auditRelease(assets, tag, { source: root, writeManifest: true });
  assert.equal(first.tag, tag);
  assert.deepEqual(first.assets.map(({ name }) => name), names);
  assert.deepEqual(await auditRelease(assets, tag, { source: root }), first);
  assert.equal((await readFile(manifest, 'utf8')).trim().split('\n').length, 5);
});

test('release audit catches an out-of-sync version, alien packages, and missing or empty targets', async (t) => {
  const { root, assets, tag, names } = await fixture(t);
  await assert.rejects(auditRelease(assets, 'v0.7.3', { source: root }), /does not match v0.7.2/);
  const linux = names.find((name) => name.endsWith('linux-x64.tar.gz'));
  await rm(join(assets, linux));
  await assert.rejects(auditRelease(assets, tag, { source: root }), /Missing release packages.*linux-x64/);
  await writeFile(join(assets, linux), '');
  await assert.rejects(auditRelease(assets, tag, { source: root }), /Empty or invalid release package/);
  await writeFile(join(assets, linux), linux);
  await writeFile(join(assets, 'unrelated.zip'), 'wrong');
  await assert.rejects(auditRelease(assets, tag, { source: root }), /Unexpected release packages.*unrelated\.zip/);
  await writeFile(join(root, 'desktop/package-lock.json'), JSON.stringify({ version: '0.7.2', packages: { '': { version: '0.6.1' } } }));
  await assert.rejects(releaseVersion(root), /root package version 0.6.1/);
});

test('release audit never replaces a wrong or duplicate manifest entry', async (t) => {
  const { root, assets, tag, names, manifest } = await fixture(t);
  await auditRelease(assets, tag, { source: root, writeManifest: true });
  const original = await readFile(manifest, 'utf8');
  await writeFile(manifest, original + original.split('\n')[0] + '\n');
  await assert.rejects(auditRelease(assets, tag, { source: root, writeManifest: true }), /Duplicate checksum entry/);
  await writeFile(manifest, original.split('\n').slice(1).join('\n'));
  await assert.rejects(auditRelease(assets, tag, { source: root }), /Missing checksum entries/);
  await writeFile(manifest, original + `${'0'.repeat(64)}  extra.tar.gz\n`);
  await assert.rejects(auditRelease(assets, tag, { source: root }), /Unexpected checksum entries/);
  await writeFile(manifest, original);
  await writeFile(join(assets, names.find((name) => name.endsWith('setup.exe'))), 'modified installer');
  await assert.rejects(auditRelease(assets, tag, { source: root, writeManifest: true }), /Checksum mismatch.*setup\.exe/);
  assert.equal(await readFile(manifest, 'utf8'), original);
});
