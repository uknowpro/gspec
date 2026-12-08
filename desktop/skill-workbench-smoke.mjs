import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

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

const [gspecBinary, browserBinary, materialArchive] = process.argv.slice(2);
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
  const check = async (captureArchive, hostRecording) => {
    const get = (id) => document.getElementById(id);
    const waitFor = async (predicate, label) => {
      for (let i = 0; i < 120; i++) {
        const value = predicate();
        if (value) return value;
        await new Promise((done) => setTimeout(done, 45));
      }
      throw new Error('Timed out: ' + label + ' · ' + get('effect-title')?.textContent + ' · ' + get('status-text')?.textContent
        + (get('export-status')?.value ? ' · ' + get('export-status').value : ''));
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
    get('reset').click();
    await waitFor(() => !/gravity\s*=\s*615px\/s2/.test(get('source').value), 'discarded test-only source edit');
    change(get('example-category'), 'area');
    change(get('example-picker'), 'halo_composition_lab');
    await waitFor(() => get('effect-title').textContent === '발광과 색보정', 'halo composition loaded');
    const beforeGrade = capture(80);
    const afterGrade = capture(950);
    expect(Math.abs(beforeGrade[0] - afterGrade[0]) > 2 || Math.abs(beforeGrade[2] - afterGrade[2]) > 2, 'background grade reaches the background');
    const { drawCueEffects } = await import('/runtime/visuals.mjs');
    const { parseSpec } = await import('/runtime/spec.mjs');
    const { planTimeline } = await import('/runtime/timeline.mjs');
    const lightPlan = (space) => planTimeline(parseSpec('effect sample {\n  timeline length=500ms\n' +
      '  cue at=5ms lifetime=300ms visual=light target=screen size=22px space=' + space + '\n}'), {});
    const lightProbe = document.createElement('canvas');
    lightProbe.width = 360;
    lightProbe.height = 200;
    const lightPixels = (plan, scale) => {
      drawCueEffects(lightProbe, plan, 95, { projectView: true, transparent: true, view: { x: 0, y: 0, scale, angle: 0 } });
      return lightProbe.getContext('2d').getImageData(0, 0, 360, 200).data
        .filter((value, index) => index % 4 === 3 && value > 10).length;
    };
    const world = lightPlan('world'), screen = lightPlan('screen');
    expect(lightPixels(world, 1.8) > 2.5 * lightPixels(world, 1) &&
      lightPixels(screen, 1.8) === lightPixels(screen, 1) && lightPixels(screen, 1) > 80, 'world light zooms while screen light keeps its radius');
    change(get('example-picker'), 'projected_depth_course');
    await waitFor(() => get('effect-title').textContent === '2.5D 깊이 시험장', 'depth course loaded');
    get('depth-inspector').open = true;
    const settings = [
      ['top_down', 'perspective', 'px', '원근 투영'],
      ['side_view', 'parallel', 'px', '평행 투영'],
      ['air_lane', 'perspective', 'unit', '원근 투영'],
    ];
    for (const [preset, mode, unit, readout] of settings) {
      change(get('preset-picker'), preset);
      await waitFor(() => get('preset-status').value.includes(preset), preset + ' depth preset loaded');
      const first = capture(170);
      const painted = capture(1010);
      expect(get('depth-coordinates').value.includes(readout) && get('depth-coordinates').value.includes('Unity XY') &&
        get('depth-coordinates').value.includes('앵커 lance'), preset + ' readout shows projection and coordinates');
      let changedPixels = 0;
      for (let index = 0; index < first.length; index += 4) if (Math.abs(painted[index + 1] - first[index + 1]) > 23) changedPixels++;
      expect(changedPixels > 200, preset + ' renders the ribbon and projected scene');
      get('example-connection').click();
      const connection = JSON.parse(await saved.get('projected_depth_course.connection.json').text());
      expect(connection.event.projection.mode === mode && connection.event.projection.heightUnit === unit &&
        connection.event.spatialContacts.some(({ kind }) => kind === 'bounce') &&
        connection.event.depthActors.filter(({ silhouette }) => silhouette).length === 1, 'export includes ' + preset + ' coordinates and occluders');
    }
    change(get('example-category'), 'production');
    change(get('example-picker'), 'boss_camera_sequence');
    await waitFor(() => get('effect-title').textContent === '보스 카메라 시퀀스', 'boss camera scene loaded');
    for (const preset of ['normal', 'subdued', 'silent', 'canceled', 'right_view']) {
      change(get('preset-picker'), preset);
      await waitFor(() => get('preset-status').value.includes(preset), preset + ' camera preset loaded');
      capture(1470);
      expect(get('camera-clock-review').value.includes('조작 1470ms') && get('camera-clock-review').value.includes('모션 1420ms'),
        preset + ' preserves wall and motion time distinction');
      get('example-connection').click();
      const connection = JSON.parse(await saved.get('boss_camera_sequence.connection.json').text());
      expect(connection.event.cameraView === (preset === 'right_view' ? 'right' : 'left') &&
        connection.markers.find(({ name }) => name === 'contact').timeMs === 1420, preset + ' exports the same contact time');
      if (preset === 'canceled') expect(connection.event.cameraCancels[0].returnMs === 385, 'return timing exported');
    }
    change(get('preset-picker'), 'normal');
    await waitFor(() => get('preset-status').value.includes('normal'), 'normal camera restored');
    capture(1430);
    get('compare-camera-aspects').click();
    const aspectViews = await waitFor(() => get('camera-aspect-list').querySelectorAll('canvas').length === 3 &&
      [...get('camera-aspect-list').querySelectorAll('canvas')], 'three camera aspect views');
    expect(aspectViews.map(({ width, height }) => width + ':' + height).join('|') === '160:90|128:96|90:160', 'actual aspect crops rendered');
    get('compare-camera-aspects').click();
    const filterProbe = document.createElement('canvas');
    filterProbe.width = 360;
    filterProbe.height = 200;
    const ctx = filterProbe.getContext('2d');
    const scopeFrame = (scope) => {
      ctx.fillStyle = '#D01423';
      ctx.fillRect(0, 0, 360, 200);
      const recipe = parseSpec('effect scoped {\n timeline length=500ms\n' +
        ' cue at=50ms visual=screen target=screen screenKind=invert screenScope=' + scope + ' screenFrames=2 screenAmount=100%\n}');
      drawCueEffects(filterProbe, planTimeline(recipe, {}), 70, { drawHUD(context) {
        context.fillStyle = '#1A9230';
        context.fillRect(13, 12, 80, 8);
      } });
      return [ctx.getImageData(45, 15, 1, 1).data[0], ctx.getImageData(120, 45, 1, 1).data[0]];
    };
    expect(scopeFrame('scene').join(',') === '26,47' && scopeFrame('all').join(',') === '229,47' &&
      scopeFrame('hud').join(',') === '229,208', 'color inversion scopes apply to scene, HUD, or both');
    const still = planTimeline(parseSpec('effect focus_probe {\n timeline length=500ms\n' +
      ' camera at=0ms focusAnchor=origin focusBlur=9px focusAperture=32px\n cue at=420ms visual=glow\n}'), { origin: { x: 82, y: 91 } });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, 360, 200);
    ctx.fillStyle = '#182124';
    for (let x = 0; x < 360; x += 4) ctx.fillRect(x, 0, 2, 200);
    drawCueEffects(filterProbe, still, 180, { bakeCamera: true, drawCast(context) {
      context.fillStyle = '#EFAC17';
      context.fillRect(276, 80, 14, 14);
    } });
    const atFocus = ctx.getImageData(82, 91, 1, 1).data[0];
    const blurred = ctx.getImageData(202, 91, 1, 1).data[0];
    expect(atFocus > blurred + 60 && ctx.getImageData(281, 85, 1, 1).data[0] === 239, 'focus keeps the subject sharp and blurs only the backdrop');
    change(get('example-category'), 'pack');
    change(get('example-picker'), 'ion_materials');
    const packSelect = await waitFor(() => {
      const picker = document.querySelector('[data-pack-selection]');
      return !get('pack-workspace').hidden && [...picker.options].some(({ value }) => value === 'material:prismatic_breach') && picker;
    }, 'material pack opened');
    change(packSelect, 'material:prismatic_breach');
    const profiles = document.querySelector('[data-pack-material-profiles]');
    await waitFor(() => profiles.rows.length === 4 && profiles.textContent.includes('BackBufferCopy'), 'renderer support table');
    const outline = document.querySelector('[data-pack-material-support]');
    expect(outline.value.includes('px'), 'material outline recommendation displayed');
    const seek = document.querySelector('[data-pack-seek]');
    seek.value = '600';
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    const materialCanvas = document.querySelector('[data-pack-canvas]');
    const materialContext = materialCanvas.getContext('2d');
    const background = document.querySelector('[data-pack-material-background]');
    expect(background.checked, 'glass backdrop included in preview');
    const live = materialContext.getImageData(0, 0, materialCanvas.width, materialCanvas.height);
    document.querySelector('[data-pack-export]').click();
    const zip = await waitFor(() => saved.get('ion_materials--prismatic_breach.zip'), 'material archive downloaded');
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const dataview = new DataView(bytes.buffer);
    const files = new Map();
    const decoder = new TextDecoder();
    for (let at = 0; dataview.getUint32(at, true) === 0x04034b50;) {
      const length = dataview.getUint32(at + 18, true);
      const nameLength = dataview.getUint16(at + 26, true);
      const name = decoder.decode(bytes.subarray(at + 30, at + 30 + nameLength));
      const start = at + 30 + nameLength + dataview.getUint16(at + 28, true);
      files.set(name, bytes.subarray(start, start + length));
      at = start + length;
    }
    const descriptor = JSON.parse(decoder.decode(files.get('prismatic_breach.material.json')));
    expect(descriptor.refractionPasses === 3 && descriptor.bake.blend === 'normal' && descriptor.bake.timeMs === 600, 'material controls and preview time exported');
    const rasterizePNG = async (name, fit) => {
      const picture = await createImageBitmap(new Blob([files.get(name)], { type: 'image/png' }));
      const scratch = new OffscreenCanvas(fit ? materialCanvas.width : picture.width, fit ? materialCanvas.height : picture.height);
      const output = scratch.getContext('2d');
      output.imageSmoothingEnabled = false;
      const scale = fit ? Math.min(scratch.width / picture.width, scratch.height / picture.height) * 0.83 : 1;
      const width = Math.round(picture.width * scale), height = Math.round(picture.height * scale);
      output.drawImage(picture, Math.round((scratch.width - width) / 2), Math.round((scratch.height - height) / 2), width, height);
      picture.close();
      return output.getImageData(0, 0, scratch.width, scratch.height).data;
    };
    const baked = await rasterizePNG(descriptor.bake.file, true);
    const fallback = await rasterizePNG(descriptor.bake.fallback, false);
    expect(live.data.every((value, index) => Math.abs(value - baked[index]) <= 1), 'preview pixels agree with the exported PNG');
    expect(fallback[3] === 0 && fallback.some((value, index) => index % 4 === 3 && value > 180), 'fallback PNG retains its silhouette and alpha');
    change(get('example-category'), 'kits');
    change(get('example-picker'), 'genre_field_guide');
    const scenes = [['shooter', 1190], ['fighter', 835], ['action_rpg', 1520], ['platformer', 1880], ['stealth', 820],
      ['roguelike', 980], ['defense', 790], ['rhythm', 1040], ['puzzle', 990], ['sports', 872], ['life_exploration', 2180]];
    const option = (name) => [...packSelect.options].some(({ value }) => value === 'asset:' + name);
    await waitFor(() => get('effect-title').textContent === '장르별 이펙트 실전집' && scenes.every(([name]) => option(name)),
      'all eleven genre examples are selectable');
    const packPreset = document.querySelector('[data-pack-preset]');
    const genreLayer = document.querySelector('[data-pack-genre-guide]');
    const packExport = document.querySelector('[data-pack-export]');
    const packStatus = document.querySelector('[data-pack-status]');
    const seekPack = (time) => { seek.value = String(time); seek.dispatchEvent(new Event('input', { bubbles: true })); };
    const pixelsChanged = (first, second, threshold = 12) => {
      let count = 0;
      for (let i = 0; i < first.length; i += 4) {
        if (Math.abs(first[i] - second[i]) > threshold || Math.abs(first[i + 1] - second[i + 1]) > threshold ||
            Math.abs(first[i + 2] - second[i + 2]) > threshold) count++;
      }
      return count;
    };
    const packPixels = () => materialContext.getImageData(0, 0, materialCanvas.width, materialCanvas.height).data;
    for (const [name, time] of scenes) {
      change(packSelect, 'asset:' + name);
      change(packPreset, '');
      await waitFor(() => !packExport.disabled && packStatus.value.startsWith(name + ' ·') &&
        !genreLayer.closest('[data-pack-genre-field]').hidden, name + ' scene prepared');
      seekPack(time);
      const normal = packPixels();
      change(packPreset, 'alternate_crew');
      await waitFor(() => !packExport.disabled && packStatus.value.startsWith(name + ' ·'), name + ' alternate crew prepared');
      seekPack(time);
      const difference = pixelsChanged(normal, packPixels());
      expect(difference > 45, name + ' alternate performer and colors are visible (' + difference + ' pixels at ' + seek.value +
        'ms, ' + document.querySelector('[data-pack-status]').value + ', ' + document.querySelector('[data-pack-trace]').value.slice(0, 100) + ')');
    }
    change(packSelect, 'asset:shooter');
    change(packPreset, '');
    await waitFor(() => !packExport.disabled, 'shooter export ready');
    seekPack(1210);
    const withGuide = packPixels();
    genreLayer.click();
    expect(pixelsChanged(withGuide, packPixels(), 6) > 2000, 'the optional genre background leaves the asset layer independent');
    genreLayer.click();
    packExport.click();
    const shooterZip = await waitFor(() => saved.get('genre_field_guide--shooter.zip'), 'genre shooter archive downloaded');
    expect(shooterZip.size > 4000, 'shooter archive includes playable frames and game event data');
    change(get('example-category'), 'production');
    change(get('example-picker'), 'rig_contact_lab');
    await waitFor(() => get('effect-title').textContent.includes('접촉 시험장') && !get('actor-preview').hidden, 'rig contact course ready');
    await waitFor(() => document.querySelector('[data-actor-matrix]').textContent.includes('SW ← W'), 'placeholder directions shown');
    const cast = await waitFor(() => [...document.querySelectorAll('#demo-characters select[name="member"]')]
      .find((select) => [...select.options].some((option) => option.value === 'receiver')), 'retarget cast is loaded');
    const guides = document.querySelector('[data-demo-guides]');
    guides.checked = true;
    guides.dispatchEvent(new Event('change', { bubbles: true }));
    change(cast, 'receiver');
    const compare = document.querySelector('[data-demo-retarget-report]');
    await waitFor(() => !compare.hidden && compare.value.includes('무기 거리'), 'visible retarget head, hand, foot, reach report');
    const original = document.createElement('canvas');
    original.width = 36;
    original.height = 12;
    const proof = original.getContext('2d');
    proof.fillStyle = '#FF0000';
    for (const x of [0, 12, 24]) proof.fillRect(x + 2, 3, 7, 8);
    const metadata = { version: 1, clip: { version: 1, name: 'anchor-proof', pages: [{ width: 36, height: 12 }],
      frames: [0, 12, 24].map((x, index) => ({ page: 0, x, y: 0, width: 12, height: 12, duration: 80, pivot: [6, 11],
        ...(index === 0 && { anchors: { hand: [9, 4], foot: [6, 10], blade_tip: [9, 3] } }),
        ...(index === 2 && { anchors: { hand: [1, 10] } }) })) }, images: [original.toDataURL().split(',')[1]] };
    const importer = get('sprite-import');
    const data = new DataTransfer();
    data.items.add(new File([JSON.stringify(metadata)], 'anchor-proof.sprite.json', { type: 'application/json' }));
    importer.elements.files.files = data.files;
    importer.elements.name.value = 'anchor-proof';
    importer.requestSubmit();
    await waitFor(() => get('sprite-status').value.includes('3프레임'), 'sprite package opened in clip editor');
    const editor = (name) => document.querySelector('[data-' + name + ']');
    editor('suggest-crop').click();
    const crops = [...document.querySelectorAll('[data-crop]')].map(({ value }) => Number(value));
    expect(crops.join(',') === '2,3,7,8', 'alpha trim includes irregular content and padding');
    editor('apply-crop').click();
    editor('frame-palette').value = '#FF0000:#0044FF';
    editor('apply-palette').click();
    editor('flip').checked = true;
    editor('flip').dispatchEvent(new Event('change', { bubbles: true }));
    const spritePixels = () => {
      const canvas = editor('sprite-preview');
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    };
    expect(spritePixels().some((b, i, pixels) => i % 4 === 2 && b === 255 && pixels[i - 1] === 68 && pixels[i - 2] === 0), 'palette visibly applies');
    editor('compare-sprite').click();
    expect(spritePixels().some((r, i, pixels) => i % 4 === 0 && r === 255 && !pixels[i + 1] && !pixels[i + 2]), 'original pixels are recoverable');
    editor('compare-sprite').click();
    editor('propagate-anchors').click();
    expect(editor('anchor-errors').options.length === 2 && editor('anchor-errors').options[1].value === '2', 'only the authored outlier needs review');
    editor('save-sprite').click();
    await waitFor(() => editor('edit-status').value.includes('저장됨'), 'sprite edits saved');
    const savedSprite = JSON.parse(await saved.get('anchor-proof.sprite.json').text());
    expect(savedSprite.edit.frames[0].flipX && savedSprite.edit.frames[0].palette['#FF0000'] === '#0044FF'
      && savedSprite.edit.frames[1].anchors.blade_tip && savedSprite.clip.frames[0].width === 12, 'sprite changes persist as a recipe with immutable frames');
    change(get('example-category'), 'audio');
    change(get('example-picker'), 'sound_palette_lab');
    await waitFor(() => get('effect-title').textContent.includes('효과음 팔레트') && !get('export-assets').disabled, 'sound palette sample with Foley loaded');
    const review = get('sound-palette-report');
    get('sound-palette-review').click();
    expect(review.textContent.includes('스킬 · contact') && review.textContent.includes('환경 · warm_breeze')
      && review.textContent.includes('UI · trim_tuned') && review.textContent.includes('32회 검사')
      && review.textContent.includes('소형 스피커 RMS'), 'palette comparison and repeated take ranges reported');
    const before = review.firstElementChild.textContent;
    change(get('preset-picker'), 'heavy_maul');
    await waitFor(() => get('preset-status').value.includes('heavy_maul'), 'heavy preset loaded');
    get('sound-palette-review').click();
    expect(review.firstElementChild.textContent !== before, 'preset changes the measured strike');
    await waitFor(() => !get('export-assets').disabled, 'preset source media ready');
    get('export-assets').click();
    change(form.elements.channels, 'audio');
    form.elements.channels.dispatchEvent(new Event('input', { bubbles: true }));
    if (form.elements.stems.checked) form.elements.stems.click();
    await waitFor(() => !get('export-run').disabled, 'audio export ready');
    get('export-run').click();
    await waitFor(() => get('export-status').value.includes('내보내기 완료') || get('export-status').value && !get('export-run').disabled, 'sound palette export finished');
    const paletteZip = [...saved.entries()].find(([name]) => name.startsWith('sound_palette_lab') && name.endsWith('.zip'));
    expect(paletteZip, get('export-status').value);
    const wavArchive = await paletteZip[1].arrayBuffer();
    const waveFiles = new Uint8Array(wavArchive);
    const riff = waveFiles.findIndex((value, i) => value === 82 && waveFiles[i + 1] === 73 && waveFiles[i + 2] === 70 && waveFiles[i + 3] === 70
      && waveFiles[i + 8] === 87 && waveFiles[i + 9] === 65 && waveFiles[i + 10] === 86 && waveFiles[i + 11] === 69);
    expect(riff > 0 && new DataView(wavArchive).getUint32(riff + 4, true) > 48000, 'archive contains rendered WAV audio');
    if (get('export-cancel').closest('dialog').open) get('export-cancel').click();
    change(get('example-picker'), 'sound_sync_studio');
    await waitFor(() => get('effect-title').textContent.includes('WAV 동기화') && !get('export-assets').disabled, 'sound sync studio loaded');
    const cueButton = (name) => [...document.querySelectorAll('button[data-cue]')].find((button) => button.textContent === name);
    const scrub = (seconds) => {
      get('scrub').value = String(seconds);
      get('scrub').dispatchEvent(new Event('input', { bubbles: true }));
    };
    scrub(1.25);
    await waitFor(() => get('scene-caption').textContent.includes('Brace for impact.'), 'English voice caption');
    change(get('preset-picker'), 'spanish_take');
    await waitFor(() => get('preset-status').value.includes('spanish_take') && !get('export-assets').disabled, 'Spanish sample loaded');
    scrub(2.04);
    await waitFor(() => get('scene-caption').textContent.includes('Prepárate'), 'longer Spanish caption');
    change(get('preset-picker'), 'external_wav');
    await waitFor(() => get('preset-status').value.includes('external_wav') && !get('export-assets').disabled, 'external contact take loaded');
    cueButton('channel_loop').click();
    await waitFor(() => !get('sample-loop-editor').hidden, 'editable loop points visible');
    const loopForm = get('sample-loop-editor');
    loopForm.elements.fade.value = '420';
    loopForm.elements.fade.dispatchEvent(new Event('input', { bubbles: true }));
    expect(get('sample-loop-report').value.includes('미리듣기 경계 차이'), 'draft seam metrics update before saving');
    cueButton('impact_wav').click();
    await waitFor(() => get('sample-attacks').options.length > 1, 'multiple WAV attack frames shown');
    change(get('sample-contact-marker'), 'impact');
    get('sound-contact-check').click();
    expect(get('sound-contact-result').value.includes('132프레임') && get('sound-contact-result').value.includes('오차'), 'contact frame comparison: ' + get('sound-contact-result').value);
    get('sound-meter-review').click();
    const meter = get('sound-meter-report').textContent;
    expect(meter.includes('선택 레이어') && meter.includes('ambience') && meter.includes('전체') && meter.includes('dBTP'), 'true-peak, layer, bus, and mix metrics');
    get('sample-attacks').selectedIndex = 1;
    get('sample-align-contact').click();
    await waitFor(() => get('source').value.includes('129.666667ms'), 'selected source attack attached to the shared marker');
    get('reset').click();
    change(get('example-category'), 'production');
    change(get('example-picker'), 'recipe_workbench');
    await waitFor(() => get('effect-title').textContent.includes('중첩 레시피') && !get('export-assets').disabled, 'typed recipe studio loaded');
    get('recipe-review').open = true;
    get('recipe-expand').click();
    const expandedText = get('recipe-expanded').textContent;
    expect(get('source').value.includes('cuegroup') && expandedText.includes('volley_bolt_6') && !expandedText.includes('cuegroup'), 'compact and expanded source views');
    get('recipe-check').click();
    expect(get('recipe-report').value.includes('이벤트 일치 · 프레임 일치 · 오디오 일치'), 'recipe comparison: ' + get('recipe-report').value);
    expect(get('recipe-details').textContent.includes('volley_bolt_2.color') && get('recipe-details').textContent.includes('projectiles 기본값'), 'inherited property source is visible');
    const recipeParser = await import('/runtime/components.mjs');
    const recipeSpec = await import('/runtime/spec.mjs');
    const componentText = await (await fetch('/examples/recipe_orbit_component.gspec')).text();
    const originalRecipe = recipeParser.parseComposedSpec(get('source').value, () => componentText);
    const flatRecipe = recipeSpec.parseSpec(expandedText);
    const canvasFor = document.createElement('canvas');
    canvasFor.width = 360;
    canvasFor.height = 200;
    for (const moment of [690, 1450, 1540, 1670, 2815]) {
      const frame = (effect) => {
        drawCueEffects(canvasFor, planTimeline(effect), moment, { transparent: true });
        return canvasFor.getContext('2d').getImageData(0, 0, 360, 200).data;
      };
      const authored = frame(originalRecipe), compiled = frame(flatRecipe);
      expect(pixelsChanged(authored, compiled, 0) === 0, 'expanded frame matches at ' + moment + 'ms');
    }
    get('recipe-schema').click();
    const schema = JSON.parse(await saved.get('recipe_workbench.schema.json').text());
    expect(schema.properties.fan.items['x-unit'] === 'px' && schema.properties.colors.additionalProperties.anyOf.length === 2, 'engine input schema downloaded');
    const alias = get('recipe-alias');
    alias.elements.replacement.value = 'orbit';
    alias.requestSubmit();
    await waitFor(() => get('source').value.includes('orbit_ready') && get('recipe-report').value.includes('orbit 적용'), 'alias changes callers and keeps recipe valid');
    get('reset').click();
    change(get('example-picker'), 'editor_rehearsal');
    await waitFor(() => get('source').value.includes('boundary_x') && !get('play').disabled, 'spatial editor example');
    scrub(.7);
    get('stage-handles').click();
    const layer = get('stage-edit-layer');
    const terrainCanvas = get('terrain');
    const canvasData = layer.getContext('2d').getImageData(0, 0, layer.width, layer.height).data;
    let handle, widest = 0;
    const green = (x, y) => {
      const i = 4 * (y * layer.width + x);
      return canvasData[i] === 155 && canvasData[i + 1] === 244 && canvasData[i + 2] === 222 && canvasData[i + 3] === 255;
    };
    for (let y = 0; y < layer.height; y++) {
      for (let x = 0; x < layer.width / 2;) {
        if (!green(x, y)) { x++; continue; }
        const first = x;
        while (green(x, y)) x++;
        if (x - first <= widest) continue;
        widest = x - first;
        handle = [(x + first) / 2 / layer.width, y / layer.height];
      }
    }
    expect(handle && Number(layer.dataset.handles) >= 2, 'visible spatial handles');
    const pointer = (type, dx = 0, dy = 0) => {
      const bounds = terrainCanvas.getBoundingClientRect();
      return get('stage').dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerId: 42, button: 0,
        clientX: bounds.left + handle[0] * bounds.width + dx,
        clientY: bounds.top + handle[1] * bounds.height + dy,
      }));
    };
    const editorSource = get('source');
    const beforeDrag = editorSource.value;
    pointer('pointerdown');
    pointer('pointerup');
    expect(get('stage-edit-result').value.includes('grip_origin'), 'preview handle locates the authored joint: ' + get('stage-edit-result').value);
    pointer('pointerdown');
    pointer('pointermove', 14, 10);
    pointer('pointerup', 14, 10);
    expect(editorSource.value !== beforeDrag && get('stage-edit-result').value.includes('위치 적용'),
      'joint drag committed: ' + get('stage-edit-result').value);
    expect(editorSource.value.includes('input.grip'), 'joint keeps the parameter reference');
    get('undo-source').click();
    await waitFor(() => editorSource.value === beforeDrag, 'one undo restores the two-axis drag');
    get('stage-handles').click();
    const range = get('preview-range').querySelector('form');
    range.elements.start.value = '400';
    range.elements.end.value = '700';
    range.elements.context.value = '50';
    range.requestSubmit();
    await waitFor(() => range.querySelector('output').value.includes('350–750ms'), 'preview loop with padded context');
    get('preview-range-clear').click();
    editorSource.value = beforeDrag.replace('thickness', 'thicknes');
    editorSource.dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => !get('source-quick-fix').hidden, 'diagnostic offers a previewed edit');
    expect(!get('play').disabled, 'last valid document remains playable');
    get('apply-source-fix').click();
    await waitFor(() => editorSource.value === beforeDrag && get('source-quick-fix').hidden, 'selected quick fix restores the valid source');
    get('example-copy').click();
    await waitFor(() => saved.has('editor_rehearsal-copy.gspec'), 'a template can be copied into a new project');
    const customized = (await saved.get('editor_rehearsal-copy.gspec').text()).replace('default = 20', 'default = 32');
    expect(recipeSpec.parseSpec(customized).inputs.grip.default === 32, 'the copied template retains editable inputs');
    get('export-workspace-profile').click();
    const transferProfile = JSON.parse(await saved.get('gspec-workspace.json').text());
    expect(transferProfile.kind === 'gspec-workspace' && transferProfile.version === 1, 'workspace profile downloaded');
    const hostForm = get('host-recording');
    const transfer = new DataTransfer();
    transfer.items.add(new File([hostRecording], 'recorded-cast.json', { type: 'application/json' }));
    hostForm.elements.recording.files = transfer.files;
    hostForm.elements.recording.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => hostForm.elements.cast.options.length === 2, 'portable host recording loaded');
    hostForm.requestSubmit();
    await waitFor(() => hostForm.querySelector('output').value.includes('720ms 기록 적용'), 'host impact and time applied in preview');
    expect(get('position-x').valueAsNumber === 172, 'preview positions the recorded contact');
    get('source').value = 'gspec 1\neffect "extraction_proof" {\n  timeline length=650ms\n  cue name=ring at=200ms visual=ring lifetime=200ms\n}';
    get('source').dispatchEvent(new Event('input', { bubbles: true }));
    await waitFor(() => get('effect-title').textContent === 'extraction_proof', 'test source loaded');
    get('extract-component').click();
    await waitFor(() => saved.has('extraction_proof-component.gspec'), 'extracted component downloaded');
    expect(get('cue-copy-status').value.includes('이벤트 일치') && get('cue-copy-status').value.includes('1/1'), 'extracted event and frame match');
    get('reset').click();
    change(get('example-category'), 'production');
    get('example-picker').focus();
    return { log: 'Skill workbench passed, including drag/Undo, diagnosis and padded preview looping.',
      archive: captureArchive ? btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')) : undefined };
  };
  for (let tries = 0; tries < 60; tries++) {
    const loaded = await cdp('Runtime.evaluate', { expression: 'document.readyState === "complete" && !!document.getElementById("example-picker")',
      returnByValue: true });
    if (loaded.result?.result?.value) break;
    await setTimeout(100);
  }
  const result = await cdp('Runtime.evaluate', { expression: process.env.GSPEC_EDITOR_KEYS_ONLY ? `(async () => {
    const category = document.getElementById('example-category');
    category.value = 'production';
    category.dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('example-picker').focus();
    return { log: 'Editor keyboard smoke passed.' };
  })()` : '(' + check + ')(' + Boolean(materialArchive) + ',' +
    JSON.stringify(await readFile(new URL('../integrations/host-recording.json', import.meta.url), 'utf8')) + ')',
  returnByValue: true, awaitPromise: true });
  assert.ok(result.result, JSON.stringify(result.error));
  assert.ok(!result.result.exceptionDetails, result.result.exceptionDetails?.exception?.description);
  const { log, archive } = result.result.result.value;
  async function evaluate(expression) {
    const reply = await cdp('Runtime.evaluate', { expression, returnByValue: true });
    assert.ok(!reply.result?.exceptionDetails, reply.result?.exceptionDetails?.exception?.description);
    return reply.result?.result?.value;
  }
  async function expectBrowser(expression, message) {
    for (let tries = 0; tries < 120; tries++) {
      if (await evaluate(expression)) return;
      await setTimeout(75);
    }
    throw new Error(message + ' · ' + await evaluate('document.getElementById("export-status")?.value ?? ""'));
  }
  async function press(key, code, windowsVirtualKeyCode, modifiers = 0) {
    for (const type of ['keyDown', 'keyUp']) {
      await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers,
        ...(type === 'keyDown' && modifiers === 0 && key === 'Enter' && { text: '\r' }) });
    }
  }
  const move = await evaluate(`(() => {
    const picker = document.activeElement;
    return [...picker.options].findIndex(({ value }) => value === 'editor_rehearsal');
  })()`);
  assert.ok(move > 0, 'the 17th-stage sample is reachable in the production picker');
  await press('Home', 'Home', 36);
  for (let i = 0; i < move; i++) {
    await evaluate('document.getElementById("example-picker").focus()');
    await press('ArrowDown', 'ArrowDown', 40);
    await setTimeout(80);
  }
  await expectBrowser('document.getElementById("effect-title").textContent.includes("공간 편집")', 'sample opened with the keyboard');
  assert.equal(await evaluate(`(() => {
    const exact = document.querySelector('input[type="number"][aria-label^="grip "]');
    const panel = exact.closest('details');
    if (panel) panel.open = true;
    exact.focus();
    return exact.value;
  })()`), '20');
  await press('a', 'KeyA', 65, 2);
  await cdp('Input.insertText', { text: '32' });
  await press('Tab', 'Tab', 9);
  await expectBrowser('document.querySelector(\'input[type="number"][aria-label^="grip "]\').value === "32"', 'keyboard input remained applied');
  await press('Enter', 'Enter', 13, 2);
  await expectBrowser('document.getElementById("play-label").textContent === "일시정지"', 'keyboard starts preview');
  await press('Enter', 'Enter', 13, 2);
  await press('E', 'KeyE', 69, 9);
  await expectBrowser('document.getElementById("export-dialog").open', 'keyboard opens the export dialog');
  await evaluate('document.getElementById("export-form").elements.channels.focus()');
  await press('Home', 'Home', 36);
  await press('ArrowDown', 'ArrowDown', 40);
  await expectBrowser('document.getElementById("export-form").elements.channels.value === "visual"', 'keyboard sets the export channel');
  const exportButtonState = await evaluate(`(() => {
    const button = document.getElementById("export-run");
    button.focus();
    return { focused: document.activeElement === button, disabled: button.disabled,
      rejected: [...button.form.elements].filter((input) => !input.validity.valid).map((input) => input.name + '=' + input.value) };
  })()`);
  assert.deepEqual(exportButtonState, { focused: true, disabled: false, rejected: [] });
  await press('Enter', 'Enter', 13);
  await expectBrowser('document.getElementById("export-status").value.includes("내보내기 완료")', 'keyboard generates the asset archive');
  if (!process.env.GSPEC_EDITOR_KEYS_ONLY) {
    await cdp('HeapProfiler.collectGarbage');
    const before = (await cdp('Runtime.getHeapUsage')).result.usedSize;
    for (const name of Array.from({ length: 12 }, (_, index) => index % 2 ? 'editor_rehearsal' : 'recipe_workbench')) {
      await evaluate(`(() => {
        window.dispatchEvent(new Event('blur'));
        const picker = document.getElementById('example-picker');
        picker.value = ${JSON.stringify(name)};
        picker.dispatchEvent(new Event('change', { bubbles: true }));
        window.dispatchEvent(new Event('focus'));
      })()`);
      await expectBrowser(`document.getElementById('source').value.includes(${JSON.stringify('effect "' + name + '"')})`, 'document switched during editor soak');
      await evaluate(`(() => {
        const scrub = document.getElementById('scrub');
        for (const position of [0, .7, 1.3, .4]) {
          scrub.value = position;
          scrub.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()`);
    }
    await cdp('HeapProfiler.collectGarbage');
    const after = (await cdp('Runtime.getHeapUsage')).result.usedSize;
    assert.ok(after - before < 32 * 1024 * 1024, 'retained JS heap grows less than 32 MiB during repeated document switches and renders');
    console.log(JSON.stringify({ documentSwitches: 12, seekRenders: 48, heapBefore: before, heapAfter: after }));
  }
  if (materialArchive) {
    await mkdir(dirname(resolve(materialArchive)), { recursive: true });
    await writeFile(resolve(materialArchive), Buffer.from(archive, 'base64'));
  }
  console.log(log);
} finally {
  socket?.close();
  browser?.kill();
  server.stdin.end();
}
