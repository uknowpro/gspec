import assert from 'node:assert/strict';
import { join } from 'node:path';
import windows from '../windows-update-install.cjs';

const [root, installer, currentVersion, targetVersion, failure] = process.argv.slice(2);
assert.equal(await windows.windowsInstallRoot(join(root, `app-${currentVersion}`, 'GSpec.exe'), currentVersion), root);
const attempt = windows.installWindowsUpdate(root, installer, currentVersion, `v${targetVersion}`);
if (failure === 'expect-failure') {
  await assert.rejects(attempt, /Windows Setup exited with code [1-9]/);
  console.log('Windows Setup rejected the broken editor before switching installations.');
} else {
  assert.equal(await attempt, join(root, `app-${targetVersion}`, 'GSpec.exe'));
  console.log('The desktop installer completed an in-place upgrade with the restart arguments.');
}
