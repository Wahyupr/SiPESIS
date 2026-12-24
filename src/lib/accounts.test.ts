import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planLinks, type Account, type Student, type Want } from './accounts.ts';

const student = (id: string, x: Partial<Student> = {}): Student => ({ id, full_name: `Siswa ${id}`, user_id: null, guardians: [], ...x });
const account = (id: string, roles: string[], student_id: string | null = null): Account => ({ id, email: `${id}@x.id`, roles, student_id });
const want = (line: number, studentId: string, role: Want['role'], email: string, x: Partial<Want> = {}): Want =>
  ({ line, studentId, role, email, name: 'Ibu Siti', password: 'abcde-fghjk', consent: true, ...x });

test('akun baru untuk siswa dan orang tuanya', () => {
  const p = planLinks([want(2, 'a', 'siswa', 'a@x.id', { name: '' }), want(2, 'a', 'orang_tua', 'siti@x.id')], [student('a')], []);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.create.map((c) => c.name), ['Siswa a', 'Ibu Siti']); // nama akun siswa = nama siswanya
  assert.equal(p.links.length, 2);
  assert.deepEqual(p.reused, []);
});

test('kakak beradik memakai satu akun orang tua', () => {
  const baru = planLinks([want(2, 'a', 'orang_tua', 'siti@x.id'), want(3, 'b', 'orang_tua', 'siti@x.id')], [student('a'), student('b')], []);
  assert.equal(baru.create.length, 1);
  assert.equal(baru.links.length, 2);
  assert.deepEqual(baru.reused, ['3 (orang tua)']);
  // Guru yang juga orang tua: akunnya dipakai, tidak perlu nama atau kata sandi.
  const guru = planLinks([want(0, 'a', 'orang_tua', 'g@x.id', { name: '', password: '' })], [student('a')], [account('g', ['guru_mapel'])]);
  assert.deepEqual([guru.errors, guru.create, guru.links.length], [[], [], 1]);
});

test('berkas yang sama diunggah lagi tidak mengubah apa pun', () => {
  const s = student('a', { user_id: 'sa', guardians: [{ user_id: 'ot', consented: true }] });
  const accounts = [account('sa', ['siswa'], 'a'), account('ot', ['orang_tua'])];
  const p = planLinks([want(2, 'a', 'siswa', 'sa@x.id'), want(2, 'a', 'orang_tua', 'ot@x.id')], [s], accounts);
  assert.deepEqual(p, { errors: [], create: [], links: [], reused: [] });
  // Persetujuan yang menyusul tetap dicatat; yang dikosongkan tidak mencabut.
  const belum = student('a', { guardians: [{ user_id: 'ot', consented: false }] });
  assert.equal(planLinks([want(2, 'a', 'orang_tua', 'ot@x.id')], [belum], accounts).links.length, 1);
  assert.equal(planLinks([want(2, 'a', 'orang_tua', 'ot@x.id', { consent: false })], [s], accounts).links.length, 0);
});

test('yang ditolak', () => {
  const accounts = [account('sb', ['siswa'], 'b'), account('g', ['guru_mapel']), account('lain', [])];
  const err = (...w: Want[]) => planLinks(w, [student('a'), student('b', { user_id: 'sb' })], accounts).errors.join();
  assert.match(err(want(2, 'zzz', 'siswa', 'a@x.id')), /baris 2, siswanya tidak ditemukan/);
  assert.match(err(want(2, 'a', 'orang_tua', '')), /email orang tua masih kosong/);
  assert.match(err(want(2, 'a', 'siswa', 'bukan-email')), /email siswa tidak valid/);
  assert.match(err(want(2, 'b', 'siswa', 'baru@x.id')), /sudah punya akun lain/);
  assert.match(err(want(2, 'a', 'siswa', 'sb@x.id')), /sudah dipakai siswa lain/);
  assert.match(err(want(2, 'a', 'siswa', 'g@x.id')), /bukan milik akun siswa/); // guru tidak berubah menjadi siswa
  assert.match(err(want(2, 'a', 'orang_tua', 'sb@x.id')), /baris 2, email sb@x.id milik akun siswa/);
  assert.match(err(want(2, 'a', 'orang_tua', 'lain@x.id')), /sekolah lain/);
  assert.match(err(want(2, 'a', 'siswa', 'x@x.id'), want(2, 'a', 'orang_tua', 'x@x.id')), /dipakai dua kali/);
  assert.match(planLinks([want(2, 'c', 'siswa', 'x@x.id'), want(3, 'c', 'siswa', 'y@x.id')], [student('c')], []).errors.join(), /baris 3, Siswa c sudah punya akun lain/);
  assert.match(err(want(2, 'a', 'orang_tua', 'x@x.id', { name: 'A' })), /nama orang tua/);
  assert.match(err(want(2, 'a', 'orang_tua', 'x@x.id', { password: 'pendek' })), /baris 2, orang tua: kata sandi minimal 10/);
  assert.equal(err(want(0, 'a', 'siswa', 'x@x.id', { password: 'pendek' })), 'Kata sandi minimal 10 karakter');
});
