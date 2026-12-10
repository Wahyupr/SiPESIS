'use server';

import type { PoolClient } from 'pg';
import { withTenant } from '@/lib/db';
import { rateLimit } from '@/lib/redis';
import { audit, requireSchoolPermission } from '@/lib/rbac/guard';
import { UserError, need, runAction, str, uuid } from '@/lib/action-runner';
import { aiEnabled, generateQuestionsAI } from '@/lib/ai';
import { MAX_AI_QUESTIONS, TYPE_LABEL, cleanGenerated, gradesFor, optionCountFor, type CleanQuestion, type QuestionType } from '@/lib/questions';

const BASE = '/bank-soal';
// Bank soal memakai hak kuis: keduanya alat guru di kelas dan tidak masuk nilai.
const perm = () => requireSchoolPermission('quiz:manage');

/** Mapel, tingkat, jenis, dan topik yang sama untuk soal manual maupun AI. Mapel dicari lewat RLS (sekolah aktif saja). */
async function meta(q: PoolClient, fd: FormData) {
  const subjectId = uuid(fd, 'subjectId');
  const grade = Number(str(fd, 'grade'));
  const type = str(fd, 'type');
  const topic = str(fd, 'topic').replace(/\s+/g, ' ');
  need(type in TYPE_LABEL, 'Pilih jenis soal');
  need(topic.length <= 120, 'Topik maksimal 120 karakter');
  const s = (await q.query<{ name: string; level: string }>(
    'SELECT s.name, k.level FROM subjects s JOIN schools k ON k.id = s.school_id WHERE s.id = $1', [subjectId])).rows[0];
  need(s, 'Mapel tidak ditemukan');
  need(gradesFor(s.level).includes(grade), 'Pilih kelas');
  return { subjectId, grade, type: type as QuestionType, topic, subject: s.name, level: s.level };
}

async function insert(q: PoolClient, schoolId: string, userId: string, m: Awaited<ReturnType<typeof meta>>, x: CleanQuestion, source: 'manual' | 'ai') {
  await q.query(
    `INSERT INTO bank_questions (school_id, subject_id, grade_level, type, body, options, correct_index, answer, topic, source, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [schoolId, m.subjectId, m.grade, m.type, x.body, x.options, x.correct, x.answer, m.topic || null, source, userId]);
}

export async function createBankQuestion(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const ctx = await perm();
    const body = str(fd, 'body');
    const answer = str(fd, 'answer');
    need(body.length >= 1 && body.length <= 2000, 'Pertanyaan 1–2000 karakter');
    need(answer.length <= 4000, 'Kunci jawaban/pembahasan maksimal 4000 karakter');
    await withTenant(ctx.schoolId, async (q) => {
      const m = await meta(q, fd);
      let options: string[] | null = null, correct: number | null = null;
      if (m.type === 'pilihan_ganda') {
        // Pilihan kosong dibuang; indeks jawaban benar dipetakan ulang ke daftar yang sudah dirapikan.
        const raws = [0, 1, 2, 3, 4].map((i) => str(fd, `o${i}`));
        const c = Number(str(fd, 'correct'));
        need(Number.isInteger(c) && c >= 0 && c <= 4 && raws[c] !== '', 'Tandai pilihan yang benar (dan isi pilihannya)');
        options = raws.filter(Boolean);
        need(options.length >= 2, 'Isi minimal 2 pilihan jawaban');
        need(options.every((o) => o.length <= 300), 'Satu pilihan maksimal 300 karakter');
        correct = raws.slice(0, c).filter(Boolean).length;
      }
      await insert(q, ctx.schoolId, ctx.userId, m, { body, options, correct, answer: answer || null }, 'manual');
    });
    return 'Soal disimpan ke bank soal';
  });
}

export async function generateBankQuestions(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const ctx = await perm();
    need(aiEnabled(), 'Fitur AI belum diaktifkan (AI_API_KEY belum diisi).');
    const count = Number(str(fd, 'count'));
    need(Number.isInteger(count) && count >= 1 && count <= MAX_AI_QUESTIONS, `Jumlah soal 1–${MAX_AI_QUESTIONS}`);
    const m = await withTenant(ctx.schoolId, (q) => meta(q, fd));
    // Batasi biaya API per guru. Tanpa Redis pembatas ini tidak aktif (sama seperti pembatas login).
    need(await rateLimit(`ai:soal:${ctx.userId}`, 20, 60 * 60), 'Batas pembuatan soal AI tercapai (20 kali per jam). Coba lagi nanti.');

    let raw: unknown;
    try {
      raw = await generateQuestionsAI({ ...m, count, optionCount: optionCountFor(m.grade) });
    } catch (e) {
      console.error('AI bank soal:', e);
      throw new UserError('AI gagal membuat soal. Coba lagi sebentar lagi.');
    }
    const items = cleanGenerated(raw, m.type, count);
    need(items.length > 0, 'AI tidak menghasilkan soal yang valid. Coba lagi atau ubah topiknya.');
    await withTenant(ctx.schoolId, async (q) => {
      for (const x of items) await insert(q, ctx.schoolId, ctx.userId, m, x, 'ai');
    });
    await audit(ctx, 'bank_soal.ai_generated', 'subject', m.subjectId, { grade: m.grade, type: m.type, asked: count, saved: items.length });
    return `${items.length} soal dibuat AI dan disimpan. Periksa dulu sebelum dipakai.`;
  });
}

export async function deleteBankQuestion(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const ctx = await perm();
    const id = uuid(fd, 'questionId');
    await withTenant(ctx.schoolId, async (q) => {
      const r = await q.query('DELETE FROM bank_questions WHERE id = $1 AND created_by = $2', [id, ctx.userId]);
      need(r.rowCount, 'Soal tidak ditemukan atau bukan milik Anda');
    });
    return 'Soal dihapus';
  });
}
