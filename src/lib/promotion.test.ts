import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextClassName } from './promotion.ts';

test('nama kelas naik tingkat', () => {
  assert.equal(nextClassName('VII A', 7, 1), 'VIII A');
  assert.equal(nextClassName('VIII-C', 8, 1), 'IX-C');
  assert.equal(nextClassName('X IPA 1', 10, 1), 'XI IPA 1');
  assert.equal(nextClassName('XI IPS 2', 11, 1), 'XII IPS 2');
  assert.equal(nextClassName('Kelas 7B', 7, 1), 'Kelas 8B');
  assert.equal(nextClassName('vii a', 7, 1), 'VIII a');
});

test('pindah semester, nama tak dikenal, dan batas tingkat', () => {
  assert.equal(nextClassName('IX C', 9, 0), 'IX C');
  assert.equal(nextClassName('Mawar', 3, 1), null);
  assert.equal(nextClassName('XII IPA 1', 12, 1), null);
  assert.equal(nextClassName('17 A', 1, 1), null);
});
