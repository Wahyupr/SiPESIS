import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanGenerated, gradesFor } from './questions.ts';

test('pilihan ganda: soal utuh diterima, yang rusak dibuang', () => {
  const raw = [
    { pertanyaan: ' 2 + 2 = ? ', pilihan: ['3', '4', '5', '6'], jawaban_benar: 1, pembahasan: 'Penjumlahan' },
    { pertanyaan: 'Indeks di luar', pilihan: ['a', 'b'], jawaban_benar: 2 },
    { pertanyaan: 'Pilihan kosong', pilihan: ['a', ' ', 'c'], jawaban_benar: 0 },
    { pertanyaan: 'Satu pilihan', pilihan: ['a'], jawaban_benar: 0 },
    { pertanyaan: 'Indeks pecahan', pilihan: ['a', 'b'], jawaban_benar: 0.5 },
    { pertanyaan: '', pilihan: ['a', 'b'], jawaban_benar: 0 },
    'bukan objek', null,
  ];
  assert.deepEqual(cleanGenerated(raw, 'pilihan_ganda', 20), [
    { body: '2 + 2 = ?', options: ['3', '4', '5', '6'], correct: 1, answer: 'Penjumlahan' },
  ]);
});

test('esai: pilihan diabaikan, kunci jawaban opsional, jumlah dibatasi', () => {
  const raw = [
    { pertanyaan: 'Jelaskan fotosintesis', kunci_jawaban: 'Cahaya, klorofil', pilihan: ['x'] },
    { pertanyaan: 'Soal kedua' },
    { pertanyaan: 'Soal ketiga' },
  ];
  assert.deepEqual(cleanGenerated(raw, 'esai', 2), [
    { body: 'Jelaskan fotosintesis', options: null, correct: null, answer: 'Cahaya, klorofil' },
    { body: 'Soal kedua', options: null, correct: null, answer: null },
  ]);
  assert.deepEqual(cleanGenerated({ soal: [] }, 'esai', 5), []);
});

test('tingkat kelas menurut jenjang sekolah', () => {
  for (const level of ['SMP', 'MTS']) assert.deepEqual(gradesFor(level), [7, 8, 9], level);
  for (const level of ['SMA', 'MA', 'SMK']) assert.deepEqual(gradesFor(level), [10, 11, 12], level);
});
