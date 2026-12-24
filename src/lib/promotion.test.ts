import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextClassName, parsePlan } from './promotion.ts';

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

test('rencana kenaikan dari browser', () => {
  const [s, s2, k] = ['1', '2', '3'].map((n) => `00000000-0000-4000-8000-00000000000${n}`) as [string, string, string];
  const plan = (create: unknown, moves: unknown) => parsePlan(JSON.stringify({ create, moves }));
  const tkj = { key: 'new:1', name: ' XI  TKJ 1 ', level: 11 };
  // Satu kelas asal boleh tersebar ke kelas yang sudah ada dan kelas baru.
  assert.deepEqual(plan([tkj], [[s, k], [s2, 'new:1']]), { create: [{ key: 'new:1', name: 'XI TKJ 1', level: 11 }], moves: [[s, k], [s2, 'new:1']] });
  assert.equal(plan([], [[s, 'new:1']]), null);          // kelas tujuan tidak dikenal
  assert.equal(plan([], [[s, k], [s, k]]), null);        // siswa ganda
  assert.equal(plan([{ ...tkj, level: 13 }], []), null);
  assert.equal(plan([{ ...tkj, name: 'A, B' }], []), null);
  assert.equal(parsePlan('null'), null);
  assert.equal(parsePlan('{'), null);
});
