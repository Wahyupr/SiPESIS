import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { Flash } from '@/components/flash';
import { createYear, deleteYear, setActiveYear } from '../actions';

export default async function TahunAjaranPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('master_data:manage');
  const { ok, err } = await searchParams;
  const years = await withTenant(ctx.schoolId, async (q) => (await q.query<{
    id: string; label: string; semester: number; is_active: boolean; kelas: number;
  }>(`SELECT y.id, y.label, y.semester, y.is_active,
             (SELECT count(*)::int FROM classes c WHERE c.academic_year_id = y.id) AS kelas
        FROM academic_years y ORDER BY y.label DESC, y.semester DESC`)).rows);

  const now = new Date().getFullYear();
  return (
    <>
      <Flash ok={ok} err={err} />
      <section className="card scroll">
        <h2>Tahun ajaran</h2>
        <p className="muted" style={{ margin: 0 }}>Hanya satu yang aktif. Halaman nilai dan rapor memakai tahun ajaran aktif.</p>
        <table className="table">
          <thead><tr><th>Tahun ajaran</th><th>Semester</th><th>Kelas</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {years.length === 0 && <tr><td colSpan={5} className="muted">Belum ada tahun ajaran. Tambahkan yang pertama di bawah.</td></tr>}
            {years.map((y) => (
              <tr key={y.id}>
                <td>{y.label}</td>
                <td data-label="Semester">{y.semester}</td>
                <td data-label="Kelas">{y.kelas}</td>
                <td data-label="Status">{y.is_active ? <span className="pill">Aktif</span> : <span className="muted">—</span>}</td>
                <td className="actions">
                  {!y.is_active && (
                    <form action={setActiveYear}>
                      <input type="hidden" name="yearId" value={y.id} />
                      <button className="btn small" type="submit">Jadikan aktif</button>
                    </form>
                  )}
                  {y.kelas === 0 && (
                    <form action={deleteYear}>
                      <input type="hidden" name="yearId" value={y.id} />
                      <button className="btn small danger" type="submit">Hapus</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <form action={createYear} className="card">
        <h2>Tambah tahun ajaran</h2>
        <div className="row">
          <label className="field">Tahun ajaran
            <input name="label" placeholder={`${now}/${now + 1}`} pattern="\d{4}/\d{4}" required />
          </label>
          <label className="field">Semester
            <select name="semester"><option value="1">1 (Ganjil)</option><option value="2">2 (Genap)</option></select>
          </label>
          <label className="check"><input type="checkbox" name="active" /> Jadikan aktif</label>
          <button className="btn primary" type="submit">Tambah</button>
        </div>
      </form>
    </>
  );
}
