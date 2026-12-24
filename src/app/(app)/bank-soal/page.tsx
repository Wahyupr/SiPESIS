import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { aiEnabled } from '@/lib/ai';
import { LETTERS, MAX_AI_QUESTIONS, TYPE_LABEL, gradesFor } from '@/lib/questions';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { createBankQuestion, deleteBankQuestion, generateBankQuestions } from './actions';

const BASE = '/bank-soal';
// Pembuatan soal AI bisa 30–90 detik; batas waktu fungsi di hosting (mis. Vercel) perlu cukup panjang.
export const maxDuration = 120;

export default async function BankSoalPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; err?: string; q?: string; p?: string; mapel?: string; kelas?: string; jenis?: string }>;
}) {
  const ctx = await guardPage('quiz:manage');
  const sp = await searchParams;
  const term = cleanTerm(sp.q);
  const page = pageNum(sp.p);
  const mapel = sp.mapel && isUuid(sp.mapel) ? sp.mapel : '';
  const k = Number(sp.kelas);
  const kelas = Number.isInteger(k) && k >= 1 && k <= 12 ? k : 0;
  const jenis = sp.jenis && sp.jenis in TYPE_LABEL ? sp.jenis : '';

  const d = await withTenant(ctx.schoolId, async (q) => {
    const level = (await q.query<{ level: string }>('SELECT level FROM schools WHERE id = $1', [ctx.schoolId])).rows[0]?.level ?? 'SMP';
    const subjects = (await q.query<{ id: string; name: string }>('SELECT id, name FROM subjects ORDER BY name')).rows;
    const where = `WHERE ($1 = '' OR b.subject_id::text = $1) AND ($2 = 0 OR b.grade_level = $2)
                     AND ($3 = '' OR b.type::text = $3) AND ($4 = '' OR strpos(lower(b.body), lower($4)) > 0)`;
    const args = [mapel, kelas, jenis, term];
    const total = (await q.query<{ n: number }>(`SELECT count(*)::int AS n FROM bank_questions b ${where}`, args)).rows[0].n;
    const rows = (await q.query<{
      id: string; subject: string; grade_level: number; type: string; body: string; options: string[] | null;
      correct_index: number | null; answer: string | null; topic: string | null; source: string; created_by: string | null; author: string | null;
    }>(`SELECT b.id, s.name AS subject, b.grade_level, b.type, b.body, b.options, b.correct_index, b.answer, b.topic, b.source,
               b.created_by, u.full_name AS author
          FROM bank_questions b JOIN subjects s ON s.id = b.subject_id LEFT JOIN users u ON u.id = b.created_by
          ${where} ORDER BY b.created_at DESC, b.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, args)).rows;
    return { grades: gradesFor(level), subjects, total, rows };
  });

  const filters = { q: term, mapel, kelas: kelas || undefined, jenis };
  const back = urlWith(BASE, { ...filters, p: page });
  const subjectOptions = d.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>);
  const gradeOptions = d.grades.map((g) => <option key={g} value={g}>Kelas {g}</option>);
  const meta = (
    <div className="row">
      <label className="field grow">Mata pelajaran
        <select name="subjectId" required defaultValue={mapel}><option value="" disabled>— pilih —</option>{subjectOptions}</select>
      </label>
      <label className="field">Kelas<select name="grade" defaultValue={kelas || d.grades[0]}>{gradeOptions}</select></label>
    </div>
  );
  const typeRadios = (
    <fieldset className="opts">
      <legend>Jenis soal</legend>
      <div className="row">
        {Object.entries(TYPE_LABEL).map(([k, l], i) => (
          <label key={k} className="check"><input type="radio" name="type" value={k} defaultChecked={i === 0} />{l}</label>
        ))}
      </div>
    </fieldset>
  );
  const topic = <label className="field">Topik/materi (opsional)<input name="topic" maxLength={120} placeholder="mis. Persamaan linear satu variabel" autoComplete="off" /></label>;

  return (
    <>
      <PageHead title="Bank soal" actions={d.subjects.length > 0 && (
        <>
          <Modal label="Tulis soal" title="Tulis soal" icon="edit" className="btn" wide>
            <ActionForm action={createBankQuestion} className="stack qform">
              <input type="hidden" name="back" value={BASE} />
              {meta}
              {typeRadios}
              <label className="field">Pertanyaan<textarea name="body" rows={3} maxLength={2000} required /></label>
              <fieldset className="opts mc-only">
                <legend>Pilihan jawaban. Arsir bulatan yang benar; E boleh kosong.</legend>
                {LETTERS.map((L, i) => (
                  <div key={L} className="opt-row">
                    <input type="radio" name="correct" value={i} defaultChecked={i === 0} aria-label={`Jawaban benar adalah ${L}`} />
                    <b aria-hidden="true">{L}</b>
                    <input name={`o${i}`} maxLength={300} aria-label={`Pilihan ${L}`} />
                  </div>
                ))}
              </fieldset>
              <label className="field">Kunci jawaban atau pembahasan (opsional)<textarea name="answer" rows={2} maxLength={4000} /></label>
              {topic}
              <PendingButton pendingText="Menyimpan…">Simpan soal</PendingButton>
            </ActionForm>
          </Modal>
          <Modal label="Buat dengan AI" title="Buat soal dengan AI" icon="spark" wide>
            <ActionForm action={generateBankQuestions} className="stack">
              <input type="hidden" name="back" value={BASE} />
              {meta}
              {typeRadios}
              <div className="row">
                <label className="field">Jumlah soal<input name="count" type="number" min={1} max={MAX_AI_QUESTIONS} defaultValue={5} required className="num" /></label>
                <div className="grow">{topic}</div>
              </div>
              <p className="hint">
                {aiEnabled()
                  ? 'Hasil AI langsung masuk bank soal dengan tanda “AI”. Periksa kebenarannya sebelum dipakai. Yang dikirim ke AI hanya mapel, kelas, jenis, jumlah, dan topik.'
                  : 'Fitur AI belum aktif: isi AI_API_KEY di konfigurasi server.'}
              </p>
              <PendingButton pendingText="AI sedang menyusun soal…">Buat soal</PendingButton>
            </ActionForm>
          </Modal>
        </>
      )}>
        Soal pilihan ganda dan esai per mapel dan kelas. Tulis sendiri atau minta AI menyusunkan.
      </PageHead>
      <Flash ok={sp.ok} err={sp.err} />

      {d.subjects.length === 0 && <p className="emptynote">Belum ada mata pelajaran. Minta operator menambahkannya di Data master.</p>}

      <section className="card">
        <div className="cardhead">
          <h2>Soal <span className="count">{d.total}</span></h2>
          <SearchForm q={term} placeholder="Cari teks soal" resetHref={BASE} active={!!(term || mapel || kelas || jenis)}>
            <select name="mapel" defaultValue={mapel} aria-label="Mapel"><option value="">Semua mapel</option>{subjectOptions}</select>
            <select name="kelas" defaultValue={kelas || ''} aria-label="Kelas"><option value="">Semua kelas</option>{gradeOptions}</select>
            <select name="jenis" defaultValue={jenis} aria-label="Jenis"><option value="">Semua jenis</option>
              {Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </SearchForm>
        </div>
        {d.rows.length === 0 && <p className="emptynote">{d.total === 0 && !term && !mapel && !kelas && !jenis ? 'Belum ada soal. Mulai dengan “Tulis soal” atau “Buat dengan AI”.' : 'Tidak ada soal yang cocok.'}</p>}
        <ol className="questions">
          {d.rows.map((x, i) => {
            const no = (page - 1) * PAGE_SIZE + i + 1;
            return (
              <li key={x.id}>
                <span className="no">{no}</span>
                <div>
                  <span className="pills">
                    <span className="pill">{x.subject}</span><span className="pill">Kelas {x.grade_level}</span>
                    <span className="pill">{TYPE_LABEL[x.type]}</span>{x.source === 'ai' && <span className="pill warn">AI</span>}
                    {x.topic && <span className="muted">{x.topic}</span>}
                  </span>
                  <strong className="qtext">{x.body}</strong>
                  {x.options && (
                    <ul className="choices">
                      {x.options.map((o, k) => (
                        <li key={k} className={k === x.correct_index ? 'right' : ''}>
                          <b>{LETTERS[k]}</b>{o}{k === x.correct_index && <span className="sr-only"> (jawaban benar)</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {x.answer && (
                    <details className="fold">
                      <summary>{x.type === 'esai' ? 'Kunci jawaban' : 'Pembahasan'}</summary>
                      <p className="qtext">{x.answer}</p>
                    </details>
                  )}
                  <small className="muted">Dibuat oleh {x.author ?? '—'}</small>
                </div>
                {x.created_by === ctx.userId && (
                  <ActionForm action={deleteBankQuestion}>
                    <input type="hidden" name="questionId" value={x.id} />
                    <input type="hidden" name="back" value={back} />
                    <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus soal ${no}`}
                                   confirm={`Hapus soal nomor ${no}? Tindakan ini tidak bisa dibatalkan.`}><Icon name="trash" /></PendingButton>
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ol>
        <Pager total={d.total} page={page} href={(n) => urlWith(BASE, { ...filters, p: n })} />
      </section>
    </>
  );
}
