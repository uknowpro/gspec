import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { componentImports, extractComponent, inspectDependencyLock, isolateCues, missingComponentPaths, parseComposedSpec, projectBundleFiles } from '../runtime/components.mjs';
import { formatEffectBlocks } from '../runtime/spec-authoring.mjs';
import { parseSpec } from '../runtime/spec.mjs';
import { planRuntime, serializeRuntime } from '../runtime/runtime.mjs';

const parent = `gspec 1
effect composed {
  timeline length=2000ms
  marker name=hit at=630ms
  use path=components/flare.gspec as=first sync=@hit
  use as=second
    path=components/flare.gspec sync=@hit
  cue at=10ms visual=glow
}`;
const part = `gspec 1
effect flare {
  template phase=impact tags=fire,爆発
  timeline length=600ms
  input name=base default=20 min=10 max=30 unit=px
  derive name=radius unit=px value=$base*2
  cue name=blast at=35ms visual=sprite sprite=sprite-samples/burst.sprite.json size=$radius
  key cue=blast property=opacity at=200ms value=38%
}`;

test('shared components attach independently to one marker and keep their own parameter namespaces', () => {
  const spec = parseComposedSpec(parent, (path) => path === 'components/flare.gspec' ? part : undefined);
  const runtime = serializeRuntime(spec, { scene: { impact: { x: 113, y: 82 } } });
  const impacts = planRuntime(runtime, { inputs: { first_base: 26 } }).events.filter(({ name }) => name?.endsWith('_blast'));
  assert.equal(impacts.length, 2);
  assert.deepEqual(impacts.map(({ time, x, y, size }) => [time, x, y, size]), [[665, 113, 82, 52], [665, 113, 82, 40]]);
  assert.ok(impacts.every((event) => !event.component));
  assert.equal(spec.cues[1].component.path, 'components/flare.gspec');
  assert.throws(() => componentImports(parent.replace('components/flare.gspec', '../flare.gspec')), /경로/);
});

test('editable bundles copy only referenced media and rewrite the two uses to a single local component', async () => {
  for (const [root, component] of [[parent, part], [formatEffectBlocks(parent), formatEffectBlocks(part)]]) {
    const spec = parseComposedSpec(root, () => component);
    const calls = [];
    const bundle = await projectBundleFiles(spec, root, {
      readComponent: (path) => { calls.push(path); return component; },
      readSprite: (path) => { calls.push(path); return { version: 1, clip: {}, images: [] }; },
      readAudio: () => { throw new Error('A visual-only template cannot request audio'); },
    });
    assert.deepEqual(calls, ['sprite-samples/burst.sprite.json', 'components/flare.gspec']);
    const files = new Map(bundle.map(({ name, bytes }) => [name, new TextDecoder().decode(bytes)]));
    assert.deepEqual([...files.keys()], ['sprites/bundled-burst-1.sprite.json', 'components/part-1.gspec', 'composed.gspec']);
    const replay = parseComposedSpec(files.get('composed.gspec'), (path) => files.get(path));
    assert.equal(replay.cues[2].sprite, 'sprites/bundled-burst-1.sprite.json');
  }
});

test('editable scene bundles preserve their authored cast without depending on bundled sample assets', async () => {
  const source = await readFile(new URL('../examples/patrol_scene.gspec', import.meta.url), 'utf8');
  const files = await projectBundleFiles(parseSpec(source), source, {
    readComponent: (path) => { throw new Error('Unexpected component ' + path); },
    readSprite: (path) => ({ path }),
    readAudio: (path) => { throw new Error('Unexpected audio ' + path); },
  });
  const root = files.find(({ name }) => name === 'patrol_scene.gspec');
  const restored = parseSpec(new TextDecoder().decode(root.bytes));
  const castPaths = restored.demoScenes.flatMap(({ cast }) => cast.map(({ sprite }) => sprite));
  assert.ok(castPaths.every((path) => path.startsWith('sprites/bundled-') && files.some(({ name }) => name === path)));
  assert.ok(castPaths.length > 0);
});

test('nested attachments expose relative markers and preserve locked dependencies after bundling', async () => {
  const unbundled = `gspec 1
effect assembled {
  timeline length=2s
  marker name=land at=800ms
  use path=components/outer.gspec as=combo sync=@land inputs=width:48
  cue name=after at=0ms sync=@combo_tail visual=glow
}`;
  const outer = `gspec 1
effect outer {
  template phase=impact
  timeline length=700ms fps=25
  input name=width default=30 min=20 max=60 unit=px
  marker name=tail at=5f
  cue name=burst at=0ms visual=ring size=$width
  use path=components/inner.gspec as=follow sync=@tail inputs=power:39
}`;
  const inner = `gspec 1
effect inner {
  template phase=tail
  timeline length=500ms
  input name=power default=25 min=10 max=50 unit=px
  cue name=embers at=30ms visual=ring size=$power
}`;
  const files = new Map([['components/outer.gspec', outer], ['components/inner.gspec', inner]]);
  assert.deepEqual(missingComponentPaths(unbundled, (path) => path.endsWith('outer.gspec') ? outer : undefined), ['components/inner.gspec']);
  const effect = parseComposedSpec(unbundled, (path) => files.get(path));
  const plan = planRuntime(serializeRuntime(effect));
  assert.deepEqual(plan.events.map(({ name, time, size }) => [name, time, size]), [
    ['combo_burst', 800, 48], ['after', 1000, 16], ['combo_follow_embers', 1030, 39],
  ]);
  const bundle = await projectBundleFiles(effect, unbundled, { readComponent: (path) => files.get(path), lock: true });
  const contents = new Map(bundle.map(({ name, bytes }) => [name, bytes]));
  const read = (path) => new TextDecoder().decode(contents.get(path));
  const replay = parseComposedSpec(read('assembled.gspec'), read);
  assert.equal(replay.cues.length, 3);
  assert.match(read('components/part-1.gspec'), /path=components\/part-2.gspec/);
  const lock = JSON.parse(read('gspec-lock.json'));
  assert.deepEqual((await inspectDependencyLock(lock, (path) => contents.get(path))).map(({ status }) => status), ['same', 'same', 'same']);
  contents.set('components/part-2.gspec', Uint8Array.of(1));
  assert.equal((await inspectDependencyLock(lock, (path) => contents.get(path)))[1].status, 'changed');
  assert.throws(() => parseComposedSpec(unbundled, () => outer.replace('components/inner.gspec', 'components/outer.gspec')), /순환/);
  assert.throws(() => parseComposedSpec(unbundled, () => outer.replace('phase=impact', 'phase=impact requires=anchor')), /anchor/);
});

test('cue copying keeps links and extraction rebases selected phases', () => {
  const original = `gspec 1
effect craft {
  timeline length=1s
  marker name=hit at=300ms
  cue name=first at=0ms sync=@hit target=impact visual=ring
  cue name=second at=350ms target=impact audio=bell
  cue name=ignored at=370ms audio=impact
}`;
  const picked = isolateCues(original, ['first', 'second']);
  const plan = planRuntime(serializeRuntime(parseSpec(picked)));
  assert.deepEqual(plan.events.map(({ time }) => time), [300, 350]);
  const part = parseSpec(extractComponent(original, ['first', 'second'], 'impact'));
  assert.equal(part.template.phase, 'impact');
  assert.deepEqual(part.cues.map(({ at }) => at), [0, 50]);
});

test('preset overlays retain inherited variants and prioritize local input values', () => {
  const effect = parseSpec(`gspec 1
effect palette {
  timeline length=600ms
  input name=size default=28 min=5 max=60 unit=px
  input name=tint type=color default=#AAAAAA
  cue name=wave at=0ms visual=ring size=$size color=$tint opacity=70%
  variant name=strong cue=wave opacity=95%
  preset name=height variant=strong inputs=size:44
  preset name=cool inputs=tint:#96ACFF
  preset name=combined extends=height overlays=cool inputs=size:37
}`);
  const output = planRuntime(serializeRuntime(effect), { preset: 'combined' });
  assert.deepEqual([output.events[0].size, output.events[0].color, output.events[0].opacity], [37, '#96ACFF', 0.95]);
});
