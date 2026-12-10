import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { listFilter } from '@/lib/rbac/policy';
import { STATUS_LABEL, type ReportStatus } from '@/lib/report';

type ClassRow = { id: string; name: string; year: string; semester: number; n: number; subjects: number; final: number; status: ReportStatus | null };
type Published = { class_id: string; student_id: string; full_name: string; class_name: string; year: string; semester: number };

export default async function RaporPage() {
  const ctx = await guardPage('report:read');
  const f = listFilter(ctx, 'report:read');
  // all = semua kelas; wali kelas = kelas perwaliannya; siswa/orang tua = rapor terbit miliknya/anaknya.
  const classIds = f.kind === 'all' ? null : f.kind === 'restricted' ? f.classIds : [];
  const studentIds = f.kind === 'restricted' ? f.studentIds : [];

  const data = await withTenant(ctx.schoolId, async (q) => {
    const classes = classIds === null || classIds.length ? (await q.query<ClassRow>(
      `WITH subj AS (SELECT class_id, subject_id FROM teaching_assignments UNION SELECT class_id, subject_id FROM assessments)
       SELECT c.id, c.name, y.label AS year, y.semester,
              (SELECT count(*)::int FROM class_members m WHERE m.class_id = c.id) AS n,
              (SELECT count(*)::int FROM subj WHERE subj.class_id = c.id) AS subjects,
              (SELECT count(*)::int FROM subj JOIN grade_finalizations g ON g.class_id = subj.class_id AND g.subject_id = subj.subject_id
                WHERE subj.class_id = c.id) AS final,
              (SELECT min(coalesce(r.status, 'draft'))::text FROM class_members m
                 LEFT JOIN reports r ON r.class_id = m.class_id AND r.student_id = m.student_id WHERE m.class_id = c.id) AS status
         FROM classes c JOIN academic_years y ON y.id = c.academic_year_id
        WHERE $1::uuid[] IS NULL OR c.id = ANY($1)
        ORDER BY y.is_active DESC, y.label DESC, y.semester DESC, c.name`, [classIds])).rows : [];
    const published = studentIds.length ? (await q.query<Published>(
      `SELECT r.class_id, r.student_id, s.full_name, c.name AS class_name, y.label AS year, y.semester
         FROM reports r JOIN students s ON s.id = r.student_id
         JOIN classes c ON c.id = r.class_id JOIN academic_years y ON y.id = c.academic_year_id
        WHERE r.student_id = ANY($1) AND r.status = 'published'
        ORDER BY s.full_name, y.label DESC, y.semester DESC`, [studentIds])).rows : [];
    return { classes, published };
  });

  return (
    <>
      <div>
        <h1>Rapor</h1>
        <span className="muted">Rapor yang boleh Anda lihat.</span>
      </div>
      {data.classes.length > 0 && (
        <section className="card scroll">
          <h2>Kelas</h2>
          <table className="table">
            <thead><tr><th>Kelas</th><th>Tahun ajaran</th><th>Siswa</th><th>Mapel final</th><th>Status rapor</th><th /></tr></thead>
            <tbody>
              {data.classes.map((c) => {
                // Status kelas = status paling awal di antara siswanya (siswa baru tanpa rapor = draf).
                const st = c.status ?? 'draft';
                return (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td data-label="Tahun ajaran">{c.year} sem. {c.semester}</td>
                    <td data-label="Siswa">{c.n}</td>
                    <td data-label="Mapel final">{c.final}/{c.subjects}</td>
                    <td data-label="Status rapor"><span className={st === 'draft' ? 'pill warn' : 'pill'}>{STATUS_LABEL[st]}</span></td>
                    <td className="actions"><Link className="btn small" href={`/rapor/${c.id}`}>Buka</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      {studentIds.length > 0 && (
        <section className="card">
          <h2>Rapor siswa</h2>
          {data.published.length === 0
            ? <p className="muted" style={{ margin: 0 }}>Belum ada rapor yang diterbitkan sekolah.</p>
            : (
              <ul className="stack" style={{ paddingLeft: 0, listStyle: 'none' }}>
                {data.published.map((p) => (
                  <li key={`${p.class_id}:${p.student_id}`}>
                    <Link href={`/rapor/${p.class_id}/${p.student_id}`}>{p.full_name}</Link>
                    <span className="muted"> · Kelas {p.class_name}, {p.year} semester {p.semester}</span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      )}
      {data.classes.length === 0 && studentIds.length === 0 && <p className="muted">Tidak ada rapor yang dapat ditampilkan.</p>}
    </>
  );
}
