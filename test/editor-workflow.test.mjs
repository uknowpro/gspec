import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSpec } from '../runtime/spec.mjs';
import { planTimeline } from '../runtime/timeline.mjs';
import { placementSettings, unprojectPreviewPoint } from '../web/authoring.mjs';
import { audioPeaks } from '../runtime/quality.mjs';
import { opticsAt } from '../runtime/optics.mjs';
import { sliceSpriteSheet } from '../web/sprite-project.mjs';
import { snapPlayhead } from '../web/editor-tools.mjs';
import { foldedSource, renameComponentMarkerReferences, renameEffectSymbol, sourceBlockEdit, sourceOutline, symbolAt } from '../web/source-navigation.mjs';

const authored = `gspec 1
effect "editor" {
  timeline {
    length = 400ms
  }
  input "amount" {
    unit    = px
    min     = 1
    max     = 40
    default = 15
  }
  marker "contact" {
    at = 80ms
  }
  cue "ring" {
    timing {
      at   = 0ms
      sync = @contact
    }
    visual "ring" {
      size = input.amount // keep input.amount
    }
  }
  cue "trail" {
    timing {
      at = 100ms
    }
    visual "trail" {
    }
  }
}
`;

test('the outline folds nested blocks and edits whole sibling blocks', () => {
  const blocks = sourceOutline(authored);
  const cue = blocks.find(({ name }) => name === 'ring');
  assert.equal(cue.depth, 1);
  assert.match(foldedSource(authored, blocks, new Set([cue.id])), /cue "ring" \{ … \}/);
  const cursor = authored.indexOf('cue "trail"');
  const selection = sourceBlockEdit(authored, cursor, 'select');
  assert.match(authored.slice(selection.from, selection.to), /^  cue "trail"/);
  const copy = sourceBlockEdit(authored, cursor, 'duplicate');
  assert.deepEqual(parseSpec(copy.source).cues.map(({ name }) => name), ['ring', 'trail', 'trail_2']);
  const moved = sourceBlockEdit(authored, cursor, 'up');
  assert.deepEqual(parseSpec(moved.source).cues.map(({ name }) => name), ['trail', 'ring']);
});

test('renaming a binding updates code references and keeps comments and render settings', () => {
  const input = symbolAt(authored, authored.indexOf('input.amount') + 'input.'.length);
  assert.equal(input.name, 'amount');
  assert.equal(input.references.length, 1);
  const renamed = renameEffectSymbol(authored, input, 'radius');
  assert.match(renamed, /input.radius \/\/ keep input.amount/);
  const marker = symbolAt(renamed, renamed.indexOf('@contact') + 2);
  const result = parseSpec(renameEffectSymbol(renamed, marker, 'touch'));
  assert.equal(result.cues[0].sync, '@touch');
  assert.equal(planTimeline(result).events.find(({ name }) => name === 'ring').size, 15);
  assert.equal(planTimeline(result).events.find(({ name }) => name === 'ring').time, 80);
});

test('a component marker rename rewrites only the references belonging to its import', () => {
  const source = `effect caller {
  timeline length=400ms
  use path=parts/impact.gspec as=one sync=@contact
  use path=parts/other.gspec as=other sync=@contact
  cue name=ring sync=@one_contact visual=ring
  cue name=trail sync=@other_contact visual=trail // @one_contact
}`;
  const renamed = renameComponentMarkerReferences(source, 'parts/impact.gspec', 'contact', 'touch');
  assert.match(renamed, /sync=@one_touch/);
  assert.match(renamed, /sync=@other_contact visual=trail \/\/ @one_contact/);
});

test('direct placement accounts for camera rotation and a rotated anchor', () => {
  const point = unprojectPreviewPoint({ x: 180, y: 120 }, { width: 360, height: 200 },
    { scale: 2, strength: 1, key: { x: 3, y: -2, angle: 90 } });
  assert.deepEqual(point, { x: 193, y: 98 });
  const event = { x: 188, y: 100, anchorX: 185, anchorY: 98, facingOffset: 135, placementFacing: 90 };
  assert.deepEqual(placementSettings(point, event, 'offset'), { offsetX: '0px', offsetY: '-8px' });
  assert.deepEqual(placementSettings({ x: 188, y: 110 }, event, 'direction'), { direction: '-45deg' });
});

test('audio peaks and the authored frame grid participate in snapping', () => {
  const left = new Float32Array(90);
  const right = new Float32Array(90);
  left[13] = 0.8;
  right[52] = -0.9;
  const audioTimes = audioPeaks(left, right, 1000);
  assert.deepEqual(audioTimes, [.013, .052]);
  assert.equal(snapPlayhead(.049, 1, { frame: true, fps: 24, audioTimes, markerTimes: [.054] }), .052);
  assert.equal(snapPlayhead(.049, 1, { frame: true, fps: 24 }), 1 / 24);
});

test('browser sprite slicing respects irregular cells and joins small internal gaps', () => {
  const data = new Uint8ClampedArray(21 * 17 * 4);
  for (const [x, y, w, h] of [[1, 1, 3, 7], [5, 1, 2, 4], [14, 2, 5, 3], [2, 12, 9, 4]]) {
    for (let row = y; row < y + h; row++) for (let column = x; column < x + w; column++) data[(row * 21 + column) * 4 + 3] = 180;
  }
  const cells = sliceSpriteSheet({ width: 21, height: 17, data }, 25, 2);
  assert.deepEqual(cells.map(({ x, y, width, height, duration }) => [x, y, width, height, duration]),
    [[1, 1, 6, 7, 40], [14, 2, 5, 3, 40], [2, 12, 9, 4, 40]]);
});

test('breath density is keyed independently and attached particles combine time, travel, and a mask', () => {
  const effect = parseSpec(`effect optics {
    timeline length=600ms
    motion name=move target=origin
    pose motion=move at=0ms x=0px y=0px
    pose motion=move at=400ms x=80px y=0px
    joint name=tip motion=move
    cue name=trail at=0ms lifetime=90ms count=8 every=50ms minTravel=18px target=attached anchor=tip follow=false
      visual=particles areaStencil=sprites/region.sprite.json areaWidth=100px areaHeight=30px
    cue name=plume at=0ms lifetime=500ms visual=flame flameLength=130px flameWidth=30px breathDensity=100%
    key cue=plume property=breathDensity at=100ms value=50%
    key cue=plume property=breathDensity at=300ms value=150%
  }`);
  const scene = { origin: { x: 70, y: 20 }, areaMasks: { 'sprites/region.sprite.json': { width: 4, height: 1, alpha: [0, 0, 0, 255] } } };
  const plan = planTimeline(effect, scene);
  const trail = plan.events.filter(({ name }) => name === 'trail');
  assert.deepEqual(trail.map(({ time, x }) => [time, x]), [[150, 100]]);
  const [short] = opticsAt(plan, 100);
  const [thick] = opticsAt(plan, 300);
  assert.equal(short.width, thick.width);
  assert.deepEqual([short.density, thick.density], [50, 150]);
});
