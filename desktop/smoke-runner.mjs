import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startBackend } from './backend.cjs';
import { planRuntime } from '../runtime/runtime.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { decodePCM16Wav, mixTimelineChannels } from '../runtime/audio.mjs';
import { motionPoint } from '../runtime/motion.mjs';
import { encodeWav } from '../runtime/effect.mjs';

const desktop = dirname(fileURLToPath(import.meta.url));
const cache = resolve(desktop, '..', '.cache');
await mkdir(cache, { recursive: true });
const project = await mkdtemp(join(cache, 'desktop-smoke-'));
const bundle = join(desktop, 'out', `GSpec-${process.platform}-${process.arch}`);
const executable = process.env.GSPEC_DESKTOP_EXECUTABLE ?? (process.platform === 'darwin'
  ? join(bundle, 'GSpec.app', 'Contents', 'MacOS', 'GSpec')
  : join(bundle, process.platform === 'win32' ? 'GSpec.exe' : 'GSpec'));
const host = resolve(desktop, '..', 'dist', 'desktop-host', process.platform === 'win32' ? 'gspec.exe' : 'gspec');

function storedFiles(archive) {
  const files = new Map();
  let offset = 0;
  while (archive.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(archive.readUInt16LE(offset + 8), 0);
    const size = archive.readUInt32LE(offset + 18);
    const nameLength = archive.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength + archive.readUInt16LE(offset + 28);
    const name = archive.toString('utf8', offset + 30, offset + 30 + nameLength);
    files.set(name, archive.subarray(start, start + size));
    offset = start + size;
  }
  assert.equal(archive.readUInt32LE(offset), 0x02014b50);
  return files;
}

function assertWavMatches(wave, { left, right }) {
  const expected = Buffer.from(encodeWav(left, 44100, right));
  assert.equal(wave.length, expected.length);
  assert.deepEqual(wave.subarray(0, 44), expected.subarray(0, 44));
  for (let byte = 44; byte < wave.length; byte += 2) {
    assert.ok(Math.abs(wave.readInt16LE(byte) - expected.readInt16LE(byte)) <= 1, 'Runtime mix differs from the exported WAV');
  }
}

function runFixture(executable, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (text) => { output += text; });
    const timeout = setTimeout(() => child.kill(), 40000);
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('close', (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve(output.trim());
      else reject(new Error(`Fixture failed with exit code ${code}\n${output}`));
    });
  });
}

try {
  const fixture = await readFile(resolve(desktop, '..', 'examples', 'puzzle_chain.gspec'), 'utf8');
  await writeFile(join(project, 'crlf.gspec'), '\uFEFF' + fixture.replace(/\r?\n/g, '\r\n'));
  await writeFile(join(project, 'tab_second.gspec'), `gspec 1
effect "tab_second" {
  timeline {
    length = 250ms
  }
  cue "pulse" {
    timing {
      at = 0ms
    }
    visual "ring" {
    }
  }
}
`);
  await mkdir(join(project, 'audio'), { recursive: true });
  const left = Float32Array.from({ length: 3200 }, (_, index) => Math.sin(index / 11) * 0.5);
  await writeFile(join(project, 'audio', 'trim.wav'), Buffer.from(encodeWav(left, 8000, left.map((value) => -value))));
  await writeFile(join(project, 'sample_trim.gspec'), `gspec 1
effect sample_trim {
  timeline length=800ms seed=10
  cue at=0ms audio=sample sample=audio/trim.wav sampleChannels=stereo sampleLoop=true sampleCrossfade=15ms lifetime=540ms
}`);
  const portable = await startBackend(host);
  try {
    const paths = ['/', '/runtime/runtime.mjs', '/examples/projectile_lab.gspec', '/api/project'];
    const [page, runtime, sample, projectStatus] = await Promise.all(paths.map((path) =>
      fetch(portable.origin + path, { signal: AbortSignal.timeout(5000) })));
    assert.match(await page.text(), /id="variant-picker"/);
    assert.match(await runtime.text(), /export function planRuntime/);
    assert.match(await sample.text(), /effect "projectile_lab" \{/);
    assert.equal(projectStatus.status, 404);
    console.log('Portable Go host serves the shared editor and runs without a project.');
  } finally {
    portable.stop();
  }

  const projectHost = await startBackend(host, project);
  try {
    const response = await fetch(`${projectHost.origin}/api/project/file?path=tab_second.gspec`, { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /effect "tab_second"/);
    console.log('Portable Go host opens the requested project and serves its source.');
  } finally {
    projectHost.stop();
  }

  await new Promise((resolve, reject) => {
    const child = spawn(executable, [], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, GSPEC_DESKTOP_SMOKE: '1', GSPEC_DESKTOP_SMOKE_PROFILE: join(project, '.profile'), GSPEC_PROJECT: project },
    });
    const phases = createInterface({ input: child.stdout });
    let phase = 'starting the desktop app';
    phases.on('line', (line) => {
      console.log(line);
      if (line.startsWith('[desktop smoke] ')) phase = line.slice('[desktop smoke] '.length);
    });
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, 120000);
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timeout);
      if (timedOut) reject(new Error(`Desktop smoke test timed out while ${phase}.`));
      else if (code === 0) resolve();
      else reject(new Error(`Desktop smoke test stopped while ${phase} (${signal ?? `exit code ${code}`}).`));
    });
  });
  const code = await readFile(join(project, 'effects', 'desktop-smoke.gspec'), 'utf8');
  const reopened = await startBackend(host, project);
  try {
    const url = new URL('/api/project/sprite', reopened.origin);
    url.searchParams.set('path', 'sprites/smoke-burst.sprite.json');
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const sprite = await response.json();
    assert.equal(response.status, 200);
    assert.equal(sprite.clip.frames[0].duration, 30);
    assert.equal(sprite.edit.frames[0].duration, 38);
    assert.equal(sprite.edit.frames[0].layer, 2);
    const sourceURL = new URL('/api/project/file?path=effects%2Fdesktop-smoke.gspec', reopened.origin);
    assert.equal(await (await fetch(sourceURL, { signal: AbortSignal.timeout(5000) })).text(), code);
  } finally {
    reopened.stop();
  }
  const stem = 'projectile_lab--review--metal';
  const archive = await readFile(join(project, 'gspec-output', `${stem}.zip`));
  const authored = parseSpec(code);
  assert.match(code, /effect "projectile_lab" \{/);
  assert.equal(authored.variants.find(({ name, cue }) => name === 'review' && cue === 'muzzle').overrides.color.toLowerCase(), '#00e1ff');
  assert.equal(authored.variants.find(({ name, cue }) => name === 'review' && cue === 'report').overrides.gain, 57);
  assert.ok(authored.cues.some(({ visual, sprite }) => visual === 'sprite' && sprite === 'sprites/smoke-burst.sprite.json'));
  const files = storedFiles(archive);
  const manifest = JSON.parse(files.get(`${stem}.frames.json`));
  const payload = JSON.parse(files.get(`${stem}.vfx.json`));
  const wave = files.get(`${stem}.wav`);
  const image = files.get(manifest.pages[0].file);
  assert.deepEqual(manifest.selection, { variant: 'review', material: 'metal', event: null });
  assert.deepEqual(manifest.pivot, { x: 30, y: 52 });
  assert.equal(manifest.frames.length, 25);
  assert.equal(image.toString('ascii', 1, 4), 'PNG');
  assert.equal(image.readUInt32BE(16), manifest.pages[0].width);
  assert.equal(image.readUInt32BE(20), manifest.pages[0].height);
  const plan = planRuntime(payload);
  assert.equal(plan.events.find((event) => event.name === 'muzzle').color, '#00e1ff');
  assert.ok(plan.events.some((event) => event.name === 'metal_chime'));
  assert.ok(plan.events.some((event) => event.sprite === 'sprite-samples/ember-burst.sprite.json'));
  assert.ok(plan.events.some((event) => event.sprite === 'sprites/smoke-burst.sprite.json'));
  assert.ok(!plan.events.some((event) => event.name === 'stone_crack'));
  assert.ok(manifest.markers.some(({ name, timeMs }) => name === 'motion_peak' && timeMs === 228));
  assert.equal(files.get(payload.spriteFiles['sprite-samples/steel-burst.sprite.json'][0]).toString('ascii', 1, 4), 'PNG');
  assert.equal(payload.spriteClips['sprites/smoke-burst.sprite.json'].frames[0].duration, 38);
  assert.equal(payload.spriteClips['sprites/smoke-burst.sprite.json'].frames[0].layer, 2);
  assert.equal(files.get('audio/stems/report.wav').toString('ascii', 0, 4), 'RIFF');
  assert.equal(wave.readUInt16LE(22), 2);
  assertWavMatches(wave, mixTimelineChannels(plan));
  console.log('Desktop visual and audio edits, variant reopen, PNG frames, stereo WAV, and runtime replay passed.');
  const recipe = JSON.parse(await readFile(join(project, 'gspec-output', 'sample_trim.sound.json'), 'utf8'));
  assert.equal(recipe.channels, 2);
  assert.equal(recipe.runtime.cues[0].sampleStart, 51);
  assert.equal(recipe.runtime.cues[0].sampleCrossfade, 15);
  assert.equal(recipe.runtime.cues[0].sample, 'audio/trim.wav');
  const motionZip = await readFile(join(project, 'gspec-output', 'signal_relay.zip'));
  const motionFiles = storedFiles(motionZip);
  const motionFrames = JSON.parse(motionFiles.get('signal_relay.frames.json'));
  const motionPlan = planRuntime(JSON.parse(motionFiles.get('signal_relay.vfx.json')));
  assert.deepEqual(motionFrames.markers, [{ name: 'contact', timeMs: 1000 }]);
  assert.equal(motionPlan.motionByName.get('probe').poses.find(({ x }) => x === 0).time, 1000);
  assert.equal(motionPlan.events.find(({ name }) => name === 'contact_tone').time, 1000);
  assert.equal(motionPlan.impacts[0].at, 1000);
  const contactFrame = motionFrames.frames.find(({ timeMs }) => timeMs === 1000);
  const probe = motionPlan.motionByName.get('probe');
  const toCell = ({ x, y }) => ({
    x: Number((x * contactFrame.width / motionPlan.width).toFixed(4)),
    y: Number((y * contactFrame.height / motionPlan.height).toFixed(4)),
  });
  assert.deepEqual(contactFrame.motionPivots.probe, toCell(motionPoint(probe, 1000, { x: 0, y: 0 })));
  assert.deepEqual(contactFrame.attachments.probe_tip, toCell(motionPoint(probe, 1000, motionPlan.joints.get('probe_tip'))));
  assert.notDeepEqual(contactFrame.attachments, motionFrames.frames.find(({ timeMs }) => timeMs === 900).attachments);
  const motionStem = motionFiles.get('audio/stems/contact_tone.wav');
  assert.ok(motionStem.subarray(44, 44 + 44100 * 4).every((sampleByte) => sampleByte === 0));
  assert.ok(motionStem.subarray(44 + 44100 * 4, 44 + 44125 * 4).some((sampleByte) => sampleByte !== 0));
  const { groupStems } = mixTimelineChannels(motionPlan, 44100, new Map(), { includeGroupStems: true });
  assertWavMatches(motionFiles.get('audio/groups/fx.wav'), groupStems.get('fx'));
  if (process.env.GSPEC_SMOKE_MOTION_ZIP) await writeFile(process.env.GSPEC_SMOKE_MOTION_ZIP, motionZip, { flag: 'wx' });
  console.log('Editing a shared contact marker moved the pose, impact and WAV onset in the exported archive.');

  const motionSource = await readFile(resolve(desktop, '..', 'examples', 'signal_relay.gspec'), 'utf8');
  await writeFile(join(project, 'signal_relay.gspec'), motionSource.replace(/^}/m, '  preset name=field_kit variant=backup\n}'));
  await mkdir(join(project, 'audio'), { recursive: true });
  await Promise.all([['close', 320], ['distant', 140]].map(([name, frequency]) => {
    const signal = Float32Array.from({ length: 1600 }, (_, i) => Math.sin(i * 2 * Math.PI * frequency / 8000) * .25);
    return writeFile(join(project, 'audio', `${name}.wav`), Buffer.from(encodeWav(signal, 8000)));
  }));
  await writeFile(join(project, 'distance_check.gspec'), `gspec 1
effect distance_check {
  timeline length=400ms
  cue at=15ms visual=ring audio=sample sample=audio/close.wav audioDistance=20px:120px farSample=audio/distant.wav
    farGain=35% filter=lowpass cutoff=1800Hz farCutoff=350Hz
}
`);
  const jobFile = join(project, 'gspec-jobs.json');
  const exportJob = { file: 'signal_relay.gspec', width: 120, height: 70, fps: 10 };
  await writeFile(jobFile, JSON.stringify({ project: '.', jobs: [exportJob,
    { ...exportJob, variant: 'backup', stems: true, groupStems: true }, { ...exportJob, preset: 'field_kit' },
    { ...exportJob, file: 'distance_check.gspec' }] }));
  const batchExit = await new Promise((resolve, reject) => {
    const child = spawn(executable, ['--batch-export', jobFile], { windowsHide: true, stdio: 'inherit' });
    const timeout = setTimeout(() => child.kill(), 40000);
    child.once('error', (error) => { clearTimeout(timeout); reject(error); });
    child.once('exit', (code) => { clearTimeout(timeout); resolve(code); });
  });
  assert.equal(batchExit, 1, 'Existing batch output should fail without interrupting the next variant');
  assert.deepEqual(await readFile(join(project, 'gspec-output', 'signal_relay.zip')), motionZip);
  const backup = storedFiles(await readFile(join(project, 'gspec-output', 'signal_relay--backup.zip')));
  assert.equal(JSON.parse(backup.get('signal_relay--backup.frames.json')).selection.variant, 'backup');
  assert.equal(backup.get('audio/stems/contact_tone.wav').toString('ascii', 0, 4), 'RIFF');
  assert.equal(backup.get('audio/groups/fx.wav').toString('ascii', 0, 4), 'RIFF');
  const fieldKit = storedFiles(await readFile(join(project, 'gspec-output', 'signal_relay--backup--field_kit.zip')));
  const fieldKitPayload = JSON.parse(fieldKit.get('signal_relay--backup--field_kit.vfx.json'));
  assert.equal(fieldKitPayload.selection.preset, 'field_kit');
  assert.equal(planRuntime(fieldKitPayload).events.find(({ name }) => name === 'contact_tone').pitch, 860);
  console.log('Batch export protected the existing ZIP and rendered the next variant and named preset.');
  const distanceFiles = storedFiles(await readFile(join(project, 'gspec-output', 'distance_check.zip')));
  const distancePayload = JSON.parse(distanceFiles.get('distance_check.vfx.json'));
  const takes = new Map(Object.entries(distancePayload.audioFiles).map(([name, path]) => {
    const bytes = distanceFiles.get(path);
    return [name, decodePCM16Wav(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))];
  }));
  assert.deepEqual([...takes.keys()], ['audio/close.wav', 'audio/distant.wav']);
  const nearPlan = planRuntime(distancePayload);
  const farPlan = planRuntime(distancePayload, { event: { listener: { x: -1000, y: -1000 } } });
  assert.equal(nearPlan.events[0].sample, 'audio/close.wav');
  assert.equal(farPlan.events[0].sample, 'audio/distant.wav');
  assertWavMatches(distanceFiles.get('distance_check.wav'), mixTimelineChannels(nearPlan, 44100, takes));
  assert.notDeepEqual(mixTimelineChannels(nearPlan, 44100, takes).left, mixTimelineChannels(farPlan, 44100, takes).left);
  console.log('The runtime ZIP keeps both distance takes and reproduces the baked WAV.');

  const name = 'prism_repeater';
  const content = await readFile(resolve(desktop, '..', 'examples', `${name}.gspec`));
  const parityJob = {
    file: `${name}.gspec`, mode: 'atlas', padding: 2, frameTimesMs: [0, 115, 330, 454, 611, 810, 1030, 1450],
    width: 120, height: 70, wavFormat: 'pcm24', measure: true, incremental: true, explainCache: true,
  };
  await writeFile(join(project, parityJob.file), content);
  const fixturePath = join(project, 'release-fixture.json');
  await writeFile(fixturePath, JSON.stringify({ project: '.', jobs: [parityJob] }));
  const result = JSON.parse(await runFixture(executable, ['--batch-export', fixturePath]));
  assert.equal(result.cached, false);
  assert.equal(result.cacheReason, 'no-verified-archive-for-fingerprint');
  const packagePath = join(project, result.output);
  const verification = JSON.parse(await runFixture(host, ['verify', packagePath]));
  assert.equal(verification.frames, 8);
  const built = storedFiles(await readFile(packagePath));
  const frames = JSON.parse(built.get(`${name}.frames.json`));
  const runtime = JSON.parse(built.get(`${name}.vfx.json`));
  assert.deepEqual(frames.frames.map(({ timeMs }) => timeMs), parityJob.frameTimesMs);
  assert.equal(frames.padding, 2);
  assert.ok(frames.renderMetrics.nonempty > 4);
  assert.ok(runtime.audioMetrics.onsetsMs.some((onset) => onset >= 454 && onset < 520));
  assert.equal(built.get(`${name}.wav`).readUInt16LE(34), 24);
  if (process.env.GSPEC_PARITY_BROWSER === '1') {
    const portableProject = join(project, 'portable');
    await mkdir(portableProject);
    await writeFile(join(portableProject, parityJob.file), content);
    const portablePlan = join(portableProject, 'jobs.json');
    await writeFile(portablePlan, JSON.stringify({ project: '.', jobs: [parityJob] }));
    const portableHost = process.env.GSPEC_PORTABLE_EXECUTABLE ?? host;
    const portableResult = JSON.parse(await runFixture(portableHost, ['export', '--timeout', '25s', portablePlan]));
    const files = storedFiles(await readFile(join(portableProject, portableResult.output)));
    const portableFrames = JSON.parse(files.get(`${name}.frames.json`));
    assert.deepEqual(portableFrames.frames.map(({ timeMs, durationMs }) => [timeMs, durationMs]),
      frames.frames.map(({ timeMs, durationMs }) => [timeMs, durationMs]));
    assert.ok(Math.abs(portableFrames.renderMetrics.meanCoverage - frames.renderMetrics.meanCoverage) < 0.01);
    assert.deepEqual(files.get(`${name}.wav`), built.get(`${name}.wav`));
    assert.deepEqual(JSON.parse(files.get(`${name}.vfx.json`)).audioMetrics, runtime.audioMetrics);
    console.log('Portable and Electron batch exports agree on frame timing, audio onsets and the PCM24 mix.');
  }
  console.log('Release fixture exported and verified a padded variable-rate atlas and PCM24 audio.');
} finally {
  if (dirname(project) !== cache || !basename(project).startsWith('desktop-smoke-')) throw new Error('Unexpected smoke project path.');
  await rm(project, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
}
