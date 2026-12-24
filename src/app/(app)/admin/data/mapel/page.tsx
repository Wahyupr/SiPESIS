import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PendingButton } from '@/components/pending-button';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { createSubject, deleteSubject, updateSubject } from '../actions';

const BASE = '/admin/data/mapel';

export default async function MapelPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; err?: string; q?: string; p?: string }>;
}) {
  const ctx = await guardPage('master_data:manage');
  const sp = await searchParams;
  const term = cleanTerm(sp.q);
  const page = pageNum(sp.p);

  const d = await withTenant(ctx.schoolId, async (q) => {
    const where = `WHERE ($1 = '' OR strpos(lower(s.name), lower($1)) > 0)`;
    const total = (await q.query<{ n: number }>(`SELECT count(*)::int AS n FROM subjects s ${where}`, [term])).rows[0].n;
    const rows = (await q.query<{ id: string; name: string; guru: number; nilai: number }>(
      `SELECT s.id, s.name,
              (SELECT count(*)::int FROM teaching_assignments t WHERE t.subject_id = s.id) AS guru,
              (SELECT count(*)::int FROM assessments a WHERE a.subject_id = s.id) AS nilai
         FROM subjects s ${where} ORDER BY s.name LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, [term])).rows;
    return { total, rows };
  });
  const back = urlWith(BASE, { q: term, p: page });

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <section className="card">
        <div className="cardhead">
          <h2>Mata pelajaran <span className="count">{d.total}</span></h2>
          <div className="headtools">
            <SearchForm q={term} placeholder="Cari mapel" resetHref={BASE} />
            <Modal label="Tambah mapel" title="Tambah mata pelajaran">
              <ActionForm action={createSubject} className="stack">
                <input type="hidden" name="back" value={BASE} />
                <label className="field">Nama mapel
                  <textarea name="name" rows={3} placeholder="Matematika, IPA, Bahasa Indonesia" maxLength={2000} required />
                  <small className="hint">Pisahkan dengan koma atau baris baru untuk menambah banyak sekaligus.</small>
                </label>
                <PendingButton pendingText="Menambah…">Tambah</PendingButton>
              </ActionForm>
            </Modal>
          </div>
        </div>
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Nama</th><th>Penugasan guru</th><th>Penilaian</th><th></th></tr></thead>
            <tbody>
              {d.rows.length === 0 && <tr><td colSpan={4} className="emptycell">{term ? 'Tidak ada mapel yang cocok.' : 'Belum ada mata pelajaran. Klik “Tambah mapel” untuk memulai.'}</td></tr>}
              {d.rows.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong></td>
                  <td data-label="Penugasan guru" className={s.guru ? '' : 'muted'}>{s.guru ? `${s.guru} kelas` : '—'}</td>
                  <td data-label="Penilaian" className={s.nilai ? '' : 'muted'}>{s.nilai || '—'}</td>
                  <td className="actions">
                    <Modal title="Ubah mata pelajaran" icon="edit" className="btn small ghost iconic" aria-label={`Ubah ${s.name}`}>
                      <ActionForm action={updateSubject} className="stack">
                        <input type="hidden" name="subjectId" value={s.id} />
                        <input type="hidden" name="back" value={back} />
                        <label className="field">Nama mapel<input name="name" defaultValue={s.name} minLength={2} maxLength={80} required autoComplete="off" /></label>
                        <PendingButton pendingText="Menyimpan…">Simpan</PendingButton>
                      </ActionForm>
                    </Modal>
                    {s.guru + s.nilai === 0 && (
                      <ActionForm action={deleteSubject}>
                        <input type="hidden" name="subjectId" value={s.id} />
                        <input type="hidden" name="back" value={back} />
                        <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus ${s.name}`}
                                       confirm={`Hapus mapel ${s.name}? Tindakan ini tidak bisa dibatalkan.`}><Icon name="trash" /></PendingButton>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager total={d.total} page={page} href={(n) => urlWith(BASE, { q: term, p: n })} />
        <p className="hint">Mapel yang sudah punya penugasan guru atau penilaian tidak bisa dihapus.</p>
      </section>
    </>
  );
}
