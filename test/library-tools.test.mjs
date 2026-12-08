import assert from 'node:assert/strict';
import test from 'node:test';
import { applyWorkspaceProfile, matchesTemplate, workspaceProfile } from '../web/library-tools.mjs';

test('a template search combines genre, range, camera, audio and engine requirements', () => {
  const name = 'projected_frost';
  const entry = { title: 'Projected frost', scene: 'depth-stage' };
  const groups = { area: ['Area', [name]], skills: ['Skills', [name]] };
  const filters = { genre: 'action', range: 'area', view: 'side', audio: 'yes', engine: 'compositing' };
  assert.equal(matchesTemplate(name, entry, groups, filters, 'audio "wind" { gain = 25% }'), true);
  assert.equal(matchesTemplate(name, entry, groups, filters, 'audio = none'), false);
  assert.equal(matchesTemplate(name, entry, groups, { ...filters, view: 'top' }, 'audio "wind" {}'), false);
});

test('workspace profiles reuse document-relative keys, recent files and size profiles across editions', () => {
  const source = { last: 'file:effects/beam.gspec', documents: { 'file:effects/beam.gspec': {}, 'sample:/examples/tide_katana.gspec': {} },
    outputSizes: { 'file:effects/beam.gspec': { game: { width: '720', height: '360', fps: '30', pivotX: '', pivotY: '-12' } } } };
  const transfer = workspaceProfile(source, { appearance: 'contrast' });
  const destination = {};
  const { recent, appearance } = applyWorkspaceProfile(destination, JSON.parse(JSON.stringify(transfer)));
  assert.deepEqual(recent, ['file:effects/beam.gspec', 'sample:/examples/tide_katana.gspec']);
  assert.equal(appearance, 'contrast');
  assert.deepEqual(destination, source);
  assert.throws(() => applyWorkspaceProfile(destination, { ...transfer, recent: ['file:../beam.gspec'] }), /workspace profile/);
});
