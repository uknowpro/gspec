const { spawn } = require('node:child_process');
const { lstat } = require('node:fs/promises');
const { basename, dirname, join } = require('node:path');
const { compareVersions } = require('./updates.cjs');

async function isFile(path) {
  try { return (await lstat(path)).isFile(); }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function windowsInstallRoot(executable, version) {
  const installedFolder = dirname(executable);
  if (basename(installedFolder) !== `app-${version}` || basename(executable).toLowerCase() !== 'gspec.exe') return null;
  const root = dirname(installedFolder);
  if (!(await lstat(root)).isDirectory() || !(await lstat(installedFolder)).isDirectory()) return null;
  return await isFile(join(root, 'unins000.exe')) ? root : null;
}

function runSetup(installer, args) {
  const child = spawn(installer, args, { stdio: 'ignore', windowsHide: true });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(code === null ? 'Windows Setup was interrupted.' : `Windows Setup exited with code ${code}.`));
    });
  });
}

async function installWindowsUpdate(root, installer, currentVersion, targetTag, run = runSetup) {
  if (!/^v\d{1,12}\.\d{1,12}\.\d{1,12}$/.test(targetTag) || compareVersions(targetTag, currentVersion) <= 0) {
    throw new Error('Only a newer GSpec release can be installed as an update.');
  }
  await run(installer, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOCLOSEAPPLICATIONS', '/GSPECUPDATE=1', `/DIR=${root}`]);
  const target = join(root, `app-${targetTag.slice(1)}`, 'GSpec.exe');
  if (!await isFile(target)) throw new Error('Windows Setup did not install the expected GSpec executable.');
  return target;
}

async function launchDesktop(target, args = []) {
  const child = spawn(target, args, { detached: true, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  child.unref();
}

module.exports = { windowsInstallRoot, installWindowsUpdate, launchDesktop };
