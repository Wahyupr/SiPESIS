'use server';

import { redirect } from 'next/navigation';
import type { PoolClient } from 'pg';
import { withTenant } from '@/lib/db';
import { requireSchoolPermission } from '@/lib/rbac/guard';
import { need, runAction, str, uuid } from '@/lib/action-runner';
import { MAX_QUESTIONS, randomPin } from '@/lib/quiz';

const BASE = '/kuis';
const perm = () => requireSchoolPermission('quiz:manage');

/** Kuis milik pengguna yang sedang login; kuis orang lain dianggap tidak ada. */
async function ownQuiz(q: PoolClient, quizId: string, userId: string) {
  const r = await q.query('SELECT 1 FROM quizzes WHERE id = $1 AND owner_id = $2', [quizId, userId]);
  need(r.rowCount, 'Kuis tidak ditemukan');
}
async function notRunning(q: PoolClient, quizId: string) {
  const r = await q.query(`SELECT 1 FROM quiz_sessions WHERE quiz_id = $1 AND status <> 'ended' LIMIT 1`, [quizId]);
  need(r.rowCount === 0, 'Kuis ini sedang berjalan. Akhiri sesinya dulu sebelum mengubah soal.');
}

export async function createQuiz(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const ctx = await perm();
    const title = str(fd, 'title').replace(/\s+/g, ' ');
    need(title.length >= 2 && title.length <= 120, 'Judul kuis 2–120 karakter');
    const id = await withTenant(ctx.schoolId, async (q) =>
      (await q.query<{ id: string }>('INSERT INTO quizzes (school_id, owner_id, title) VALUES ($1, $2, $3) RETURNING id',
        [ctx.schoolId, ctx.userId, title])).rows[0].id);
    redirect(`${BASE}/${id}`); // NEXT_REDIRECT dilempar kembali oleh runAction
  });
}

export async function deleteQuiz(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const ctx = await perm();
    const quizId = uuid(fd, 'quizId');
    await withTenant(ctx.schoolId, async (q) => {
      await ownQuiz(q, quizId, ctx.userId);
      await notRunning(q, quizId);
      await q.query('DELETE FROM quizzes WHERE id = $1', [quizId]);
    });
    return 'Kuis dihapus';
  });
}

export async function addQuestion(fd: FormData) {
  const raw = str(fd, 'quizId');
  await runAction(fd, /^[0-9a-f-]{36}$/i.test(raw) ? `${BASE}/${raw}` : BASE, async () => {
    const ctx = await perm();
    const quizId = uuid(fd, 'quizId');
    const body = str(fd, 'body');
    need(body.length >= 1 && body.length <= 300, 'Pertanyaan 1–300 karakter');
    // Opsi kosong dibuang; indeks jawaban benar dipetakan ulang ke daftar yang sudah dirapikan.
    const raws = [0, 1, 2, 3].map((i) => str(fd, `o${i}`));
    const correctRaw = Number(str(fd, 'correct'));
    need(Number.isInteger(correctRaw) && correctRaw >= 0 && correctRaw <= 3, 'Pilih jawaban yang benar');
    need(raws[correctRaw] !== '', 'Jawaban yang benar tidak boleh kosong');
    const options = raws.filter(Boolean);
    need(options.length >= 2, 'Isi minimal 2 pilihan jawaban');
    need(options.every((o) => o.length <= 120), 'Satu pilihan maksimal 120 karakter');
    const correct = raws.slice(0, correctRaw).filter(Boolean).length;
    const limit = Number(str(fd, 'timeLimit'));
    need(Number.isInteger(limit) && limit >= 5 && limit <= 120, 'Waktu 5–120 detik');

    await withTenant(ctx.schoolId, async (q) => {
      await ownQuiz(q, quizId, ctx.userId);
      await notRunning(q, quizId);
      const cur = (await q.query<{ n: number; p: number }>(
        'SELECT count(*)::int AS n, coalesce(max(position), 0)::int AS p FROM quiz_questions WHERE quiz_id = $1', [quizId])).rows[0];
      need(cur.n < MAX_QUESTIONS, `Maksimal ${MAX_QUESTIONS} soal per kuis`);
      await q.query(
        `INSERT INTO quiz_questions (school_id, quiz_id, position, body, options, correct_index, time_limit)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`, [ctx.schoolId, quizId, cur.p + 1, body, options, correct, limit]);
    });
    return 'Soal ditambahkan';
  });
}

export async function deleteQuestion(fd: FormData) {
  const raw = str(fd, 'quizId');
  await runAction(fd, /^[0-9a-f-]{36}$/i.test(raw) ? `${BASE}/${raw}` : BASE, async () => {
    const ctx = await perm();
    const quizId = uuid(fd, 'quizId');
    const questionId = uuid(fd, 'questionId');
    await withTenant(ctx.schoolId, async (q) => {
      await ownQuiz(q, quizId, ctx.userId);
      await notRunning(q, quizId);
      const r = await q.query('DELETE FROM quiz_questions WHERE id = $1 AND quiz_id = $2', [questionId, quizId]);
      need(r.rowCount, 'Soal tidak ditemukan');
    });
    return 'Soal dihapus';
  });
}

/** Mulai sesi baru, atau lanjutkan sesi yang masih berjalan untuk kuis ini. */
export async function startSession(fd: FormData) {
  const raw = str(fd, 'quizId');
  await runAction(fd, /^[0-9a-f-]{36}$/i.test(raw) ? `${BASE}/${raw}` : BASE, async () => {
    const ctx = await perm();
    const quizId = uuid(fd, 'quizId');
    let sessionId: string | null = null;

    const existing = await withTenant(ctx.schoolId, async (q) => {
      await ownQuiz(q, quizId, ctx.userId);
      const n = (await q.query<{ n: number }>('SELECT count(*)::int AS n FROM quiz_questions WHERE quiz_id = $1', [quizId])).rows[0].n;
      need(n >= 1, 'Tambahkan minimal satu soal dulu');
      const s = await q.query<{ id: string }>(
        `SELECT id FROM quiz_sessions WHERE quiz_id = $1 AND host_id = $2 AND status <> 'ended' ORDER BY created_at DESC LIMIT 1`,
        [quizId, ctx.userId]);
      return s.rows[0]?.id ?? null;
    });
    sessionId = existing;

    // PIN acak 6 angka; bentrok dengan sesi aktif lain -> coba lagi (tiap percobaan transaksi sendiri).
    for (let i = 0; i < 8 && !sessionId; i++) {
      try {
        sessionId = await withTenant(ctx.schoolId, async (q) =>
          (await q.query<{ id: string }>(
            'INSERT INTO quiz_sessions (school_id, quiz_id, host_id, pin) VALUES ($1, $2, $3, $4) RETURNING id',
            [ctx.schoolId, quizId, ctx.userId, randomPin()])).rows[0].id);
      } catch (e) {
        if ((e as { code?: string })?.code !== '23505') throw e;
      }
    }
    need(sessionId, 'Gagal membuat PIN. Coba lagi.');
    redirect(`${BASE}/live/${sessionId}`);
  });
}
