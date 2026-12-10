import Link from 'next/link';
import { notFound } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { MAX_QUESTIONS } from '@/lib/quiz';
import { Flash } from '@/components/flash';
import { addQuestion, deleteQuestion, startSession } from '../actions';

const LETTERS = ['A', 'B', 'C', 'D'];

export default async function KuisDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const ctx = await guardPage('quiz:manage');
  const { id } = await params;
  const { ok, err } = await searchParams;
  if (!isUuid(id)) notFound();

  const d = await withTenant(ctx.schoolId, async (q) => {
    const quiz = (await q.query<{ id: string; title: string }>('SELECT id, title FROM quizzes WHERE id = $1 AND owner_id = $2', [id, ctx.userId])).rows[0];
    if (!quiz) return null;
    const questions = (await q.query<{ id: string; position: number; body: string; options: string[]; correct_index: number; time_limit: number }>(
      'SELECT id, position, body, options, correct_index, time_limit FROM quiz_questions WHERE quiz_id = $1 ORDER BY position', [id])).rows;
    const live = (await q.query<{ id: string }>(
      `SELECT id FROM quiz_sessions WHERE quiz_id = $1 AND host_id = $2 AND status <> 'ended' ORDER BY created_at DESC LIMIT 1`, [id, ctx.userId])).rows[0];
    return { quiz, questions, liveId: live?.id ?? null };
  });
  if (!d) notFound();
  const totalSec = d.questions.reduce((s, x) => s + x.time_limit, 0);

  return (
    <>
      <Flash ok={ok} err={err} />
      <div>
        <Link href="/kuis" className="muted">← Semua kuis</Link>
        <h1 style={{ marginTop: 6 }}>{d.quiz.title}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {d.questions.length} soal · sekitar {Math.max(1, Math.round(totalSec / 60))} menit (belum termasuk jeda antar soal)
        </p>
      </div>

      <form action={startSession} className="startbar">
        <input type="hidden" name="quizId" value={d.quiz.id} />
        {d.liveId
          ? <><span>Kuis ini sedang berjalan.</span><button className="btn primary" type="submit">Lanjutkan sesi</button></>
          : <><span>{d.questions.length === 0 ? 'Tambahkan minimal satu soal untuk mulai.' : 'Siap? Siswa akan melihat PIN di layar Anda.'}</span>
              <button className="btn primary" type="submit" disabled={d.questions.length === 0}>Mulai kuis</button></>}
      </form>

      <section aria-labelledby="rundown">
        <h2 id="rundown" className="sectionhead">Rundown soal</h2>
        {d.questions.length === 0 && <p className="muted" style={{ margin: 0 }}>Belum ada soal.</p>}
        <ol className="rundown">
          {d.questions.map((x, i) => (
            <li key={x.id}>
              <span className="rd-no">{i + 1}</span>
              <div className="rd-main">
                <strong>{x.body}</strong>
                <ul className="rd-opts">
                  {x.options.map((o, k) => (
                    <li key={k} className={k === x.correct_index ? 'right' : ''}>
                      <b>{LETTERS[k]}</b> {o}{k === x.correct_index && <span className="sr-only"> (jawaban benar)</span>}
                    </li>
                  ))}
                </ul>
              </div>
              <span className="rd-time">{x.time_limit} dtk</span>
              <form action={deleteQuestion}>
                <input type="hidden" name="quizId" value={d.quiz.id} />
                <input type="hidden" name="questionId" value={x.id} />
                <button className="btn small ghost" type="submit" aria-label={`Hapus soal ${i + 1}`} disabled={!!d.liveId}>Hapus</button>
              </form>
            </li>
          ))}
        </ol>
      </section>

      {!d.liveId && d.questions.length < MAX_QUESTIONS && (
        <form action={addQuestion} className="card">
          <h2>Tambah soal</h2>
          <input type="hidden" name="quizId" value={d.quiz.id} />
          <label className="field">Pertanyaan<input name="body" maxLength={300} required /></label>
          <fieldset className="opts">
            <legend>Pilihan jawaban (pilih yang benar)</legend>
            {LETTERS.map((L, i) => (
              <div key={L} className="opt-row">
                <input type="radio" name="correct" value={i} defaultChecked={i === 0} aria-label={`Jawaban benar adalah ${L}`} />
                <b>{L}</b>
                <input name={`o${i}`} maxLength={120} placeholder={i < 2 ? 'Wajib diisi' : 'Opsional'} required={i < 2} aria-label={`Pilihan ${L}`} />
              </div>
            ))}
          </fieldset>
          <div className="row">
            <label className="field">Waktu menjawab
              <select name="timeLimit" defaultValue="20">
                {[10, 15, 20, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} detik</option>)}
              </select>
            </label>
            <button className="btn primary" type="submit">Tambah soal</button>
          </div>
        </form>
      )}
    </>
  );
}
