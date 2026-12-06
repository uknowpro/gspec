const repository = 'https://github.com/uknowpro/gspec';
const latestRelease = 'https://api.github.com/repos/uknowpro/gspec/releases/latest';
const maximumInstallerSize = 512 * 1024 * 1024;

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

module.exports = { checkForWindowsUpdate, compareVersions };
