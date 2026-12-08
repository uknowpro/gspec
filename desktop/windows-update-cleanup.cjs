const { createHash } = require('node:crypto');
// Installer inventories describe archives as files, even inside Electron.
const disk = process.versions.electron ? require('original-fs').promises : require('node:fs/promises');
const { lstat, readdir, readFile, rmdir, unlink, writeFile } = disk;
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { compareVersions } = require('./updates.cjs');
const releaseInventory = require('./windows-install-inventory.json');

const versionName = '(0|[1-9]\\d{0,11})\\.(0|[1-9]\\d{0,11})\\.(0|[1-9]\\d{0,11})';
const appFolder = new RegExp(`^app-(${versionName})$`);
const setupFile = new RegExp(`^gspec-desktop-v(${versionName})-windows-x64-setup\\.exe$`);
const manifestName = 'gspec-install-files.json';
const verifiedName = 'gspec-install-verified';
const staleDownloadAge = 24 * 60 * 60_000;

async function fileInfo(path) {
  try { return await lstat(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

async function removeEmptyDirectory(path) {
  try { await rmdir(path); }
  catch (error) { if (!['ENOENT', 'EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error; }
}

function packagePath(relative) {
  return typeof relative === 'string' && relative.split('/').every((part) =>
    /^[\w-][\w. -]*$/.test(part) && !/[. ]$/.test(part));
}

async function recoverInstallManifest(folder, manifest, version) {
  // These published builds shared a file list. Older cleanup could leave only the ASAR.
  const expectedDigest = releaseInventory.archiveSha256[version];
  if (!expectedDigest) return;
  const resources = join(folder, 'resources');
  if (!(await fileInfo(resources))?.isDirectory()) return;
  const archive = join(resources, 'app.asar');
  const info = await fileInfo(archive);
  if (!info?.isFile() || info.size > 256 * 1024) return;
  const digest = createHash('sha256').update(await readFile(archive)).digest('hex');
  if (digest !== expectedDigest) return;
  // Save the verified inventory so a later startup can finish an interrupted cleanup.
  await writeFile(manifest, JSON.stringify({ version, files: releaseInventory.files }), { flag: 'wx' });
}

async function removeListedFiles(folder, version) {
  const manifest = join(folder, manifestName);
  if (!(await fileInfo(manifest))) await recoverInstallManifest(folder, manifest, version);
  const info = await fileInfo(manifest);
  if (!info?.isFile() || info.size > 256 * 1024) return;
  const data = JSON.parse(await readFile(manifest, 'utf8'));
  if (data?.version !== version || !Array.isArray(data.files) || !data.files.every(packagePath)) return;
  const directories = new Set();
  for (const relative of data.files) {
    const names = relative.split('/');
    const name = names.pop();
    let directory = folder;
    for (const parent of names) {
      const next = join(directory, parent);
      if (!(await fileInfo(next))?.isDirectory()) { directory = null; break; }
      directories.add(next);
      directory = next;
    }
    if (!directory) continue;
    const path = join(directory, name);
    if ((await fileInfo(path))?.isFile()) await unlink(path);
  }
  for (const directory of [...directories].sort((a, b) => b.length - a.length)) await removeEmptyDirectory(directory);
  const verified = join(folder, verifiedName);
  if ((await fileInfo(verified))?.isFile()) await unlink(verified);
  if ((await fileInfo(manifest))?.isFile()) await unlink(manifest);
  await removeEmptyDirectory(folder);
}

async function pruneInstalledVersions(root, currentVersion) {
  if (!(await fileInfo(root))?.isDirectory()) return;
  if (!appFolder.test('app-' + currentVersion)) return;
  const currentFolder = join(root, 'app-' + currentVersion);
  if (!(await fileInfo(currentFolder))?.isDirectory() || !await isVerifiedVersion(currentFolder, currentVersion)) return;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const version = appFolder.exec(entry.name)?.[1];
    if (!entry.isDirectory() || !version || compareVersions(version, currentVersion) >= 0) continue;
    const folder = join(root, entry.name);
    for (const retry of [0, 300, 900]) {
      if (retry) await delay(retry);
      if (!(await fileInfo(folder))?.isDirectory()) break;
      try {
        await removeListedFiles(folder, version);
        break;
      } catch (error) {
        if (retry === 900 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) {
          console.warn('GSpec ' + version + ' cleanup: ' + error.message);
          break;
        }
      }
    }
  }
}

async function isVerifiedVersion(folder, version) {
  if (!(await fileInfo(join(folder, 'GSpec.exe')))?.isFile()) return false;
  const receipt = join(folder, verifiedName);
  const info = await fileInfo(receipt);
  return Boolean(info?.isFile() && info.size <= 50 && await readFile(receipt, 'utf8') === version);
}

async function pruneInstallerCache(profile, currentVersion, now = Date.now()) {
  const directory = join(profile, 'updates');
  if (!(await fileInfo(directory))?.isDirectory()) return;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const location = join(directory, entry.name);
    const version = setupFile.exec(entry.name)?.[1];
    if (entry.isFile() && version && compareVersions(version, currentVersion) <= 0) await unlink(location);
    if (!entry.isDirectory() || !/^gspec-update-[A-Za-z0-9]{6}$/.test(entry.name)) continue;
    const info = await fileInfo(location);
    if (!info?.isDirectory() || now - info.mtimeMs < staleDownloadAge) continue;
    for (const file of await readdir(location, { withFileTypes: true })) {
      if (!file.isFile() || !setupFile.test(file.name)) continue;
      const path = join(location, file.name);
      const installer = await fileInfo(path);
      if (installer?.isFile() && now - installer.mtimeMs >= staleDownloadAge) await unlink(path);
    }
    await removeEmptyDirectory(location);
  }
}

module.exports = { pruneInstalledVersions, pruneInstallerCache };
