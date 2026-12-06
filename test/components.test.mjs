import assert from 'node:assert/strict';
import test from 'node:test';
import { componentImports, parseComposedSpec, projectBundleFiles } from '../runtime/components.mjs';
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
  const spec = parseComposedSpec(parent, () => part);
  const calls = [];
  const bundle = await projectBundleFiles(spec, parent, {
    readComponent: (path) => { calls.push(path); return part; },
    readSprite: (path) => { calls.push(path); return { version: 1, clip: {}, images: [] }; },
    readAudio: () => { throw new Error('A visual-only template cannot request audio'); },
  });
  assert.deepEqual(calls, ['sprite-samples/burst.sprite.json', 'components/flare.gspec']);
  const files = new Map(bundle.map(({ name, bytes }) => [name, new TextDecoder().decode(bytes)]));
  assert.deepEqual([...files.keys()], ['sprites/bundled-burst-1.sprite.json', 'components/part-1.gspec', 'composed.gspec']);
  const replay = parseComposedSpec(files.get('composed.gspec'), (path) => files.get(path));
  assert.equal(replay.cues[2].sprite, 'sprites/bundled-burst-1.sprite.json');
});
