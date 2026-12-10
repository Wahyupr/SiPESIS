import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { can, listFilter } from '@/lib/rbac/policy';

interface Row { class_id: string; class_name: string; subject_id: string; subject_name: string; teacher: string; final: boolean }

export default async function PenilaianPage() {
  const ctx = await guardPage('grade:read');
  const f = listFilter(ctx, 'grade:read');

  // Daftar dibatasi di level query (bukan disaring di UI): scope menentukan WHERE.
  const rows = await withTenant(ctx.schoolId, async (q) => {
    const base = `
      SELECT ta.class_id, c.name AS class_name, ta.subject_id, s.name AS subject_name, u.full_name AS teacher,
             EXISTS (SELECT 1 FROM grade_finalizations f WHERE f.class_id = ta.class_id AND f.subject_id = ta.subject_id) AS final
        FROM teaching_assignments ta
        JOIN classes c  ON c.id = ta.class_id
        JOIN subjects s ON s.id = ta.subject_id
        JOIN users u    ON u.id = ta.user_id`;
    if (f.kind === 'all') return (await q.query<Row>(`${base} ORDER BY c.name, s.name`)).rows;
    if (f.kind === 'restricted') {
      return (await q.query<Row>(
        `${base} WHERE (ta.class_id::text || ':' || ta.subject_id::text) = ANY($1) OR ta.class_id = ANY($2)
         ORDER BY c.name, s.name`,
        [f.teaching, f.classIds],
      )).rows;
    }
    return [];
  });

  return (
    <>
      <div>
        <h1>Input nilai</h1>
        <span className="muted">Hanya kelas dan mapel yang boleh Anda akses.</span>
      </div>
      <section className="card scroll">
        <table className="table">
          <thead><tr><th>Kelas</th><th>Mapel</th><th>Guru pengampu</th><th>Status</th><th>Hak Anda</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="muted">Belum ada penugasan untuk Anda.</td></tr>}
            {rows.map((r) => {
              const res = { schoolId: ctx.schoolId, classId: r.class_id, subjectId: r.subject_id };
              return (
                <tr key={`${r.class_id}:${r.subject_id}`}>
                  <td>{r.class_name}</td><td data-label="Mapel">{r.subject_name}</td><td data-label="Guru pengampu">{r.teacher}</td>
                  <td data-label="Status">{r.final ? <span className="pill">Final</span> : <span className="muted">Draf</span>}</td>
                  <td data-label="Hak Anda">
                    <span className="pill">Lihat</span>
                    {can(ctx, 'grade:write', res) && <span className="pill">Input</span>}
                    {can(ctx, 'grade:finalize', res) && <span className="pill">Finalkan</span>}
                  </td>
                  <td className="actions"><Link className="btn small" href={`/penilaian/${r.class_id}/${r.subject_id}`}>Buka</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
