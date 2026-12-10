import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScore } from './grades.ts';

test('nilai sah: kosong, bulat, desimal koma/titik, batas 0 dan 100', () => {
  assert.equal(parseScore(''), null);
  assert.equal(parseScore('  '), null);
  assert.equal(parseScore('0'), 0);
  assert.equal(parseScore('85'), 85);
  assert.equal(parseScore('85,5'), 85.5);
  assert.equal(parseScore(' 72.25 '), 72.25);
  assert.equal(parseScore('100'), 100);
});

test('nilai tidak sah', () => {
  for (const v of ['100.01', '101', '-1', '1e2', '85.555', 'abc', '8 5', '.5', '0x10']) {
    assert.equal(parseScore(v), undefined, v);
  }
});
