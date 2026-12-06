import test from 'node:test';
import assert from 'node:assert/strict';
import updates from '../desktop/updates.cjs';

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
