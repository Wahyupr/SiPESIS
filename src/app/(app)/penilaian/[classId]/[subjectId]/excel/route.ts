import { isUuid } from '@/lib/action-runner';
import { getSession } from '@/lib/auth/session';
import { withTenant } from '@/lib/db';
import { gradeTemplate, xlsxResponse } from '@/lib/excel';
import { scoreLabel } from '@/lib/grades';
import { AuthzError, requirePermission } from '@/lib/rbac/guard';

/** Unduh file nilai: siswa dan kolom kelas+mapel ini, berikut nilai yang sudah tersimpan. */
export async function GET(_: Request, { params }: { params: Promise<{ classId: string; subjectId: string }> }) {
  const { classId, subjectId } = await params;
  try {
    const session = await getSession();
    if (!session) throw new AuthzError('UNAUTHENTICATED');
    if (!isUuid(classId) || !isUuid(subjectId)) return new Response('Kelas tidak ditemukan', { status: 404 });
    const ctx = await requirePermission('grade:write', { schoolId: session.schoolId, classId, subjectId });
    const d = await withTenant(ctx.schoolId, async (q) => ({
      title: (await q.query<{ t: string }>(`SELECT s.name || ' ' || c.name AS t FROM classes c, subjects s WHERE c.id = $1 AND s.id = $2`, [classId, subjectId])).rows[0]?.t,
      cols: (await q.query<{ id: string; name: string; kind: string }>(
        'SELECT id, name, kind FROM assessments WHERE class_id = $1 AND subject_id = $2 ORDER BY created_at, name', [classId, subjectId])).rows,
      rows: (await q.query<{ id: string; name: string; scores: Record<string, number> | null }>(
        `SELECT s.id, s.full_name AS name,
                (SELECT jsonb_object_agg(g.assessment_id, g.value::float8) FROM grades g JOIN assessments a ON a.id = g.assessment_id
                  WHERE g.student_id = s.id AND a.class_id = $1 AND a.subject_id = $2) AS scores
           FROM class_members m JOIN students s ON s.id = m.student_id WHERE m.class_id = $1 ORDER BY s.full_name`, [classId, subjectId])).rows,
    }));
    if (!d.title) return new Response('Kelas tidak ditemukan', { status: 404 });
    const body = await gradeTemplate(d.title, d.cols.map((c, i) => ({ id: c.id, label: scoreLabel(c, i) })),
      d.rows.map((r) => ({ id: r.id, name: r.name, scores: d.cols.map((c) => r.scores?.[c.id]) })));
    return xlsxResponse(body, `nilai-${d.title.replace(/[^A-Za-z0-9]+/g, '-')}.xlsx`);
  } catch (e) {
    if (e instanceof AuthzError) return new Response('Akses ditolak', { status: e.code === 'FORBIDDEN' ? 403 : 401 });
    throw e;
  }
}
