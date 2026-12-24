import { withTenant } from '@/lib/db';
import { listFilter } from '@/lib/rbac/policy';
import type { AuthzContext } from '@/lib/rbac/types';

export interface GradeRow {
  class_id: string; class_name: string; subject_id: string; subject_name: string; teacher: string; year: string | null;
  final: boolean; filled: number; total: number;
}

/** Kelas + mapel yang boleh dibaca pengguna, tahun aktif dulu. year = null untuk tahun aktif. */
export function loadGradeRows(ctx: AuthzContext, term = ''): Promise<GradeRow[]> {
  const f = listFilter(ctx, 'grade:read');
  // Daftar dibatasi di level query (bukan disaring di UI): scope menentukan WHERE.
  return withTenant(ctx.schoolId, async (q) => {
    const base = `
      SELECT ta.class_id, c.name AS class_name, ta.subject_id, s.name AS subject_name, u.full_name AS teacher,
             CASE WHEN y.is_active THEN NULL ELSE y.label || ' smt ' || y.semester END AS year,
             EXISTS (SELECT 1 FROM grade_finalizations f WHERE f.class_id = ta.class_id AND f.subject_id = ta.subject_id) AS final,
             (SELECT count(*)::int FROM grades g JOIN assessments a ON a.id = g.assessment_id
               WHERE a.class_id = ta.class_id AND a.subject_id = ta.subject_id) AS filled,
             (SELECT count(*)::int FROM class_members m WHERE m.class_id = ta.class_id)
               * (SELECT count(*)::int FROM assessments a WHERE a.class_id = ta.class_id AND a.subject_id = ta.subject_id) AS total
        FROM teaching_assignments ta
        JOIN classes c  ON c.id = ta.class_id
        JOIN academic_years y ON y.id = c.academic_year_id
        JOIN subjects s ON s.id = ta.subject_id
        JOIN users u    ON u.id = ta.user_id
       WHERE strpos(lower(c.name || ' ' || s.name || ' ' || u.full_name), lower($1)) > 0`;
    const order = 'ORDER BY y.is_active DESC, y.label DESC, y.semester DESC, c.grade_level, c.name, s.name';
    if (f.kind === 'all') return (await q.query<GradeRow>(`${base} ${order}`, [term])).rows;
    if (f.kind === 'restricted') {
      return (await q.query<GradeRow>(
        `${base} AND ((ta.class_id::text || ':' || ta.subject_id::text) = ANY($2) OR ta.class_id = ANY($3)) ${order}`,
        [term, f.teaching, f.classIds],
      )).rows;
    }
    return [];
  });
}
