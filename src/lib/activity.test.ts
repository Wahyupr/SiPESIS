import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, percent } from './activity.ts';

test('waktu relatif', () => {
  const now = new Date('2026-12-22T10:00:00Z');
  const min = (n: number) => ago(new Date(now.getTime() - n * 60_000), now);
  assert.equal(min(0), 'baru saja');
  assert.equal(min(-3), 'baru saja'); // jam server dan database bisa selisih
  assert.equal(min(5), '5 menit yang lalu');
  assert.equal(min(119), '1 jam yang lalu');
  assert.equal(min(1440), 'kemarin');
  assert.equal(min(1440 * 65), '2 bulan yang lalu');
});

test('persen tidak membulatkan ke 100 sebelum selesai', () => {
  assert.equal(percent(0, 0), 0);
  assert.equal(percent(125, 126), 99);
  assert.equal(percent(126, 126), 100);
});
