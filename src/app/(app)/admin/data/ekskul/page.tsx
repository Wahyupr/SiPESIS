import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { Flash } from '@/components/flash';
import { createEkskul, deleteEkskul } from '../actions';

const BASE = '/admin/data/ekskul';

export default async function EkskulPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('master_data:manage');
  const sp = await searchParams;

  const rows = await withTenant(ctx.schoolId, async (q) => (await q.query<{ id: string; name: string; coaches: string | null; members: number }>(
    `SELECT e.id, e.name,
            (SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name) FROM extracurricular_coaches ec
               JOIN users u ON u.id = ec.user_id WHERE ec.extracurricular_id = e.id) AS coaches,
            (SELECT count(*)::int FROM extracurricular_members m JOIN academic_years y ON y.id = m.academic_year_id
              WHERE m.extracurricular_id = e.id AND y.is_active) AS members
       FROM extracurriculars e ORDER BY e.name`)).rows);

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <form action={createEkskul} className="card">
        <h2>Tambah ekstrakurikuler</h2>
        <input type="hidden" name="back" value={BASE} />
        <div className="row">
          <label className="field grow">Nama — pisahkan dengan koma untuk menambah banyak sekaligus
            <input name="name" placeholder="Pramuka, PMR, Futsal" maxLength={2000} required autoComplete="off" />
          </label>
          <button className="btn primary" type="submit">Tambah</button>
        </div>
      </form>

      <section className="card">
        <h2>Ekstrakurikuler <span className="count">{rows.length}</span></h2>
        <p className="muted" style={{ margin: 0 }}>
          Pembina ditetapkan di <Link href="/admin/pengguna">Pengguna &amp; peran</Link>; pembina lalu mengisi anggota dan nilainya di menu Ekstrakurikuler.
        </p>
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Nama</th><th>Pembina</th><th>Anggota (tahun aktif)</th><th></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={4} className="muted">Belum ada ekstrakurikuler.</td></tr>}
              {rows.map((e) => (
                <tr key={e.id}>
                  <td>{e.name}</td>
                  <td data-label="Pembina" className={e.coaches ? '' : 'muted'}>{e.coaches ?? '—'}</td>
                  <td data-label="Anggota">{e.members}</td>
                  <td className="actions">
                    {!e.coaches && e.members === 0 && (
                      <form action={deleteEkskul}>
                        <input type="hidden" name="ekskulId" value={e.id} />
                        <input type="hidden" name="back" value={BASE} />
                        <button className="btn small danger" type="submit" aria-label={`Hapus ${e.name}`}>Hapus</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
