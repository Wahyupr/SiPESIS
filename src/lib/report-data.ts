import 'server-only';
import type { PoolClient } from 'pg';
import { summarize, type Item, type ReportStatus, type Summary } from './report';

/** Kunci per kelas: pengajuan rapor vs buka kunci nilai (penilaian/actions.ts) tidak saling balap. */
export async function lockReports(q: PoolClient, classId: string) {
  await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`report:${classId}`]);
}

/** Mapel kelas = yang punya guru pengampu atau sudah punya kolom penilaian. */
const SUBJECTS = `SELECT subject_id FROM teaching_assignments WHERE class_id = $1
                  UNION SELECT subject_id FROM assessments WHERE class_id = $1`;

/** Data rapor satu kelas (atau satu siswa bila studentId diisi). null = kelas tidak ada di sekolah ini. */
export async function loadRapor(q: PoolClient, classId: string, studentId: string | null = null) {
  const head = (await q.query<{
    class_name: string; year: string; semester: number; school: string; wali: string | null; kepsek: string | null;
  }>(
    `SELECT c.name AS class_name, y.label AS year, y.semester, sc.name AS school, u.full_name AS wali,
            (SELECT k.full_name FROM user_roles ur JOIN roles r ON r.id = ur.role_id AND r.key = 'kepala_sekolah'
               JOIN users k ON k.id = ur.user_id AND k.is_active
              WHERE ur.school_id = c.school_id AND (ur.expires_at IS NULL OR ur.expires_at > now())
              ORDER BY ur.granted_at LIMIT 1) AS kepsek
       FROM classes c JOIN academic_years y ON y.id = c.academic_year_id JOIN schools sc ON sc.id = c.school_id
       LEFT JOIN homeroom_assignments h ON h.class_id = c.id LEFT JOIN users u ON u.id = h.user_id
      WHERE c.id = $1`, [classId])).rows[0];
  if (!head) return null;

  const students = (await q.query<{
    id: string; full_name: string; nisn: string | null; status: ReportStatus;
    sick: number; permit: number; absent: number; note: string | null;
  }>(
    `SELECT s.id, s.full_name, s.nisn, coalesce(r.status, 'draft')::text AS status,
            coalesce(r.sick, 0) AS sick, coalesce(r.permit, 0) AS permit, coalesce(r.absent, 0) AS absent, r.note
       FROM class_members m JOIN students s ON s.id = m.student_id
       LEFT JOIN reports r ON r.class_id = m.class_id AND r.student_id = m.student_id
      WHERE m.class_id = $1 AND ($2::uuid IS NULL OR s.id = $2::uuid) ORDER BY s.full_name`,
    [classId, studentId])).rows;

  const subjects = (await q.query<{ id: string; name: string; teacher: string | null; final: boolean }>(
    `SELECT s.id, s.name, u.full_name AS teacher,
            EXISTS (SELECT 1 FROM grade_finalizations f WHERE f.class_id = $1 AND f.subject_id = s.id) AS final
       FROM subjects s
       LEFT JOIN teaching_assignments ta ON ta.class_id = $1 AND ta.subject_id = s.id
       LEFT JOIN users u ON u.id = ta.user_id
      WHERE s.id IN (${SUBJECTS}) ORDER BY s.name`, [classId])).rows;

  const rows = (await q.query<Item & { subject_id: string; student_id: string }>(
    `SELECT a.subject_id, g.student_id, a.name, a.kind::text AS kind, a.weight::float8 AS weight,
            GREATEST(g.value, g.remedial)::float8 AS value
       FROM assessments a JOIN grades g ON g.assessment_id = a.id
      WHERE a.class_id = $1 AND ($2::uuid IS NULL OR g.student_id = $2::uuid)
      ORDER BY a.created_at, a.name`, [classId, studentId])).rows;
  const items = new Map<string, Item[]>();
  for (const r of rows) {
    const k = `${r.student_id}:${r.subject_id}`;
    items.set(k, [...(items.get(k) ?? []), r]);
  }
  const results = new Map<string, Summary>([...items].map(([k, v]) => [k, summarize(v)]));

  // Ekskul pada tahun ajaran (semester) kelas ini.
  const ek = (await q.query<{ student_id: string; name: string; predicate: string | null; note: string | null }>(
    `SELECT em.student_id, e.name, em.predicate, em.note
       FROM extracurricular_members em JOIN extracurriculars e ON e.id = em.extracurricular_id
       JOIN classes c ON c.id = $1 AND c.academic_year_id = em.academic_year_id
       JOIN class_members m ON m.class_id = c.id AND m.student_id = em.student_id
      WHERE $2::uuid IS NULL OR em.student_id = $2::uuid ORDER BY e.name`, [classId, studentId])).rows;
  const ekskul = new Map<string, typeof ek>();
  for (const e of ek) ekskul.set(e.student_id, [...(ekskul.get(e.student_id) ?? []), e]);

  return { ...head, students, subjects, results, ekskul };
}

export type Rapor = NonNullable<Awaited<ReturnType<typeof loadRapor>>>;

/** Syarat pengajuan: semua mapel final dan tidak ada nilai kosong (mis. siswa yang masuk setelah finalisasi). */
export async function readiness(q: PoolClient, classId: string) {
  return (await q.query<{ subjects: number; open: number; empty: number; members: number }>(
    `WITH subj AS (${SUBJECTS})
     SELECT (SELECT count(*)::int FROM subj) AS subjects,
            (SELECT count(*)::int FROM subj WHERE NOT EXISTS (
               SELECT 1 FROM grade_finalizations f WHERE f.class_id = $1 AND f.subject_id = subj.subject_id)) AS open,
            (SELECT count(*)::int FROM assessments a JOIN class_members m ON m.class_id = a.class_id
               LEFT JOIN grades g ON g.assessment_id = a.id AND g.student_id = m.student_id
              WHERE a.class_id = $1 AND g.id IS NULL) AS empty,
            (SELECT count(*)::int FROM class_members WHERE class_id = $1) AS members`, [classId])).rows[0]!;
}
