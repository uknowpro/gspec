import assert from 'node:assert/strict';
import test from 'node:test';
import backend from '../desktop/backend.cjs';

test('desktop only accepts its sidecar loopback address', () => {
  assert.equal(backend.checkedOrigin('http://127.0.0.1:31333'), 'http://127.0.0.1:31333');
  for (const url of ['https://127.0.0.1:31333', 'http://example.org:31333', 'http://127.0.0.1:31333/file', 'http://user@127.0.0.1:31333']) {
    assert.throws(() => backend.checkedOrigin(url), /invalid local address/);
  }
});
