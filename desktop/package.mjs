import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { packager } from '@electron/packager';

const desktop = dirname(fileURLToPath(import.meta.url));
const root = resolve(desktop, '..');
const name = process.platform === 'win32' ? 'gspec.exe' : 'gspec';
const host = resolve(root, 'dist', 'desktop-host', name);
await mkdir(dirname(host), { recursive: true });

const go = spawnSync(process.env.GO ?? 'go', ['build', '-trimpath', '-o', host, '.'], { cwd: root, stdio: 'inherit' });
if (go.error) throw go.error;
if (go.status !== 0) process.exit(go.status ?? 1);

const apps = await packager({
  dir: desktop, name: 'GSpec', executableName: 'GSpec',
  out: resolve(desktop, 'out'), overwrite: true, asar: true,
  extraResource: [host, resolve(root, 'LICENSE')],
  ignore: [/^\/out(?:\/|$)/, /^\/installer(?:\/|$)/, /^\/(?:windows-package|package|smoke-runner)\.mjs$/],
});
for (const app of apps) console.log(app);
