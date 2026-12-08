import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { createInterface } from 'node:readline';

async function fromLines(stream, process, extract) {
  const lines = createInterface({ input: stream });
  const waiting = new Promise((done, reject) => {
    process.once('exit', (code) => reject(new Error('Subprocess exited with ' + code)));
    lines.on('line', (line) => {
      const value = extract(line);
      if (value) done(value);
    });
  });
  return Promise.race([waiting, setTimeout(12_000, undefined, { ref: false }).then(() => {
    throw new Error('Subprocess did not announce a local URL.');
  })]);
}

const [gspecBinary, browserBinary] = process.argv.slice(2);
if (!gspecBinary || !browserBinary) throw new Error('Usage: node desktop/skill-workbench-smoke.mjs <gspec binary> <Chromium binary>');
const server = spawn(resolve(gspecBinary), ['serve', '--port', '0', '--no-open', '--watch-stdin'],
  { windowsHide: true });
const browserPath = resolve(browserBinary);
let browser;
let socket;
try {
  const url = await fromLines(server.stdout, server, (line) => {
    try { return JSON.parse(line).url; } catch { return undefined; }
  });
  browser = spawn(browserPath, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-background-networking',
    '--remote-debugging-port=0', '--user-data-dir=' + resolve('.cache/upgrade-01-cdp'), url], { windowsHide: true });
  const port = await fromLines(browser.stderr, browser, (line) => /DevTools listening on ws:\/\/127.0.0.1:(\d+)/.exec(line)?.[1]);
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = pages.find(({ type, url: uri }) => type === 'page' && uri.startsWith(url));
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done, reject) => {
    socket.addEventListener('open', done, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const pending = new Map();
  let id = 0;
  socket.addEventListener('message', ({ data }) => {
    const result = JSON.parse(data);
    pending.get(result.id)?.(result);
  });
  function cdp(method, params = {}) {
    return new Promise((done) => {
      const request = ++id;
      pending.set(request, (result) => { pending.delete(request); done(result); });
      socket.send(JSON.stringify({ id: request, method, params }));
    });
  }
  const check = async () => {
    const get = (id) => document.getElementById(id);
    const waitFor = async (predicate, label) => {
      for (let i = 0; i < 120; i++) {
        const value = predicate();
        if (value) return value;
        await new Promise((done) => setTimeout(done, 45));
      }
      throw new Error('Timed out: ' + label);
    };
    const change = (control, value) => {
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const expect = (condition, label) => { if (!condition) throw new Error(label); };
    const saved = new Map();
    const blobs = new Map();
    const originalCreate = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const objectUrl = originalCreate(blob);
      blobs.set(objectUrl, blob);
      return objectUrl;
    };
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && blobs.has(this.href)) saved.set(this.download, blobs.get(this.href));
    };
    await waitFor(() => get('example-picker')?.options.length > 1, 'sample picker');
    change(get('example-category'), 'skills');
    change(get('example-picker'), 'tide_katana');
    await waitFor(() => get('effect-title').textContent.includes('카타나'), 'loaded katana');
    expect(!get('example-clip-toggle').hidden, 'katana has a visible clip toggle');
    get('example-clip-toggle').click();
    await waitFor(() => !get('example-clip').hidden, 'inline clip started');
    const mini = get('example-clip');
    await waitFor(() => {
      const pixels = mini.getContext('2d').getImageData(0, 0, mini.width, mini.height).data;
      return pixels.some((value, index) => index % 4 === 1 && value > 75);
    }, 'inline clip draws water');
    get('example-clip-toggle').click();
    expect(mini.hidden, 'clip stops');
    change(get('preset-picker'), 'crest_breaker');
    await waitFor(() => get('preset-status').value.includes('crest_breaker'), 'group preset applied');
    get('example-connection').click();
    const connection = JSON.parse(await saved.get('tide_katana.connection.json').text());
    expect(connection.inputs.blade_length.unit === 'px' && connection.markers.some((mark) => mark.name === 'finish'), 'connection metadata');
    get('export-assets').click();
    const form = get('export-form');
    change(get('output-size-profile'), 'preview');
    expect(form.elements.width.value === '720', 'preview dimensions');
    form.elements.pivotX.value = '92';
    get('save-output-size-profile').click();
    change(get('output-size-profile'), 'game');
    expect(form.elements.width.value === '360', 'game dimensions');
    change(get('output-size-profile'), 'preview');
    expect(form.elements.pivotX.value === '92', 'saved preview pivot');
    get('export-cancel').click();
    expect(!document.querySelector('[data-demo-anchor-compatibility]').hidden, 'anchor contract');
    const demo = document.querySelector('[data-demo-sprite]');
    change(demo, 'none');
    await waitFor(() => demo.value === 'none', 'caster hidden');
    const replay = get('replay-scenes');
    replay.elements.label.value = 'test scene';
    replay.elements.save.click();
    change(demo, '');
    await waitFor(() => demo.value === '', 'caster changed after save');
    replay.elements.play.click();
    await waitFor(() => demo.value === 'none', 'caster restored with replay');
    change(get('skill-starter'), 'top');
    get('save-skill-starter').click();
    expect((await saved.get('top_skill.gspec').text()).includes('visual "ring"'), 'top starter download');
    change(get('example-picker'), 'violet_piercer');
    await waitFor(() => get('effect-title').textContent.includes('관통파'), 'loaded purple bolt');
    get('template-bundle').click();
    await waitFor(() => saved.get('violet_piercer-project.zip'), 'dependency-only editable zip');
    expect((await saved.get('violet_piercer-project.zip').arrayBuffer()).byteLength > 100, 'editable zip content');
    change(get('example-picker'), 'combat_exchange');
    await waitFor(() => !get('attack-review').hidden, 'combat timing panel');
    const attack = get('attack-phases');
    attack.elements.release.value = '375';
    attack.elements.contact.value = '512';
    attack.elements.recovery.value = '850';
    attack.requestSubmit();
    await waitFor(() => attack.querySelector('output').value.includes('적용됨'), 'authored contact phase timing');
    get('example-connection').click();
    const revised = JSON.parse(await saved.get('combat_exchange.connection.json').text());
    expect(revised.event.attack.contacts[0].at === 512 &&
      revised.markers.find(({ name }) => name === 'release').timeMs === 375, 'edited timing exported and linked to markers');
    attack.elements.reset.click();
    expect(attack.elements.release.value === '350', 'default combat timing restored');
    for (const [name, title, preset] of [
      ['crossing_slash', '교차 검기', 'greatsword'],
      ['scabbard_flash', '칼집 섬광 발도', 'short_blade'],
      ['blink_cut', '순간 이동 참격', 'long_dash'],
      ['energy_arena', '에너지 대치 경기장', 'arena_overload'],
    ]) {
      change(get('example-picker'), name);
      await waitFor(() => get('effect-title').textContent === title, title + ' loaded');
      change(get('preset-picker'), preset);
      await waitFor(() => get('preset-status').value.includes(preset), preset + ' applied');
      get('example-clip-toggle').click();
      await waitFor(() => {
        const pixels = mini.getContext('2d').getImageData(0, 0, mini.width, mini.height).data;
        return pixels.some((value, index) => index % 4 === 1 && value > 90);
      }, title + ' rendered');
      get('example-clip-toggle').click();
    }
    const duel = get('beam-duel-editor');
    change(duel.elements.sample, '2');
    duel.elements.x.value = '211';
    duel.elements.y.value = '88';
    duel.elements.fade.value = '260';
    duel.requestSubmit();
    await waitFor(() => duel.querySelector('output').value.includes('적용됨'), 'duel point applied');
    get('example-connection').click();
    const arena = JSON.parse(await saved.get('energy_arena.connection.json').text());
    expect(arena.event.beamDuel.samples[2].point.x === 211 && arena.event.beamDuel.fade === 260, 'editable duel track exports game coordinates');
    change(get('example-picker'), 'violet_enclosure');
    await waitFor(() => get('effect-title').textContent === '자색 봉쇄', 'violet enclosure loaded');
    for (const [preset, space] of [['bounded_domain', 'actor'], ['arena_domain', 'world'], ['screen_domain', 'screen']]) {
      change(get('preset-picker'), preset);
      await waitFor(() => get('preset-status').value.includes(preset), preset + ' applied');
      get('example-connection').click();
      const enclosure = JSON.parse(await saved.get('violet_enclosure.connection.json').text());
      expect(enclosure.event.domains.main.space === space, preset + ' exports its coordinate space');
    }
    get('example-clip-toggle').click();
    await waitFor(() => {
      const pixels = mini.getContext('2d').getImageData(0, 0, mini.width, mini.height).data;
      return pixels.some((value, index) => index % 4 === 2 && value > 120);
    }, 'violet enclosure boundary and tint rendered');
    get('example-clip-toggle').click();
    change(get('example-category'), 'area');
    change(get('example-picker'), 'water_glacier');
    await waitFor(() => get('effect-title').textContent === '물결·빙결·눈보라', 'water glacier loaded');
    const landscape = get('terrain');
    const landscapeContext = landscape.getContext('2d');
    const capture = (time) => {
      change(get('timeline-position'), String(time));
      return landscapeContext.getImageData(0, 0, landscape.width, landscape.height).data;
    };
    const lightLevels = [];
    for (const [preset, time] of [['breaking_wave', 480], ['submerged', 1670], ['snowfield', 3260]]) {
      change(get('preset-picker'), preset);
      await waitFor(() => get('preset-status').value.includes(preset), preset + ' applied');
      change(get('preview-material'), 'water');
      const baseline = capture(0);
      const visible = capture(time);
      lightLevels.push(baseline[1]);
      let changed = 0;
      for (let i = 0; i < baseline.length; i += 4) {
        if (Math.abs(baseline[i + 1] - visible[i + 1]) >= 18) changed++;
      }
      expect(changed >= 45, preset + ' shows the effect against the landscape (' + changed + ' pixels)');
    }
    expect(lightLevels[1] < lightLevels[0] && lightLevels[0] < lightLevels[2], 'dungeon, day and snowfield backgrounds have distinct light levels');
    change(get('preview-material'), 'stone');
    const shatter = capture(1580);
    change(get('preview-material'), 'water');
    const freezing = capture(1580);
    expect(shatter.some((value, i) => Math.abs(value - freezing[i]) >= 30), 'stone and water contacts render differently');
    change(get('example-picker'), 'elemental_proving_ground');
    await waitFor(() => get('effect-title').textContent === '원소 실험장', 'elemental proving ground loaded');
    change(get('preset-picker'), 'branch_storm');
    await waitFor(() => get('preset-status').value.includes('branch_storm'), 'alternate chain routing applied');
    get('example-connection').click();
    const elemental = JSON.parse(await saved.get('elemental_proving_ground.connection.json').text());
    expect(elemental.event.chain.rule === 'farthest' && elemental.event.chain.branches === 2 &&
      elemental.event.terrainGraph.some(({ conductivity }) => conductivity === 0) &&
      elemental.event.elementContacts.length === 2, 'chain, conductors and reactions exported');
    get('preview-monochrome').click();
    expect(getComputedStyle(landscape).filter === 'grayscale(1)', 'monochrome preview enabled');
    change(demo, 'none');
    const base = capture(0);
    const luma = (pixels, i) => (pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722);
    const silhouette = (time) => {
      const pixels = capture(time);
      let left = landscape.width, right = 0, top = landscape.height, bottom = 0, count = 0;
      for (let i = 0; i < base.length; i += 4) {
        if (luma(pixels, i) - luma(base, i) < 12) continue;
        const x = i / 4 % landscape.width, y = Math.floor(i / 4 / landscape.width);
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
        count++;
      }
      return { left, top, width: right - left, height: bottom - top, count };
    };
    const [jet, wind, lightning, poison] = [510, 1850, 3540, 5730].map(silhouette);
    expect(jet.width > jet.height && lightning.height > lightning.width &&
      wind.left > jet.left && poison.top > lightning.top &&
      [jet, wind, lightning, poison].every(({ count }) => count > 70),
    'fire, wind, lightning and poison have distinct grayscale silhouettes: ' + JSON.stringify({ jet, wind, lightning, poison }));
    get('preview-monochrome').click();
    change(get('example-picker'), 'particle_contact_course');
    await waitFor(() => get('effect-title').textContent === '파티클 접촉 시험장', 'particle contact course loaded');
    get('example-connection').click();
    const course = JSON.parse(await saved.get('particle_contact_course.connection.json').text());
    expect(course.event.particleSurfaces.length === 5 && course.event.particleForces.length === 3, 'particle game event exports the surfaces and forces');
    const events = get('particle-review-event');
    const selectParticles = (name) => change(events, [...events.options].find(({ textContent }) => textContent.startsWith(name + ' ·')).value);
    const traceForm = get('particle-review-trace');
    for (const [name, surface] of [['tile_edge_debris', 'sloped-tile'], ['rotating_wall_hit', 'rotating-wall'],
      ['moving_platform_hit', 'moving-platform'], ['pool_contact', 'shallow-pool']]) {
      selectParticles(name);
      traceForm.requestSubmit();
      const trace = get('particle-review-steps').textContent;
      expect(trace.includes('방출') && trace.includes('힘') && trace.includes('충돌') && trace.includes('종료') && trace.includes(surface),
        name + ' traces particle birth, force, contact and end through ' + surface);
    }
    selectParticles('tile_edge_debris');
    traceForm.requestSubmit();
    const beforeEdit = get('particle-review-steps').textContent;
    const oldOption = events.selectedOptions[0];
    traceForm.elements.gravity.value = '615';
    traceForm.elements.apply.click();
    await waitFor(() => /gravity\s*=\s*615px\/s2/.test(get('source').value), 'gravity edit saved to the authored cue');
    await waitFor(() => events.selectedOptions[0] !== oldOption && traceForm.elements.gravity.value === '615', 'edited gravity in particle inspector');
    traceForm.requestSubmit();
    expect(get('particle-review-steps').textContent !== beforeEdit, 'updated gravity recomputes the trace');
    get('source').value = 'gspec 1\neffect "extraction_proof" {\n  timeline length=650ms\n  cue name=ring at=200ms visual=ring lifetime=200ms\n}';
    get('source').dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => get('effect-title').textContent === 'extraction_proof', 'test source loaded');
    get('extract-component').click();
    await waitFor(() => saved.has('extraction_proof-component.gspec'), 'extracted component downloaded');
    expect(get('cue-copy-status').value.includes('이벤트 일치') && get('cue-copy-status').value.includes('1/1'), 'extracted event and frame match');
    return 'Skill workbench passed, including combat, domains, elemental silhouettes, and editable terrain particle traces.';
  };
  for (let tries = 0; tries < 60; tries++) {
    const loaded = await cdp('Runtime.evaluate', { expression: 'document.readyState === "complete" && !!document.getElementById("example-picker")',
      returnByValue: true });
    if (loaded.result?.result?.value) break;
    await setTimeout(100);
  }
  const result = await cdp('Runtime.evaluate', { expression: '(' + check + ')()', returnByValue: true, awaitPromise: true });
  assert.ok(result.result, JSON.stringify(result.error));
  assert.ok(!result.result.exceptionDetails, result.result.exceptionDetails?.exception?.description);
  console.log(result.result.result.value);
} finally {
  socket?.close();
  browser?.kill();
  server.stdin.end();
}
