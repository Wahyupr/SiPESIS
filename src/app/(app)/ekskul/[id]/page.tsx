import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { PREDICATE_LABEL } from '@/lib/report';
import { ActionForm } from '@/components/action-form';
import { CheckAll } from '@/components/check-all';
import { Flash } from '@/components/flash';
import { Pager, PAGE_SIZE, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import { PickButton } from '@/components/pick-button';
import { addEkskulMembers, removeEkskulMember, saveEkskulGrades } from '../actions';

export default async function EkskulDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string; cari?: string; pc?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const session = await getSession();
  if (!session) redirect('/login');
  const ctx = await guardPage('extracurricular:write', { schoolId: session.schoolId, extracurricularId: id });
  const cari = cleanTerm(sp.cari), pc = pageNum(sp.pc);

  const d = await withTenant(ctx.schoolId, async (q) => {
    const e = (await q.query<{ name: string }>('SELECT name FROM extracurriculars WHERE id = $1', [id])).rows[0];
    if (!e) return null;
    const year = (await q.query<{ id: string; label: string; semester: number }>(
      'SELECT id, label, semester FROM academic_years WHERE is_active')).rows[0];
    if (!year) return { e, year: null, members: [], free: [], fTotal: 0 };
    const members = (await q.query<{ id: string; full_name: string; class_name: string | null; predicate: string | null; note: string | null; locked: boolean }>(
      `SELECT s.id, s.full_name, c.name AS class_name, em.predicate, em.note,
              EXISTS (SELECT 1 FROM reports r JOIN classes rc ON rc.id = r.class_id
                       WHERE r.student_id = s.id AND rc.academic_year_id = em.academic_year_id AND r.status <> 'draft') AS locked
         FROM extracurricular_members em JOIN students s ON s.id = em.student_id
         LEFT JOIN class_members m ON m.student_id = s.id AND m.class_id IN (SELECT id FROM classes WHERE academic_year_id = em.academic_year_id)
         LEFT JOIN classes c ON c.id = m.class_id
        WHERE em.extracurricular_id = $1 AND em.academic_year_id = $2 ORDER BY c.name, s.full_name`, [id, year.id])).rows;
    const fWhere = `FROM students s JOIN class_members m ON m.student_id = s.id
                    JOIN classes c ON c.id = m.class_id AND c.academic_year_id = $2
       WHERE NOT EXISTS (SELECT 1 FROM extracurricular_members em
                          WHERE em.extracurricular_id = $1 AND em.academic_year_id = $2 AND em.student_id = s.id)
         AND ($3 = '' OR strpos(lower(s.full_name), lower($3)) > 0 OR strpos(lower(c.name), lower($3)) > 0)`;
    const fTotal = (await q.query<{ n: number }>(`SELECT count(*)::int AS n ${fWhere}`, [id, year.id, cari])).rows[0]!.n;
    const free = (await q.query<{ id: string; full_name: string; class_name: string }>(
      `SELECT s.id, s.full_name, c.name AS class_name ${fWhere}
        ORDER BY c.name, s.full_name, s.id LIMIT ${PAGE_SIZE} OFFSET ${(pc - 1) * PAGE_SIZE}`, [id, year.id, cari])).rows;
    return { e, year, members, free, fTotal };
  });
  if (!d) notFound();

  const base = `/ekskul/${id}`;
  const back = urlWith(base, { cari, pc });
  const hidden = (<><input type="hidden" name="ekskulId" value={id} /><input type="hidden" name="back" value={back} /></>);
  const open = d.members.filter((m) => !m.locked).length;

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <PageHead title={d.e.name} back={{ href: '/ekskul', label: 'Semua ekstrakurikuler' }}>
        {d.year ? `${d.year.label} semester ${d.year.semester}` : 'Belum ada tahun ajaran aktif.'}
      </PageHead>

      {d.year && (
        <div className="split">
          <section className="card">
            <h2>Anggota dan nilai <span className="count">{d.members.length}</span></h2>
            <div className="scroll">
              <table className="table">
                <thead><tr><th>Nama siswa</th><th>Predikat</th><th>Keterangan</th><th></th></tr></thead>
                <tbody>
                  {d.members.length === 0 && <tr><td colSpan={4} className="emptycell">Belum ada anggota. Pilih siswa dari daftar di samping.</td></tr>}
                  {d.members.map((m) => (
                    <tr key={m.id}>
                      <td><strong>{m.full_name}</strong><small>{m.class_name ?? '—'}</small></td>
                      {m.locked ? (
                        <>
                          <td data-label="Predikat">{m.predicate ? PREDICATE_LABEL[m.predicate] : '—'}</td>
                          <td data-label="Keterangan">{m.note ?? ''}</td>
                          <td className="actions"><span className="pill">Rapor terkunci</span></td>
                        </>
                      ) : (
                        <>
                          {/* Isian memakai atribut form: tabel tidak bisa dibungkus formulir nilai karena tiap baris punya formulir Keluarkan. */}
                          <td data-label="Predikat">
                            <select key={m.predicate} form="nilai-ekskul" name={`p:${m.id}`} defaultValue={m.predicate ?? ''} aria-label={`Predikat ${m.full_name}`}>
                              <option value="">—</option>
                              {Object.entries(PREDICATE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                            </select>
                          </td>
                          <td data-label="Keterangan">
                            <input form="nilai-ekskul" name={`k:${m.id}`} defaultValue={m.note ?? ''} maxLength={300} aria-label={`Keterangan ${m.full_name}`} placeholder="mis. Aktif dalam perkemahan" />
                          </td>
                          <td className="actions">
                            <ActionForm action={removeEkskulMember}>
                              {hidden}<input type="hidden" name="studentId" value={m.id} />
                              <PendingButton className="btn small ghost danger" pendingText="Mengeluarkan…" aria-label={`Keluarkan ${m.full_name}`}
                                             confirm={`Keluarkan ${m.full_name} dari ${d.e.name}?${m.predicate || m.note ? ' Predikat dan keterangannya ikut terhapus.' : ''}`}>Keluarkan</PendingButton>
                            </ActionForm>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {open > 0 && <ActionForm id="nilai-ekskul" action={saveEkskulGrades} className="savebar">{hidden}<PendingButton pendingText="Menyimpan…">Simpan nilai</PendingButton></ActionForm>}
          </section>

          <section className="card">
            <div className="cardhead">
              <h2>Tambah anggota <span className="count">{d.fTotal}</span></h2>
              <SearchForm q={cari} name="cari" placeholder="Cari nama atau kelas" resetHref={base} />
            </div>
            {d.free.length === 0 ? (
              <p className="emptynote">{cari ? 'Tidak ada siswa yang cocok.' : 'Semua siswa yang berkelas di tahun ajaran aktif sudah menjadi anggota.'}</p>
            ) : (
              <ActionForm action={addEkskulMembers} className="stack">
                {hidden}
                <ul className="picklist tall">
                  <li className="pickall"><label><CheckAll name="studentId" label="Pilih semua di halaman ini" /> Pilih semua di halaman ini</label></li>
                  {d.free.map((s) => (
                    <li key={s.id}>
                      <label>
                        <input type="checkbox" name="studentId" value={s.id} />
                        <span>{s.full_name}</span>
                        <small>{s.class_name}</small>
                      </label>
                    </li>
                  ))}
                </ul>
                <PickButton name="studentId" action="Tambahkan" pendingText="Menambahkan…" />
              </ActionForm>
            )}
            <Pager total={d.fTotal} page={pc} href={(n) => urlWith(base, { cari, pc: n })} />
          </section>
        </div>
      )}
    </>
  );
}
