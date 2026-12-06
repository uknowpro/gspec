const { lstat, readdir, readFile, rmdir, unlink } = require('node:fs/promises');
const { join } = require('node:path');
const { compareVersions } = require('./updates.cjs');

const versionName = '(0|[1-9]\\d{0,11})\\.(0|[1-9]\\d{0,11})\\.(0|[1-9]\\d{0,11})';
const appFolder = new RegExp(`^app-(${versionName})$`);
const setupFile = new RegExp(`^gspec-desktop-v(${versionName})-windows-x64-setup\\.exe$`);
const manifestName = 'gspec-install-files.json';
const verifiedName = 'gspec-install-verified';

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

async function removeListedFiles(folder, version) {
  const manifest = join(folder, manifestName);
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
  const installed = (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, version: appFolder.exec(entry.name)?.[1] }))
    .filter(({ version }) => version && compareVersions(version, currentVersion) < 0)
    .sort((a, b) => compareVersions(b.version, a.version));
  let keptPrevious = false;
  for (const { name, version } of installed) {
    const folder = join(root, name);
    if (!(await fileInfo(folder))?.isDirectory()) continue;
    try {
      if (!keptPrevious && await isVerifiedVersion(folder, version)) {
        keptPrevious = true;
        continue;
      }
      await removeListedFiles(folder, version);
    }
    catch (error) { console.warn(`GSpec ${version} cleanup: ${error.message}`); }
  }
}

async function isVerifiedVersion(folder, version) {
  if (!(await fileInfo(join(folder, 'GSpec.exe')))?.isFile()) return false;
  // The first Inno Setup release predates the startup check receipt.
  if (version === '0.5.2') return true;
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
    if (!info?.isDirectory() || now - info.mtimeMs < 24 * 60 * 60_000) continue;
    for (const file of await readdir(location, { withFileTypes: true })) {
      if (file.isFile() && setupFile.test(file.name)) await unlink(join(location, file.name));
    }
    await removeEmptyDirectory(location);
  }
}

module.exports = { pruneInstalledVersions, pruneInstallerCache };
