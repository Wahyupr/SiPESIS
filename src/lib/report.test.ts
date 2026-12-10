import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDays, summarize } from './report.ts';

test('hari tidak hadir: kosong = 0, bulat 0–200', () => {
  assert.equal(parseDays(''), 0);
  assert.equal(parseDays(' 3 '), 3);
  assert.equal(parseDays('200'), 200);
  for (const v of ['201', '-1', '1.5', 'abc', '1e2']) assert.equal(parseDays(v), undefined, v);
});

const it = (name: string, kind: string, value: number, weight = 1) => ({ name, kind, value, weight });

test('nilai akhir: rata-rata berbobot, dibulatkan .5 ke atas, tanpa galat desimal', () => {
  assert.equal(summarize([]).score, null);
  assert.equal(summarize([it('A', 'sumatif', 80), it('B', 'pas', 90, 3)]).score, 88); // 87,5
  assert.equal(summarize([it('A', 'sumatif', 84.5)]).score, 85);
  assert.equal(summarize([it('A', 'sumatif', 84.49)]).score, 84);
  assert.equal(summarize([it('A', 'formatif', 70.1, 0.3), it('B', 'sumatif', 80.2, 0.7)]).score, 77); // 77,17
});

test('deskripsi dari formatif/sumatif tertinggi dan terendah; PTS/PAS diabaikan', () => {
  const s = summarize([it('Bilangan bulat', 'formatif', 92), it('Aljabar', 'sumatif', 70), it('PAS', 'pas', 40)]);
  assert.equal(s.desc, 'Menunjukkan penguasaan yang baik dalam Bilangan bulat. Perlu peningkatan dalam Aljabar.');
  assert.equal(summarize([it('Puisi', 'sumatif', 80), it('Pantun', 'formatif', 80)]).desc,
    'Menunjukkan penguasaan yang baik dalam Puisi.');
  assert.equal(summarize([it('PTS', 'pts', 80)]).desc, '');
});
