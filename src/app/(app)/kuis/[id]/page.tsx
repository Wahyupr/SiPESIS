import Link from 'next/link';
import { notFound } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { MAX_QUESTIONS } from '@/lib/quiz';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import { addQuestion, deleteQuestion } from '../actions';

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
    return { quiz, questions };
  });
  if (!d) notFound();
  const totalSec = d.questions.reduce((s, x) => s + x.time_limit, 0);

  return (
    <>
      <Flash ok={ok} err={err} />
      <PageHead title={d.quiz.title} back={{ href: '/kuis', label: 'Semua kuis' }}
                actions={d.questions.length > 0 && <Link href={`/kuis/${d.quiz.id}/main`} className="btn primary big"><Icon name="play" />Main bareng</Link>}>
        {d.questions.length === 0 ? 'Tambahkan minimal satu soal untuk mulai.'
          : `${d.questions.length} soal, sekitar ${Math.max(1, Math.round(totalSec / 60))} menit di luar jeda antar soal.`}
      </PageHead>

      <section className="card">
        <div className="cardhead">
          <h2>Urutan soal <span className="count">{d.questions.length}</span></h2>
          {d.questions.length < MAX_QUESTIONS && (
            <Modal label="Tambah soal" title="Tambah soal" className="btn" wide>
              <ActionForm action={addQuestion} className="stack">
                <input type="hidden" name="quizId" value={d.quiz.id} />
                <label className="field">Pertanyaan<textarea name="body" rows={2} maxLength={300} required /></label>
                <fieldset className="opts">
                  <legend>Pilihan jawaban. Arsir bulatan yang benar.</legend>
                  {LETTERS.map((L, i) => (
                    <div key={L} className="opt-row">
                      <input type="radio" name="correct" value={i} defaultChecked={i === 0} aria-label={`Jawaban benar adalah ${L}`} />
                      <b aria-hidden="true">{L}</b>
                      <input name={`o${i}`} maxLength={120} placeholder={i < 2 ? 'Wajib diisi' : 'Opsional'} required={i < 2} aria-label={`Pilihan ${L}`} />
                    </div>
                  ))}
                </fieldset>
                <label className="field">Waktu menjawab
                  <select name="timeLimit" defaultValue="20">
                    {[10, 15, 20, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} detik</option>)}
                  </select>
                </label>
                <PendingButton pendingText="Menambah…">Tambah soal</PendingButton>
              </ActionForm>
            </Modal>
          )}
        </div>
        {d.questions.length === 0 && <p className="emptynote">Belum ada soal.</p>}
        <ol className="questions">
          {d.questions.map((x, i) => (
            <li key={x.id}>
              <span className="no">{i + 1}</span>
              <div>
                <strong>{x.body}</strong>
                <ul className="choices">
                  {x.options.map((o, k) => (
                    <li key={k} className={k === x.correct_index ? 'right' : ''}>
                      <b>{LETTERS[k]}</b>{o}{k === x.correct_index && <span className="sr-only"> (jawaban benar)</span>}
                    </li>
                  ))}
                </ul>
              </div>
              <span className="muted">{x.time_limit} detik</span>
              <ActionForm action={deleteQuestion}>
                <input type="hidden" name="quizId" value={d.quiz.id} />
                <input type="hidden" name="questionId" value={x.id} />
                <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus soal ${i + 1}`}
                               confirm={`Hapus soal nomor ${i + 1}? Tindakan ini tidak bisa dibatalkan.`}><Icon name="trash" /></PendingButton>
              </ActionForm>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
