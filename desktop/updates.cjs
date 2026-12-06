const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createWriteStream } = require('node:fs');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const repository = 'https://github.com/uknowpro/gspec';
const latestRelease = 'https://api.github.com/repos/uknowpro/gspec/releases/latest';
const maximumInstallerSize = 512 * 1024 * 1024;
const assetOrigins = new Set(['https://release-assets.githubusercontent.com', 'https://objects.githubusercontent.com']);
const redirectStatus = new Set([301, 302, 303, 307, 308]);

function versionParts(version) {
  const match = typeof version === 'string' && /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!match) throw new Error('Expected a stable GSpec version.');
  const parts = match.slice(1).map(Number);
  if (!parts.every(Number.isSafeInteger)) throw new Error('Invalid GSpec version.');
  return parts;
}

function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  for (let index = 0; index < a.length; index++) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

async function checkForWindowsUpdate(currentVersion, request = fetch) {
  const response = await request(latestRelease, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'GSpec-Desktop', 'X-GitHub-Api-Version': '2022-11-28' },
    redirect: 'error', signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`GitHub release check returned HTTP ${response.status}.`);
  const release = await response.json();
  if (release?.draft !== false || release.prerelease !== false ||
    typeof release.tag_name !== 'string' || !release.tag_name.startsWith('v')) {
    throw new Error('GitHub did not return a stable GSpec release.');
  }
  const tag = release.tag_name;
  if (compareVersions(tag, currentVersion) <= 0) return null;
  const fileName = `gspec-desktop-${tag}-windows-x64-setup.exe`;
  const url = `${repository}/releases/download/${tag}/${fileName}`;
  const asset = Array.isArray(release.assets) && release.assets.find((entry) => entry?.name === fileName);
  const digest = typeof asset?.digest === 'string' && /^sha256:([a-f\d]{64})$/i.exec(asset.digest);
  if (asset?.state !== 'uploaded' || asset.browser_download_url !== url || !digest ||
    !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > maximumInstallerSize) {
    throw new Error(`The Windows installer for ${tag} is unavailable.`);
  }
  return {
    tag, fileName, url, releasePage: `${repository}/releases/tag/${tag}`,
    digest: digest[1].toLowerCase(), size: asset.size,
  };
}

async function getInstallerResponse(url, request) {
  const signal = AbortSignal.timeout(15 * 60_000);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await request(url, { redirect: 'manual', signal, headers: { 'User-Agent': 'GSpec-Desktop' } });
    if (!redirectStatus.has(response.status)) {
      if (response.status === 200 && response.body) return response;
      await response.body?.cancel();
      throw new Error(`GitHub installer download returned HTTP ${response.status}.`);
    }
    const location = response.headers.get('location');
    await response.body?.cancel();
    const next = location ? new URL(location, url) : null;
    if (!next || next.username || next.password || !assetOrigins.has(next.origin)) {
      throw new Error('GitHub returned an unexpected installer download location.');
    }
    url = next.href;
  }
  throw new Error('GitHub installer download returned too many redirects.');
}

async function downloadInstaller(update, request = fetch, directory = tmpdir()) {
  const { tag, fileName, url, size, digest } = update;
  if (!/^v\d+\.\d+\.\d+$/.test(tag) || fileName !== `gspec-desktop-${tag}-windows-x64-setup.exe` ||
    url !== `${repository}/releases/download/${tag}/${fileName}` || !/^[a-f\d]{64}$/.test(digest) ||
    !Number.isSafeInteger(size) || size < 1 || size > maximumInstallerSize) {
    throw new Error('Invalid GSpec installer metadata.');
  }
  const folder = await mkdtemp(join(directory, 'gspec-update-'));
  const path = join(folder, fileName);
  const cleanup = () => rm(folder, { recursive: true, force: true });
  try {
    const response = await getInstallerResponse(url, request);
    const hash = createHash('sha256');
    let received = 0;
    const verify = new Transform({ transform(chunk, _, callback) {
      received += chunk.length;
      if (received > size) return callback(new Error('The Windows installer is larger than the release asset.'));
      hash.update(chunk);
      callback(null, chunk);
    } });
    await pipeline(Readable.fromWeb(response.body), verify, createWriteStream(path, { flags: 'wx' }));
    if (received !== size || hash.digest('hex') !== digest) {
      throw new Error('The Windows installer did not match the release checksum.');
    }
    return { path, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

async function startInstaller(path) {
  const child = spawn(path, ['/NORESTART'], { detached: true, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  child.unref();
}

module.exports = { checkForWindowsUpdate, compareVersions, downloadInstaller, startInstaller };
