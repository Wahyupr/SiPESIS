import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { Flash } from '@/components/flash';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { createSubject, deleteSubject } from '../actions';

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
      <form action={createSubject} className="card">
        <h2>Tambah mata pelajaran</h2>
        <input type="hidden" name="back" value={back} />
        <div className="row">
          <label className="field grow">Nama mapel — pisahkan dengan koma untuk menambah banyak sekaligus
            <input name="name" placeholder="Matematika, IPA, Bahasa Indonesia" maxLength={2000} required autoComplete="off" />
          </label>
          <button className="btn primary" type="submit">Tambah</button>
        </div>
      </form>

      <section className="card">
        <div className="cardhead">
          <h2>Mata pelajaran <span className="count">{d.total}</span></h2>
          <SearchForm q={term} placeholder="Cari mapel" resetHref={BASE} />
        </div>
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Nama</th><th>Penugasan guru</th><th>Penilaian</th><th></th></tr></thead>
            <tbody>
              {d.rows.length === 0 && <tr><td colSpan={4} className="muted">{term ? 'Tidak ada mapel yang cocok.' : 'Belum ada mata pelajaran.'}</td></tr>}
              {d.rows.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td data-label="Penugasan guru" className={s.guru ? '' : 'muted'}>{s.guru ? `${s.guru} kelas` : '—'}</td>
                  <td data-label="Penilaian" className={s.nilai ? '' : 'muted'}>{s.nilai || '—'}</td>
                  <td className="actions">
                    {s.guru + s.nilai === 0 && (
                      <form action={deleteSubject}>
                        <input type="hidden" name="subjectId" value={s.id} />
                        <input type="hidden" name="back" value={back} />
                        <button className="btn small danger" type="submit" aria-label={`Hapus ${s.name}`}>Hapus</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager total={d.total} page={page} href={(n) => urlWith(BASE, { q: term, p: n })} />
      </section>
    </>
  );
}
