import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import updates from '../desktop/updates.cjs';
import session from '../desktop/session.cjs';
import preferences from '../desktop/update-preferences.cjs';
import windowsInstall from '../desktop/windows-update-install.cjs';
import cleanup from '../desktop/windows-update-cleanup.cjs';

const tag = 'v0.6.0';
const name = `gspec-desktop-${tag}-windows-x64-setup.exe`;
const url = `https://github.com/uknowpro/gspec/releases/download/${tag}/${name}`;
const asset = { name, browser_download_url: url, state: 'uploaded', digest: `sha256:${'a'.repeat(64)}`, size: 500 };
const release = { tag_name: tag, draft: false, prerelease: false, assets: [asset] };
const mock = (value) => async () => Response.json(value);

test('desktop updates compare patch and minor numbers and never offer an older release', async () => {
  const { compareVersions, checkForWindowsUpdate } = updates;
  assert.equal(compareVersions('0.5.9', '0.5.10'), -1);
  assert.equal(compareVersions('v0.6.0', '0.5.99'), 1);
  assert.equal(compareVersions('v0.6.0', '0.6.0'), 0);
  assert.equal(await checkForWindowsUpdate('0.6.1', mock(release)), null);
  assert.equal(await checkForWindowsUpdate('0.6.0', mock(release)), null);

  const result = await checkForWindowsUpdate('0.5.99', async (endpoint, options) => {
    assert.equal(endpoint, 'https://api.github.com/repos/uknowpro/gspec/releases/latest');
    assert.equal(options.redirect, 'error');
    return Response.json(release);
  });
  assert.deepEqual(result, {
    tag, fileName: name, url, releasePage: `https://github.com/uknowpro/gspec/releases/tag/${tag}`,
    digest: 'a'.repeat(64), size: 500,
  });
});

test('desktop update checks require a stable release and a verified Windows installer entry', async () => {
  const { checkForWindowsUpdate } = updates;
  await assert.rejects(checkForWindowsUpdate('0.5.99', mock({ ...release, prerelease: true })), /stable/);
  await assert.rejects(checkForWindowsUpdate('0.5.99', mock({ ...release, tag_name: 'v0.6.0-rc.1' })), /stable/);
  await assert.rejects(checkForWindowsUpdate('0.5.99', async () => new Response(null, { status: 429 })), /429/);
  for (const changed of [
    { name: 'gspec-v0.6.0-windows-x64.zip' }, { state: 'new' },
    { browser_download_url: 'https://example.com/setup.exe' }, { digest: undefined }, { size: 2 ** 30 },
  ]) {
    await assert.rejects(checkForWindowsUpdate('0.5.99', mock({ ...release, assets: [{ ...asset, ...changed }] })), /unavailable/);
  }
});

test('release metadata can be checked offline and skips unsupported Windows architectures', async () => {
  assert.equal(updates.windowsRelease(release, '0.5.7').fileName, name);
  assert.equal(updates.windowsRelease(release, '0.5.7', 'arm64'), null);
  assert.equal(await updates.checkForWindowsUpdate('0.5.7', () => assert.fail('unexpected network request'), 'arm64'), null);
  await assert.rejects(updates.checkForWindowsUpdate('0.5.7', async () => new Response(null, { status: 503 })), { code: 'UPDATE_NETWORK' });
});

test('staging distinguishes transport errors from installer integrity failures', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gspec-update-classification-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = Buffer.from('fixture package');
  const update = { tag, fileName: name, url, digest: createHash('sha256').update(file).digest('hex'), size: file.length };
  await assert.rejects(updates.downloadInstaller(update, async () => { throw new TypeError('network down'); }, folder),
    { code: 'UPDATE_NETWORK' });
  await assert.rejects(updates.downloadInstaller(update, async () => new Response(Buffer.alloc(file.length)), folder),
    { code: 'UPDATE_VERIFICATION' });
  assert.deepEqual(await readdir(folder), []);
});

test('downloads accept only the release CDN and keep only complete, verified installers', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gspec-update-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = Buffer.from('GSpec test installer');
  const update = { tag, fileName: name, url, digest: createHash('sha256').update(file).digest('hex'), size: file.length };
  const cdn = 'https://release-assets.githubusercontent.com/release/fixture';
  const seen = [];
  const verified = await updates.downloadInstaller(update, async (address, options) => {
    seen.push(address);
    assert.equal(options.redirect, 'manual');
    return address === url ? Response.redirect(cdn) : new Response(file);
  }, folder);
  assert.deepEqual(seen, [url, cdn]);
  assert.deepEqual(await readFile(verified.path), file);
  await verified.cleanup();

  for (const address of ['http://release-assets.githubusercontent.com/a', 'https://example.com/setup.exe', 'https://github.com/other/release.exe']) {
    await assert.rejects(updates.downloadInstaller(update, async () => Response.redirect(address), folder), /unexpected/);
  }
  const bytes = (content) => async () => new Response(content);
  await assert.rejects(updates.downloadInstaller(update, bytes(file.subarray(0, -1)), folder), /checksum/);
  await assert.rejects(updates.downloadInstaller(update, bytes(Buffer.alloc(file.length)), folder), /checksum/);
  await assert.rejects(updates.downloadInstaller(update, bytes(Buffer.alloc(file.length + 1)), folder), /larger/);
  await assert.rejects(updates.downloadInstaller({ ...update, fileName: '../setup.exe' }, bytes(file), folder), /metadata/);
  assert.deepEqual(await readdir(folder), []);
});

test('background staging reuses a verified download, repairs corruption, and removes interrupted staging', async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'gspec-update-cache-'));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const file = Buffer.from('verified setup');
  const release = { tag, fileName: name, url, digest: createHash('sha256').update(file).digest('hex'), size: file.length };
  let downloads = 0;
  const request = async () => { downloads++; return new Response(file); };
  assert.equal(updates.savedRelease(release, '0.6.0'), null);
  assert.match(updates.savedRelease({ ...release, releasePage: 'https://example.com' }, '0.5.99').releasePage, /^https:\/\/github\.com\//);
  const cached = await updates.cacheInstaller(release, profile, undefined, request);
  assert.equal(await updates.cachedInstaller(release, profile), cached);
  assert.equal(await updates.cacheInstaller(release, profile, undefined, request), cached);
  assert.equal(downloads, 1);
  await writeFile(cached, Buffer.alloc(file.length));
  assert.equal(await updates.cachedInstaller(release, profile), null);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(updates.cacheInstaller(release, profile, stop.signal, request), { name: 'AbortError' });
  assert.deepEqual(await readdir(join(profile, 'updates')), [name]);
  await updates.cacheInstaller(release, profile, undefined, request);
  assert.deepEqual(await readFile(cached), file);
});

test('abandoned update staging can be pruned without touching a recently written installer or a user file', async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'gspec-interrupted-update-'));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const updatesDirectory = join(profile, 'updates');
  const stale = join(updatesDirectory, 'gspec-update-stale1');
  const active = join(updatesDirectory, 'gspec-update-fresh1');
  await Promise.all([mkdir(stale, { recursive: true }), mkdir(active, { recursive: true })]);
  await Promise.all([
    writeFile(join(stale, name), 'abandoned setup'),
    writeFile(join(stale, 'user-note.txt'), 'keep me'),
    writeFile(join(active, name), 'recent installer data'),
  ]);
  const old = new Date(Date.now() - 2 * 24 * 60 * 60_000);
  await Promise.all([utimes(stale, old, old), utimes(join(stale, name), old, old), utimes(active, old, old)]);
  await cleanup.pruneInstallerCache(profile, '0.5.7');
  assert.deepEqual(await readdir(stale), ['user-note.txt']);
  assert.deepEqual(await readdir(active), [name]);
});

test('the desktop restores projects from a shared profile and leaves prior editor settings intact', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'gspec-session-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const profile = join(folder, 'profile');
  const original = join(folder, 'first game');
  const current = join(folder, 'second game');
  await Promise.all([profile, original, current].map((directory) => mkdir(directory)));
  const settings = join(profile, 'editor-preferences.json');
  await writeFile(settings, '{"panels":{"inspector":300}}');
  assert.equal(session.restoreProject(profile), undefined);
  session.rememberProject(profile, original);
  assert.equal(session.restoreProject(profile), original);
  session.rememberProject(profile, current);
  assert.equal(session.restoreProject(profile), current);
  assert.equal(await readFile(settings, 'utf8'), '{"panels":{"inspector":300}}');
  await rm(current, { recursive: true });
  assert.equal(session.restoreProject(profile), undefined);
});

test('automatic checks observe the saved schedule and the user preference', async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'gspec-update-profile-'));
  t.after(() => rm(profile, { recursive: true, force: true }));
  const { readUpdatePreferences, saveUpdatePreferences, updateCheckDue } = preferences;
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const defaults = readUpdatePreferences(profile);
  assert.equal(updateCheckDue(defaults, now), true);
  assert.equal(saveUpdatePreferences(profile, { ...defaults, lastCheck: now }), true);
  const settings = readUpdatePreferences(profile);
  assert.equal(updateCheckDue(settings, now + day - 1), false);
  assert.equal(updateCheckDue(settings, now + day), true);
  assert.equal(updateCheckDue(settings, now - 1), true);
  assert.equal(updateCheckDue({ ...settings, autoCheck: false }, now + day), false);
});

test('a restart installs only a newer version in the existing installation and checks what Setup produced', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gspec install test '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const oldFolder = join(root, 'app-0.5.99');
  const newFolder = join(root, 'app-0.6.0');
  await mkdir(oldFolder);
  await writeFile(join(root, 'unins000.exe'), 'uninstaller fixture');
  const { windowsInstallRoot, installWindowsUpdate } = windowsInstall;
  assert.equal(await windowsInstallRoot(join(oldFolder, 'GSpec.exe'), '0.5.99'), root);
  assert.equal(await windowsInstallRoot(join(root, 'portable', 'GSpec.exe'), '0.5.99'), null);
  const old = join(oldFolder, 'GSpec.exe');
  const installer = join(root, 'installer.exe');
  await writeFile(old, 'prior version');
  await assert.rejects(installWindowsUpdate(root, installer, '0.6.0', tag), /newer/);
  await assert.rejects(installWindowsUpdate(root, installer, '0.5.99', tag, async () => {}), /expected GSpec executable/);
  const target = await installWindowsUpdate(root, installer, '0.5.99', tag, async (path, args) => {
    assert.equal(path, installer);
    assert.ok(args.includes(`/DIR=${root}`));
    assert.ok(args.includes('/NORESTART'));
    assert.ok(args.includes('/NOCLOSEAPPLICATIONS'));
    await mkdir(newFolder);
    await writeFile(join(newFolder, 'GSpec.exe'), 'new version');
  });
  assert.equal(target, join(newFolder, 'GSpec.exe'));
  assert.equal(await readFile(old, 'utf8'), 'prior version');
});

test('startup cleanup waits for the current installation receipt and removes only listed files from older versions', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'gspec-retention-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifest = 'gspec-install-files.json';
  const createVersion = async (version, files) => {
    const path = join(root, `app-${version}`);
    await mkdir(join(path, 'resources'), { recursive: true });
    await writeFile(join(path, 'GSpec.exe'), version);
    await writeFile(join(path, manifest), JSON.stringify({ version, files }));
    return path;
  };
  const workspace = join(root, 'game');
  await mkdir(workspace);
  await writeFile(join(workspace, 'project.gspec'), 'game work');
  const old = await createVersion('0.5.1', ['GSpec.exe', 'resources/app.asar', 'linked/project.gspec']);
  await writeFile(join(old, 'resources', 'app.asar'), 'old app');
  await writeFile(join(old, 'my_project.gspec'), 'user work');
  await symlink(workspace, join(old, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
  const invalid = await createVersion('0.5.0', ['GSpec.exe', '../game/project.gspec']);
  const untracked = join(root, 'app-0.5.2');
  await mkdir(untracked);
  await writeFile(join(untracked, 'GSpec.exe'), 'unverified file');
  const prior = await createVersion('0.5.3', ['GSpec.exe']);
  await writeFile(join(prior, 'gspec-install-verified'), '0.5.3');
  const running = await createVersion('0.5.4', ['GSpec.exe']);
  const future = await createVersion('0.5.5', ['GSpec.exe']);
  await cleanup.pruneInstalledVersions(root, '0.5.4');
  assert.equal(await readFile(join(prior, 'GSpec.exe'), 'utf8'), '0.5.3');
  await writeFile(join(running, 'gspec-install-verified'), '0.5.4');
  await cleanup.pruneInstalledVersions(root, '0.5.4');
  assert.deepEqual((await readdir(old)).sort(), ['linked', 'my_project.gspec']);
  assert.equal(await readFile(join(workspace, 'project.gspec'), 'utf8'), 'game work');
  for (const path of [invalid, untracked, running, future]) assert.ok(await readFile(join(path, 'GSpec.exe'), 'utf8'));
  for (const path of [manifest, 'GSpec.exe', 'gspec-install-verified']) {
    await assert.rejects(readFile(join(prior, path)), { code: 'ENOENT' });
  }
  await writeFile(join(future, 'gspec-install-verified'), '0.5.5');
  await cleanup.pruneInstalledVersions(root, '0.5.5');
  assert.equal(await readFile(join(future, 'GSpec.exe'), 'utf8'), '0.5.5');
  await assert.rejects(readFile(join(running, 'GSpec.exe')), { code: 'ENOENT' });

  const cache = join(root, 'updates');
  const stale = join(cache, 'gspec-update-abcdef');
  await mkdir(stale, { recursive: true });
  await writeFile(join(stale, 'gspec-desktop-v0.5.3-windows-x64-setup.exe'), 'partial');
  for (const version of ['0.5.2', '0.5.3', '0.5.4']) {
    await writeFile(join(cache, `gspec-desktop-v${version}-windows-x64-setup.exe`), 'download');
  }
  await writeFile(join(cache, 'project.gspec'), 'user file');
  await cleanup.pruneInstallerCache(root, '0.5.3', Date.now() + 25 * 60 * 60_000);
  assert.deepEqual((await readdir(cache)).sort(), ['gspec-desktop-v0.5.4-windows-x64-setup.exe', 'project.gspec']);
});
