import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { listFilter } from '@/lib/rbac/policy';

export default async function EkskulListPage() {
  const ctx = await guardPage('extracurricular:write');
  const f = listFilter(ctx, 'extracurricular:write');
  const ids = f.kind === 'all' ? null : f.kind === 'restricted' ? f.extracurricularIds : [];

  const rows = ids === null || ids.length ? await withTenant(ctx.schoolId, async (q) => (await q.query<{ id: string; name: string; members: number; graded: number }>(
    `SELECT e.id, e.name,
            count(m.student_id)::int AS members, count(m.predicate)::int AS graded
       FROM extracurriculars e
       LEFT JOIN extracurricular_members m ON m.extracurricular_id = e.id
             AND m.academic_year_id = (SELECT id FROM academic_years WHERE is_active)
      WHERE $1::uuid[] IS NULL OR e.id = ANY($1)
      GROUP BY e.id ORDER BY e.name`, [ids])).rows) : [];

  return (
    <>
      <div>
        <h1>Ekstrakurikuler</h1>
        <span className="muted">Ekstrakurikuler binaan Anda. Anggota dan nilainya masuk ke rapor semester aktif.</span>
      </div>
      <section className="card scroll">
        <table className="table">
          <thead><tr><th>Ekstrakurikuler</th><th>Anggota</th><th>Sudah dinilai</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={4} className="muted">Anda belum ditugaskan sebagai pembina. Minta operator menugaskan di Pengguna &amp; peran.</td></tr>}
            {rows.map((e) => (
              <tr key={e.id}>
                <td>{e.name}</td>
                <td data-label="Anggota">{e.members}</td>
                <td data-label="Sudah dinilai">{e.graded}/{e.members}</td>
                <td className="actions"><Link className="btn small" href={`/ekskul/${e.id}`}>Buka</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
