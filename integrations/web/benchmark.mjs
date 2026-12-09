#!/usr/bin/env node
// Measures how many concurrent GSpec effect instances fit in a frame budget.
//
//   node integrations/web/benchmark.mjs                       # runtime overhead only (no pixels)
//   node --experimental-websocket integrations/web/benchmark.mjs --catalog <folder> [--browser <exe>]
//
// The second form serves a folder written by build-catalog.mjs, opens it in headless
// Chromium/Chrome/Edge through the DevTools protocol, and draws real frames on a 1280x720
// canvas. Each measured frame ends with a 1-pixel readback so queued canvas work is included.
// Results depend on the machine, browser and effect size; record them with those details.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGSpecWeb } from './gspec-web.mjs';
import { measure } from './bench-measure.mjs';

const repository = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const countOption = process.argv.indexOf('--counts');
const COUNTS = countOption > 0 ? process.argv[countOption + 1].split(',').map(Number) : [64, 128, 256, 512, 1024, 2048, 4096];
const trace = process.argv.includes('--verbose') ? (...args) => console.error('[bench]', ...args) : () => {};

async function nodeRun() {
  const manifest = { version: 2, pivot: { x: 32, y: 32 }, markers: [{ name: 'hit', timeMs: 320 }],
    frames: Array.from({ length: 27 }, (_, index) => ({ file: 'page.png', timeMs: index * 33.3, durationMs: 33.3,
      x: index * 64, y: 0, width: 64, height: 64 })) };
  const animation = { manifest, duration: 27 * 33.3, images: new Map([['page.png', {}]]), close() {} };
  const context = { drawImage() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, clearRect() {},
    globalAlpha: 1, globalCompositeOperation: 'source-over' };
  const results = [];
  for (const count of COUNTS) {
    const gspec = createGSpecWeb({ base: 'https://bench.invalid/', visibility: null, maxInstances: count,
      catalog: { effects: { fx: { levels: { 1: 'a.json', 3: 'b.json', 5: 'c.json' } } } },
      load: async () => animation, tints: { get: () => ({}), clear() {} } });
    await gspec.preload();
    results.push(await measure({ gspec, names: ['fx'], count, context }));
  }
  return results;
}

const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.wav': 'audio/wav' };

function serve(catalog) {
  const page = `<!doctype html><style>body{margin:0;background:#202028}</style><canvas id="stage" width="1280" height="720"></canvas><script type="module">
import { createGSpecWeb } from '/integrations/web/gspec-web.mjs';
import { measure } from '/integrations/web/bench-measure.mjs';
window.runBenchmark = async (counts) => {
  const context = document.getElementById('stage').getContext('2d');
  const results = [];
  for (const count of counts) {
    const gspec = createGSpecWeb({ maxInstances: count });
    const names = await gspec.loadCatalog('/fx/catalog.json');
    await gspec.preload();
    const result = await measure({ gspec, names, count, context, nextFrame: () => new Promise(requestAnimationFrame) });
    results.push(result);
    gspec.dispose();
    if (result.frameMs > 100) break; // far past any frame budget; larger counts only take longer
  }
  return { userAgent: navigator.userAgent, results };
};
window.benchmarkReady = true;
</script>`;
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path === '/') { response.writeHead(200, { 'content-type': 'text/html' }); return response.end(page); }
    const [root, rest] = path.startsWith('/fx/') ? [catalog, path.slice(4)] : [repository, path.slice(1)];
    const file = normalize(join(root, rest));
    if (!file.startsWith(root + sep)) { response.writeHead(403); return response.end(); }
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

function findBrowser(preferred) {
  const candidates = [preferred, process.env.GSPEC_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/opt/pw-browsers/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}

async function browserRun(catalog, preferred, extraFlags = []) {
  if (typeof WebSocket !== 'function') throw new Error('Run Node with --experimental-websocket (Node 20) or use Node 22+.');
  const executable = findBrowser(preferred);
  if (!executable) throw new Error('No Chromium, Chrome or Edge found; pass --browser <exe>.');
  const server = await serve(resolve(catalog));
  const profile = await mkdtemp(join(tmpdir(), 'gspec-bench-'));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = spawn(executable, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-timer-throttling', '--window-size=1280,720', ...extraFlags, url],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const endpoint = await new Promise((done, fail) => {
      let text = '';
      browser.stderr.on('data', (chunk) => {
        text += chunk;
        const match = /DevTools listening on (ws:\/\/\S+)/.exec(text);
        if (match) done(match[1]);
      });
      browser.on('exit', () => fail(new Error('The browser exited early.')));
    });
    trace('devtools', endpoint);
    const port = new URL(endpoint).port;
    let target;
    for (let attempt = 0; attempt < 50 && !target; attempt++) {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find((item) => item.type === 'page' && item.url.startsWith(url));
      if (!target) await new Promise((done) => setTimeout(done, 100));
    }
    if (!target) throw new Error('The benchmark page did not open.');
    trace('page', target.url);
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    let id = 0;
    const pending = new Map();
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      pending.get(message.id)?.(message);
    };
    const send = (method, params) => new Promise((done) => {
      pending.set(++id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    for (let attempt = 0; attempt < 100; attempt++) {
      if ((await evaluate('window.benchmarkReady === true')).result?.result?.value) break;
      await new Promise((done) => setTimeout(done, 100));
    }
    trace('ready; running');
    const reply = await evaluate(`runBenchmark(${JSON.stringify(COUNTS)})`);
    if (reply.result?.exceptionDetails) throw new Error(reply.result.exceptionDetails.exception?.description ?? 'Benchmark failed.');
    trace('measured');
    const gpu = await evaluate(`(() => { const gl = document.createElement('canvas').getContext('webgl');
      const info = gl?.getExtension('WEBGL_debug_renderer_info'); return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
    socket.close();
    return { ...reply.result.result.value, renderer: gpu.result?.result?.value };
  } finally {
    browser.kill();
    server.close();
    await new Promise((done) => setTimeout(done, 300));
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

function report(title, results, budgetMs) {
  console.log(title);
  const frames = results.some(({ frameMs }) => frameMs !== undefined);
  console.log('instances  cpu mean  cpu p95' + (frames ? '  frame mean  frame p95' : ''));
  for (const { instances, meanMs, p95Ms, frameMs, frameP95Ms } of results) {
    console.log(`${String(instances).padStart(9)}  ${meanMs.toFixed(2).padStart(8)}  ${p95Ms.toFixed(2).padStart(7)}` +
      (frames ? `  ${frameMs.toFixed(2).padStart(10)}  ${frameP95Ms.toFixed(2).padStart(9)}` : ''));
  }
  const fits = results.filter(({ p95Ms }) => p95Ms <= budgetMs).map(({ instances }) => instances);
  console.log(`largest tested count with cpu p95 within ${budgetMs} ms: ${fits.length ? Math.max(...fits) : 'none'}`);
  if (frames) {
    const smooth = results.filter(({ frameP95Ms }) => frameP95Ms <= 1000 / 60 * 1.25).map(({ instances }) => instances);
    console.log(`largest tested count holding 60 fps (frame p95 <= 20.8 ms): ${smooth.length ? Math.max(...smooth) : 'none'}`);
  }
  console.log('');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
  const budget = Number(option('--budget') ?? 8);
  const results = { node: await nodeRun() };
  report(`Runtime overhead in Node ${process.version} (no-op canvas)`, results.node, budget);
  const catalog = option('--catalog');
  if (catalog) {
    // --gpu asks headless Chromium for hardware canvas; otherwise it may rasterize in software.
    const flags = args.includes('--gpu') ? ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] : [];
    results.browser = await browserRun(catalog, option('--browser'), flags);
    report(`Canvas drawing in ${results.browser.userAgent}
renderer: ${results.browser.renderer}`, results.browser.results, budget);
  }
  if (args.includes('--json')) console.log(JSON.stringify(results));
}
