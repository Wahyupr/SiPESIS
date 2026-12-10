import { withTenant } from '@/lib/db';
import { AuthzError, requireSchoolPermission } from '@/lib/rbac/guard';
import { studentTemplate } from '@/lib/excel';

/** Unduh template-siswa.xlsx; dropdown kelas berisi kelas tahun ajaran aktif. */
export async function GET() {
  try {
    const ctx = await requireSchoolPermission('master_data:manage');
    const d = await withTenant(ctx.schoolId, async (q) => ({
      year: (await q.query<{ label: string }>(`SELECT label || ' semester ' || semester AS label FROM academic_years WHERE is_active`)).rows[0]?.label ?? 'aktif',
      classes: (await q.query<{ name: string }>(
        `SELECT c.name FROM classes c JOIN academic_years y ON y.id = c.academic_year_id
          WHERE y.is_active ORDER BY c.grade_level, c.name`)).rows.map((r) => r.name),
    }));
    const body = await studentTemplate(d.classes, d.year);
    return new Response(body as BodyInit, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="template-siswa.xlsx"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    if (e instanceof AuthzError) return new Response('Akses ditolak', { status: e.code === 'FORBIDDEN' ? 403 : 401 });
    throw e;
  }
}
