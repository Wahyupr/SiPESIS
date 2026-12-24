import Link from 'next/link';
import { notFound } from 'next/navigation';
import { initials } from '@/lib/initials';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { CheckAll } from '@/components/check-all';
import { PickButton } from '@/components/pick-button';
import { PendingButton } from '@/components/pending-button';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { addMember, removeMember } from '../../actions';

const MATCH = (col: string, n: number) =>
  `($${n} = '' OR strpos(lower(${col}.full_name), lower($${n})) > 0 OR strpos(coalesce(${col}.nisn, ''), $${n}) > 0)`;

export default async function KelasDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string; q?: string; p?: string; cari?: string; pc?: string }>;
}) {
  const ctx = await guardPage('master_data:manage');
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const term = cleanTerm(sp.q), page = pageNum(sp.p);       // anggota
  const cari = cleanTerm(sp.cari), pc = pageNum(sp.pc);     // calon anggota

  const d = await withTenant(ctx.schoolId, async (q) => {
    const cls = (await q.query<{ id: string; name: string; grade_level: number; academic_year_id: string; label: string; semester: number; wali: string | null }>(
      `SELECT c.id, c.name, c.grade_level, c.academic_year_id, y.label, y.semester,
              (SELECT u.full_name FROM homeroom_assignments h JOIN users u ON u.id = h.user_id WHERE h.class_id = c.id) AS wali
         FROM classes c JOIN academic_years y ON y.id = c.academic_year_id WHERE c.id = $1`, [id])).rows[0];
    if (!cls) return null;
    const mWhere = `FROM class_members m JOIN students s ON s.id = m.student_id WHERE m.class_id = $1 AND ${MATCH('s', 2)}`;
    const count = (await q.query<{ n: number }>(`SELECT count(*)::int AS n FROM class_members WHERE class_id = $1`, [id])).rows[0].n;
    const mTotal = (await q.query<{ n: number }>(`SELECT count(*)::int AS n ${mWhere}`, [id, term])).rows[0].n;
    const members = (await q.query<{ id: string; full_name: string; nisn: string | null; nilai: number }>(
      `SELECT s.id, s.full_name, s.nisn,
              (SELECT count(*)::int FROM grades g JOIN assessments a ON a.id = g.assessment_id
                WHERE a.class_id = $1 AND g.student_id = s.id) AS nilai
         ${mWhere} ORDER BY s.full_name, s.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, [id, term])).rows;
    const fWhere = `FROM students s
       WHERE NOT EXISTS (SELECT 1 FROM class_members m JOIN classes c2 ON c2.id = m.class_id
                          WHERE m.student_id = s.id AND c2.academic_year_id = $1) AND ${MATCH('s', 2)}`;
    const fTotal = (await q.query<{ n: number }>(`SELECT count(*)::int AS n ${fWhere}`, [cls.academic_year_id, cari])).rows[0].n;
    const free = (await q.query<{ id: string; full_name: string; nisn: string | null }>(
      `SELECT s.id, s.full_name, s.nisn ${fWhere} ORDER BY s.full_name, s.id LIMIT ${PAGE_SIZE} OFFSET ${(pc - 1) * PAGE_SIZE}`,
      [cls.academic_year_id, cari])).rows;
    return { cls, count, mTotal, members, fTotal, free };
  });
  if (!d) notFound();

  const base = `/admin/data/kelas/${d.cls.id}`;
  const state = { q: term, p: page, cari, pc };
  const back = urlWith(base, state);

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <div className="subhead">
        <Link href={`/admin/data/kelas?tahun=${d.cls.academic_year_id}`} className="backlink"><Icon name="back" size={16} />Semua kelas</Link>
        <h2>Kelas {d.cls.name}</h2>
        <p>Tingkat {d.cls.grade_level}, {d.cls.label} semester {d.cls.semester}. {d.cls.wali ? `Wali: ${d.cls.wali}.` : 'Belum ada wali.'}</p>
      </div>

      <div className="split">
        <section className="card">
          <div className="cardhead">
            <h2>Anggota kelas <span className="count">{d.count}</span></h2>
            <SearchForm q={term} placeholder="Cari anggota" keep={{ cari, pc: pc > 1 ? String(pc) : undefined }}
                        resetHref={urlWith(base, { cari, pc })} />
          </div>
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Nama</th><th>NISN</th><th></th></tr></thead>
              <tbody>
                {d.members.length === 0 && <tr><td colSpan={3} className="emptycell">{term ? 'Tidak ada anggota yang cocok.' : 'Belum ada siswa di kelas ini. Pilih dari daftar di samping.'}</td></tr>}
                {d.members.map((m) => (
                  <tr key={m.id}>
                    <td><span className="person"><span className="avatar" aria-hidden="true">{initials(m.full_name)}</span><strong>{m.full_name}</strong></span></td>
                    <td data-label="NISN" className="muted">{m.nisn ?? '—'}</td>
                    <td className="actions">
                      {m.nilai === 0 && (
                        <ActionForm action={removeMember}>
                          <input type="hidden" name="classId" value={d.cls.id} />
                          <input type="hidden" name="studentId" value={m.id} />
                          <input type="hidden" name="back" value={back} />
                          <PendingButton className="btn small ghost danger" pendingText="Mengeluarkan…" aria-label={`Keluarkan ${m.full_name} dari kelas`}
                                         confirm={`Keluarkan ${m.full_name} dari kelas ${d.cls.name}?`}>Keluarkan</PendingButton>
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager total={d.mTotal} page={page} href={(n) => urlWith(base, { ...state, p: n })} />
        </section>

        <section className="card">
          <div className="cardhead">
            <h2>Tambah siswa <span className="count">{d.fTotal}</span></h2>
            <SearchForm q={cari} name="cari" placeholder="Cari siswa tanpa kelas" keep={{ q: term, p: page > 1 ? String(page) : undefined }}
                        resetHref={urlWith(base, { q: term, p: page })} />
          </div>
          <p className="muted">Hanya siswa yang belum punya kelas di {d.cls.label} semester {d.cls.semester}. Centang satu atau banyak sekaligus.</p>
          {d.free.length === 0 ? (
            <p className="emptynote">{cari ? 'Tidak ada siswa yang cocok.' : <>Semua siswa sudah punya kelas. Tambahkan siswa baru di <Link href="/admin/data/siswa">halaman Siswa</Link>.</>}</p>
          ) : (
            <ActionForm action={addMember} className="stack">
              <input type="hidden" name="classId" value={d.cls.id} />
              <input type="hidden" name="back" value={back} />
              <ul className="picklist tall">
                <li className="pickall"><label><CheckAll name="studentId" label="Pilih semua di halaman ini" /> Pilih semua di halaman ini</label></li>
                {d.free.map((s) => (
                  <li key={s.id}>
                    <label>
                      <input type="checkbox" name="studentId" value={s.id} />
                      <span>{s.full_name}</span>
                      <small className="muted">{s.nisn ?? 'tanpa NISN'}</small>
                    </label>
                  </li>
                ))}
              </ul>
              <PickButton name="studentId" action={`Masukkan ke ${d.cls.name}`} pendingText="Memasukkan…" />
            </ActionForm>
          )}
          <Pager total={d.fTotal} page={pc} href={(n) => urlWith(base, { ...state, pc: n })} />
        </section>
      </div>
    </>
  );
}
