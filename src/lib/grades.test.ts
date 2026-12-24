import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBelow, isChanged, matchScores, parseScore, usedScore } from './grades.ts';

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

test('sel berubah dibanding nilai tersimpan (penanda "belum disimpan")', () => {
  assert.equal(isChanged('', undefined), false);
  assert.equal(isChanged('80,50', 80.5), false); // ditulis beda, angkanya sama
  assert.equal(isChanged('0', 0), false);
  assert.equal(isChanged('', 80), true);         // dihapus
  assert.equal(isChanged('81', 80), true);
  assert.equal(isChanged('80', undefined), true); // baru diisi
  assert.equal(isChanged('105', undefined), true); // tidak sah tetap ditandai
});

test('remedial: yang dipakai nilai tertinggi, nilai awal tidak pernah turun', () => {
  assert.equal(usedScore(60), 60);
  assert.equal(usedScore(60, null), 60);
  assert.equal(usedScore(60, 75), 75);
  assert.equal(usedScore(60, 40), 60);
  assert.equal(usedScore(0, 0), 0);
});

test('KKTP: tepat di batas sudah tuntas, kolom tanpa KKTP tidak punya batas', () => {
  assert.equal(isBelow(74.99, 75), true);
  assert.equal(isBelow(75, 75), false);
  assert.equal(isBelow(0, null), false);
});

const file = (rows: [string, ...string[]][], cols = ['a1', 'a2']) => ({
  cols: cols.map((id) => ({ id, label: id })), missing: [],
  rows: rows.map(([id, ...scores], i) => ({ line: i + 2, id, name: `Nama ${id}`, scores })),
});
const match = (f: ReturnType<typeof file>) => matchScores(f, ['s1', 's2', 's3'], ['a1', 'a2']);

test('nilai dari Excel: kosong dilewati, koma dan hasil rumus diterima, 0 tetap nilai', () => {
  assert.deepEqual(match(file([['s1', '85,5', ''], ['s2', '85.33333333333333', '0'], ['s3', '', ' ']])),
    { cells: { 'a1:s1': 85.5, 'a1:s2': 85.33, 'a2:s2': 0 }, errors: [] });
});

test('nilai dari Excel: file kelas atau mapel lain ditolak utuh', () => {
  const r = match(file([['s1', '80', '90']], ['a1', 'lain']));
  assert.deepEqual(r.cells, {});
  assert.match(r.errors[0]!, /"lain" bukan bagian dari kelas dan mapel ini/);
});

test('nilai dari Excel: baris salah disebut nomornya', () => {
  const { errors } = match(file([['s1', '101', 'abc'], ['x', '80', ''], ['', '', ''], ['s2', '70', ''], ['s2', '75', '']]));
  assert.deepEqual(errors, [
    'baris 2 (Nama s1): "101" bukan nilai 0–100', 'baris 2 (Nama s1): "abc" bukan nilai 0–100',
    'baris 3 (Nama x) bukan siswa kelas ini', 'baris 6 (Nama s2) tertulis dua kali',
  ]);
});
