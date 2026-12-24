/** Jenis soal bank soal (enum question_type di migrasi 007). */
export const TYPE_LABEL: Record<string, string> = { pilihan_ganda: 'Pilihan ganda', esai: 'Esai' };
export type QuestionType = 'pilihan_ganda' | 'esai';
export const LETTERS = ['A', 'B', 'C', 'D', 'E'];
export const MAX_AI_QUESTIONS = 20;

/** Tingkat kelas yang ditawarkan menurut jenjang sekolah; SMA/MA/SMK memakai 5 pilihan jawaban, SMP/MTs 4. */
export const gradesFor = (level: string) => (level === 'SMP' || level === 'MTS' ? [7, 8, 9] : [10, 11, 12]);
export const optionCountFor = (grade: number) => (grade >= 10 ? 5 : 4);

export interface CleanQuestion { body: string; options: string[] | null; correct: number | null; answer: string | null }

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim().length <= max ? v.trim() : '');

/**
 * Keluaran AI tidak dipercaya: ambil hanya soal yang utuh dan sesuai batas tabel bank_questions.
 * Soal pilihan ganda dengan pilihan kosong/terlalu panjang atau indeks jawaban di luar daftar dibuang, bukan diperbaiki.
 */
export function cleanGenerated(raw: unknown, type: QuestionType, max: number): CleanQuestion[] {
  if (!Array.isArray(raw)) return [];
  const out: CleanQuestion[] = [];
  for (const item of raw) {
    if (out.length >= max) break;
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const body = text(o.pertanyaan, 2000);
    if (!body) continue;
    const answer = text(type === 'esai' ? o.kunci_jawaban : o.pembahasan, 4000) || null;
    if (type === 'esai') { out.push({ body, options: null, correct: null, answer }); continue; }
    const opts = Array.isArray(o.pilihan) ? o.pilihan.map((p) => text(p, 300)) : [];
    const c = o.jawaban_benar;
    if (opts.length < 2 || opts.length > 5 || opts.some((p) => !p)) continue;
    if (typeof c !== 'number' || !Number.isInteger(c) || c < 0 || c >= opts.length) continue;
    out.push({ body, options: opts, correct: c, answer });
  }
  return out;
}
