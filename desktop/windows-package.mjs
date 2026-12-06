import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') throw new Error('The GSpec Windows installer is built on Windows.');
const directory = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
const label = process.env.PACKAGE_LABEL ?? 'v' + pkg.version;
if (!/^v\d+\.\d+\.\d+(?:-check-\d+)?$/.test(label)) throw new Error('Invalid Windows package label.');
const output = resolve(process.argv[2] ?? 'release');
const build = join(directory, 'out', 'GSpec-win32-' + process.arch);
if (process.arch !== 'x64') throw new Error('The installer currently packages the Windows x64 build.');
const compiler = process.env.INNO_ISCC ?? join(process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', 'Inno Setup 6', 'ISCC.exe');
await mkdir(output, { recursive: true });
const manifest = join(dirname(build), 'gspec-install-files.json');
const files = (await readdir(build, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name).slice(build.length + 1).replaceAll('\\', '/')).sort();
await writeFile(manifest, JSON.stringify({ version: pkg.version, files }));
const name = 'gspec-desktop-' + label + '-windows-x64-setup';
const result = spawnSync(compiler, ['/Qp', '/DGSpecVersion=' + pkg.version, '/DBuildDir=' + build, '/DManifestFile=' + manifest,
  '/O' + output, '/F' + name, join(directory, 'installer', 'gspec.iss')], { stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(join(output, name + '.exe'));
