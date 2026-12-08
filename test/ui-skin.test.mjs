import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileDocument, renamePackAsset } from '../runtime/pack.mjs';
import { progressMask, skinResources, slices, widgetLabel } from '../runtime/ui-skin.mjs';
import { packBrowserImages } from '../web/generated-pack-images.mjs';

const source = readFileSync(new URL('../examples/relay_console.gspec', import.meta.url), 'utf8');
const pack = compileDocument(source);
const skin = pack.skins.get('dashboard');

test('the frosted HUD keeps its portrait, inventory charm and hazard shapes as separate localized assets', () => {
  const kit = compileDocument(readFileSync(new URL('../examples/frost_field_kit.gspec', import.meta.url), 'utf8'));
  const ui = kit.skins.get('field-hud');
  assert.equal(widgetLabel(ui.widgets.portrait, 'ko'), '서리술사');
  assert.equal(widgetLabel(ui.widgets.bag, 'en-US'), 'Frost charm');
  assert.notEqual(ui.widgets.warning.sprite, ui.widgets.bag.sprite);
  assert.deepEqual([kit.assets.get('portrait').image.width, kit.assets.get('charm').image.width], [112, 40]);
});

test('UI widgets bind five sprite states and optional motion and sounds independently', () => {
  assert.equal(Object.keys(skin.widgets).length, 11);
  const { activate, loader, warning, dialogue } = skin.widgets;
  assert.deepEqual(new Set(Object.keys(activate.states)), new Set(['normal', 'hover', 'pressed', 'disabled', 'focus']));
  assert.equal(new Set(Object.values(activate.states)).size, 5);
  assert.equal(activate.sound, 'confirm');
  assert.equal(loader.motion, 'load_spin');
  assert.equal(warning.sound, 'warning');
  assert.equal(dialogue.kind, 'panel');
  assert.deepEqual([...skinResources(skin).timed], ['confirm', 'load_spin', 'warning']);
  assert.throws(() => compileDocument(source.replace('hover = action_hover', 'hover = missing')), /Choose a sprite for hover/);
  const renamed = compileDocument(renamePackAsset(source, 'action_hover', 'hover_state'));
  assert.equal(renamed.skins.get('dashboard').widgets.activate.states.hover, 'hover_state');
});

test('nine-slice scales corners separately from center and progress masks keep shape', () => {
  const { width, height, border } = pack.assets.get('console_frame').image;
  assert.equal(slices(width, height, border, 210, 92).length, 9);
  assert.deepEqual(slices(width, height, border, 210, 92)[0].destination, [0, 0, 14, 14]);
  assert.deepEqual(slices(width, height, border, 310, 113, 2)[0].destination, [0, 0, 28, 28]);
  assert.ok(slices(width, height, border, 10, 8, 2).every(({ destination }) =>
    destination[0] + destination[2] <= 10 && destination[1] + destination[3] <= 8));
  const ring = progressMask(68, 68, 'ring', 25, 8);
  const alpha = (x, y) => ring[(y * 68 + x) * 4 + 3];
  assert.equal(alpha(56, 10), 255);
  assert.equal(alpha(34, 34), 0);
  assert.equal(alpha(10, 56), 0);
  const linear = progressMask(100, 24, 'linear', 50);
  assert.equal(linear.filter((value, index) => index % 4 === 3 && value === 255).length, 1200);
});

test('generated sprite layers carry their raster extent into motion preview and baking', () => {
  const document = globalThis.document;
  const ImageData = globalThis.ImageData;
  globalThis.document = { createElement: () => ({ getContext: () => ({ putImageData() {} }) }) };
  globalThis.ImageData = class {};
  try {
    const path = 'pack-sprites/loading_glyph.sprite.json';
    const sprite = packBrowserImages(pack, {}, new Map()).sprites([path], new Map()).get(path);
    assert.equal(sprite.extent, 48);
    assert.equal(sprite.clip.frames[0].width, 48);
  } finally {
    globalThis.document = document;
    globalThis.ImageData = ImageData;
  }
});

test('widget labels prefer the most specific locale and then the authored fallback', () => {
  const widget = { labels: { ko: '시작', 'ko-kr': '게임 시작', zh: '开始', 'zh-hant': '開始', en: 'Start' } };
  assert.equal(widgetLabel(widget, 'KO_kr'), '게임 시작');
  assert.equal(widgetLabel(widget, 'ko-KP'), '시작');
  assert.equal(widgetLabel(widget, 'zh-Hant-TW'), '開始');
  assert.equal(widgetLabel(widget, 'fr-CA'), 'Start');
  assert.equal(widgetLabel({ labels: { ko: '시작' } }, 'fr'), '시작');
});
