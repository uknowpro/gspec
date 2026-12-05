import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const desktop = dirname(fileURLToPath(import.meta.url));
const cache = resolve(desktop, '..', '.cache');
await mkdir(cache, { recursive: true });
const project = await mkdtemp(join(cache, 'desktop-smoke-'));
const bundle = join(desktop, 'out', `GSpec-${process.platform}-${process.arch}`);
const executable = process.env.GSPEC_DESKTOP_EXECUTABLE ?? (process.platform === 'darwin'
  ? join(bundle, 'GSpec.app', 'Contents', 'MacOS', 'GSpec')
  : join(bundle, process.platform === 'win32' ? 'GSpec.exe' : 'GSpec'));

try {
  await new Promise((resolve, reject) => {
    const child = spawn(executable, [], {
      windowsHide: true, stdio: 'inherit',
      env: { ...process.env, GSPEC_DESKTOP_SMOKE: '1', GSPEC_PROJECT: project },
    });
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error('Desktop smoke test timed out.'));
    }, 25000);
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('exit', (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(`Desktop smoke test exited with code ${code}.`));
    });
  });
  const code = await readFile(join(project, 'effects', 'desktop-smoke.gspec'), 'utf8');
  const archive = await readFile(join(project, 'gspec-output', 'puzzle_chain.zip'));
  assert.match(code, /effect puzzle_chain/);
  assert.equal(archive.readUInt32LE(0), 0x04034b50);
  assert.ok(archive.includes('puzzle_chain.frames.json'));
  assert.ok(archive.includes('puzzle_chain.wav'));
  console.log('Desktop project save and asset export passed.');
} finally {
  if (dirname(project) !== cache || !basename(project).startsWith('desktop-smoke-')) throw new Error('Unexpected smoke project path.');
  await rm(project, { recursive: true, force: true });
}
