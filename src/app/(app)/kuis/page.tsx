import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { Flash } from '@/components/flash';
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
      <header className="pagehead">
        <h1>Kuis kelas</h1>
        <p className="lede" style={{ marginBottom: 0 }}>
          Kuis seru satu kelas bareng-bareng di satu layar (proyektor), tanpa HP dan tanpa PIN. Hasilnya tidak masuk nilai.
        </p>
      </header>
      <Flash ok={ok} err={err} />

      <section className="card scroll">
        <h2>Kuis saya</h2>
        <table className="table">
          <thead><tr><th>Judul</th><th>Soal</th><th>Dibuat</th><th></th></tr></thead>
          <tbody>
            {quizzes.length === 0 && <tr><td colSpan={4} className="muted">Belum ada kuis. Buat yang pertama di bawah.</td></tr>}
            {quizzes.map((z) => (
              <tr key={z.id}>
                <td><Link href={`/kuis/${z.id}`}><strong>{z.title}</strong></Link></td>
                <td data-label="Soal">{z.soal}</td>
                <td data-label="Dibuat" className="muted">{fmt.format(z.created_at)}</td>
                <td className="actions">
                  {z.soal > 0 && <Link href={`/kuis/${z.id}/main`} className="btn small primary">Main bareng</Link>}
                  <Link href={`/kuis/${z.id}`} className="btn small">Buka</Link>
                  <form action={deleteQuiz}>
                    <input type="hidden" name="quizId" value={z.id} />
                    <button className="btn small danger" type="submit" aria-label={`Hapus kuis ${z.title}`}>Hapus</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <form action={createQuiz} className="card">
        <h2>Buat kuis baru</h2>
        <div className="row">
          <label className="field">Judul kuis<input name="title" placeholder="Kuis Pecahan Kelas VII" maxLength={120} required /></label>
          <button className="btn primary" type="submit">Buat dan tambah soal</button>
        </div>
      </form>
    </>
  );
}
