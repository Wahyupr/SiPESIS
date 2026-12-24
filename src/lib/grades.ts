/** Jenis penilaian (enum assessment_kind di migrasi 005) dan labelnya. */
export const KIND_LABEL: Record<string, string> = { formatif: 'Formatif', sumatif: 'Sumatif', pts: 'PTS', pas: 'PAS' };

/**
 * Angka dari formulir nilai/bobot: '' = kosong (null), selain itu 0–100 dengan paling banyak 2 desimal
 * (koma atau titik, sesuai numeric(5,2)). undefined = tidak valid.
 */
export function parseScore(raw: string): number | null | undefined {
  const v = raw.trim().replace(',', '.');
  if (v === '') return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) return undefined;
  const n = Number(v);
  return n <= 100 ? n : undefined;
}

export const fmtNum = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Nilai yang masuk nilai akhir dan rapor: yang tertinggi dari nilai awal dan remedial. Di SQL: GREATEST(value, remedial). */
export const usedScore = (value: number, remedial?: number | null) => Math.max(value, remedial ?? 0);

/** Di bawah KKTP kolomnya? Kolom tanpa KKTP tidak punya batas. */
export const isBelow = (score: number, kktp: number | null) => kktp != null && score < kktp;

/** Isian sel beda dari nilai tersimpan? Aturannya sama dengan saveGrades; isian tidak sah dihitung berubah. */
export const isChanged = (raw: string, saved: number | undefined) => parseScore(raw) !== (saved ?? null);

/** Kolom file nilai: bernomor, karena dua kolom boleh bernama sama. */
export const scoreLabel = (a: { name: string; kind: string }, i: number) => `${i + 1}. ${a.name} (${KIND_LABEL[a.kind] ?? a.kind})`;

/** Isi file nilai atau blok tempelan. missing = kolom yang sudah tidak ada di file; scores sejajar dengan cols. */
export type GradeFile = {
  cols: { id: string; label: string }[]; missing: string[];
  rows: { line: number; id: string; name: string; scores: string[] }[];
};

/**
 * Cocokkan isi Excel dengan siswa dan kolom yang sedang terbuka: `${assessmentId}:${studentId}` -> nilai.
 * Sel kosong dilewati (bukan menghapus nilai). Hasil rumus seperti 85,3333 dibulatkan ke 2 desimal.
 */
export function matchScores(file: GradeFile, students: string[], assessments: string[]): { cells: Record<string, number>; errors: string[] } {
  const cells: Record<string, number> = {}, errors: string[] = [];
  const alien = file.cols.find((c) => !assessments.includes(c.id));
  if (alien) return { cells, errors: [`kolom "${alien.label}" bukan bagian dari kelas dan mapel ini. Pastikan filenya benar, atau unduh lagi dari halaman ini`] };
  const seen = new Set<string>();
  for (const r of file.rows) {
    const who = `baris ${r.line}${r.name && ` (${r.name})`}`;
    if (!r.scores.some((v) => v.trim())) continue;
    if (!students.includes(r.id)) { errors.push(`${who} bukan siswa kelas ini`); continue; }
    if (seen.has(r.id)) { errors.push(`${who} tertulis dua kali`); continue; }
    seen.add(r.id);
    file.cols.forEach((c, i) => {
      const raw = r.scores[i]!.trim().replace(',', '.');
      const v = parseScore(/^\d+\.\d{3,}$/.test(raw) ? String(Math.round(Number(raw) * 100) / 100) : raw);
      if (v === undefined) errors.push(`${who}: "${r.scores[i]!.trim().slice(0, 12)}" bukan nilai 0–100`);
      else if (v !== null) cells[`${c.id}:${r.id}`] = v;
    });
  }
  return { cells, errors };
}
