import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import { createQuiz, deleteQuiz } from './actions';

export default async function KuisPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('quiz:manage');
  const { ok, err } = await searchParams;

  const quizzes = await withTenant(ctx.schoolId, async (q) => (await q.query<{
    id: string; title: string; soal: number; created_at: Date;
  }>(`SELECT z.id, z.title, z.created_at,
             (SELECT count(*)::int FROM quiz_questions x WHERE x.quiz_id = z.id) AS soal
        FROM quizzes z WHERE z.owner_id = $1 ORDER BY z.created_at DESC`, [ctx.userId])).rows);

  const fmt = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });

  return (
    <>
      <PageHead title="Kuis kelas" actions={(
        <Modal label="Buat kuis" title="Buat kuis baru">
          <ActionForm action={createQuiz} className="stack">
            <label className="field">Judul kuis<input name="title" placeholder="Kuis Pecahan Kelas VII" maxLength={120} required autoComplete="off" /></label>
            <PendingButton pendingText="Membuat…">Buat dan tambah soal</PendingButton>
          </ActionForm>
        </Modal>
      )}>
        Kuis satu kelas bareng-bareng di satu layar proyektor, tanpa HP dan tanpa PIN. Hasilnya tidak masuk nilai.
      </PageHead>
      <Flash ok={ok} err={err} />

      {quizzes.length === 0 && <p className="emptynote">Belum ada kuis. Klik “Buat kuis” untuk membuat yang pertama.</p>}
      <div className="datagrid">
        {quizzes.map((z) => (
          <div key={z.id} className="card itemcard linked">
            <div className="itemcard-top">
              <strong><Link href={`/kuis/${z.id}`} className="stretch">{z.title}</Link></strong>
              <div className="itemcard-tools">
                <ActionForm action={deleteQuiz}>
                  <input type="hidden" name="quizId" value={z.id} />
                  <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus kuis ${z.title}`}
                                 confirm={`Hapus kuis ${z.title}? ${z.soal > 0 ? `${z.soal} soal di dalamnya ikut terhapus.` : 'Tindakan ini tidak bisa dibatalkan.'}`}><Icon name="trash" /></PendingButton>
                </ActionForm>
              </div>
            </div>
            <span>{z.soal} soal, dibuat {fmt.format(z.created_at)}</span>
            <div className="itemcard-foot">
              {z.soal > 0 ? <Link href={`/kuis/${z.id}/main`} className="btn small primary"><Icon name="play" />Main bareng</Link> : 'Belum ada soal'}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
