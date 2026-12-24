import Link from 'next/link';
import { percent } from '@/lib/activity';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { listFilter } from '@/lib/rbac/policy';
import { Icon } from '@/components/icon';
import { PageHead } from '@/components/page-head';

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
      <PageHead title="Ekstrakurikuler">Anggota dan nilainya masuk ke rapor semester aktif.</PageHead>
      {rows.length === 0 && <p className="emptynote">Anda belum ditugaskan sebagai pembina. Minta operator menugaskan di Pengguna &amp; peran.</p>}
      <div className="datagrid">
        {rows.map((e) => (
          <div key={e.id} className="card itemcard linked">
            <div className="itemcard-top"><strong><Link href={`/ekskul/${e.id}`} className="stretch">{e.name}</Link></strong></div>
            <span>{e.members > 0 ? `${e.members} anggota` : 'Belum ada anggota'}</span>
            <div className="itemcard-foot">
              <span className="progress"><span className="bar" aria-hidden="true"><i style={{ width: `${percent(e.graded, e.members)}%` }} /></span><b>{e.graded}/{e.members}</b> dinilai</span>
              <Icon name="arrow" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
