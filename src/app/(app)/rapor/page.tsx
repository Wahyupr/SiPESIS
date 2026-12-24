import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { listFilter } from '@/lib/rbac/policy';
import type { ReportStatus } from '@/lib/report';
import { Bubbles, StatusMark } from '@/components/bubbles';
import { Icon } from '@/components/icon';
import { PageHead } from '@/components/page-head';

type ClassRow = { id: string; name: string; wali: string | null; year: string; semester: number; n: number; subjects: number; final: number; status: ReportStatus | null };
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
       SELECT c.id, c.name, u.full_name AS wali, y.label AS year, y.semester,
              (SELECT count(*)::int FROM class_members m WHERE m.class_id = c.id) AS n,
              (SELECT count(*)::int FROM subj WHERE subj.class_id = c.id) AS subjects,
              (SELECT count(*)::int FROM subj JOIN grade_finalizations g ON g.class_id = subj.class_id AND g.subject_id = subj.subject_id
                WHERE subj.class_id = c.id) AS final,
              (SELECT min(coalesce(r.status, 'draft'))::text FROM class_members m
                 LEFT JOIN reports r ON r.class_id = m.class_id AND r.student_id = m.student_id WHERE m.class_id = c.id) AS status
         FROM classes c JOIN academic_years y ON y.id = c.academic_year_id
         LEFT JOIN homeroom_assignments h ON h.class_id = c.id LEFT JOIN users u ON u.id = h.user_id
        WHERE $1::uuid[] IS NULL OR c.id = ANY($1)
        ORDER BY y.is_active DESC, y.label DESC, y.semester DESC, c.grade_level, c.name`, [classIds])).rows : [];
    const published = studentIds.length ? (await q.query<Published>(
      `SELECT r.class_id, r.student_id, s.full_name, c.name AS class_name, y.label AS year, y.semester
         FROM reports r JOIN students s ON s.id = r.student_id
         JOIN classes c ON c.id = r.class_id JOIN academic_years y ON y.id = c.academic_year_id
        WHERE r.student_id = ANY($1) AND r.status = 'published'
        ORDER BY s.full_name, y.label DESC, y.semester DESC`, [studentIds])).rows : [];
    return { classes, published };
  });

  const yearOf = (c: ClassRow) => `${c.year} semester ${c.semester}`;
  const years = [...new Set(data.classes.map(yearOf))];

  return (
    <>
      <PageHead title="Rapor">{data.classes.length === 0 ? 'Rapor yang sudah diterbitkan sekolah.' : 'Buka kelas untuk meninjau, mengajukan, atau mencetak rapornya.'}</PageHead>
      {years.map((y) => {
        const list = data.classes.filter((c) => yearOf(c) === y);
        return (
          <section key={y} className="card">
            <div className="cardhead">
              <h2>{y} <span className="count">{list.length}</span></h2>
              <span className="hint">Satu bulatan = satu mapel, yang penuh = nilainya final</span>
            </div>
            <ol className="answers">
              {list.map((c) => (
                <li key={c.id}>
                  <Link href={`/rapor/${c.id}`}>
                    <strong>{c.name}</strong>
                    <span className="answers-who">{c.wali ?? 'Belum ada wali'}<small>{c.n} siswa</small></span>
                    <Bubbles n={c.final} total={c.subjects} />
                    <span className="answers-n">{c.final}/{c.subjects}<span className="sr-only"> mapel final</span></span>
                    {/* Status kelas = status paling awal di antara siswanya (siswa baru tanpa rapor = draf). */}
                    <StatusMark status={c.status ?? 'draft'} />
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
      {studentIds.length > 0 && (data.published.length === 0 ? <p className="emptynote">Belum ada rapor yang diterbitkan sekolah.</p> : (
        <div className="datagrid">
          {data.published.map((p) => (
            <div key={`${p.class_id}:${p.student_id}`} className="card itemcard linked">
              <div className="itemcard-top"><strong><Link href={`/rapor/${p.class_id}/${p.student_id}`} className="stretch">{p.full_name}</Link></strong></div>
              <span>Kelas {p.class_name}, {p.year} semester {p.semester}</span>
              <div className="itemcard-foot"><StatusMark status="published" /><Icon name="arrow" /></div>
            </div>
          ))}
        </div>
      ))}
      {data.classes.length === 0 && studentIds.length === 0 && (
        <p className="emptynote">{ctx.roles.some((r) => r.key === 'siswa' || r.key === 'orang_tua')
          ? 'Belum ada rapor yang bisa Anda lihat: akun ini belum dihubungkan ke siswa, atau persetujuan orang tuanya belum dicatat. Hubungi operator sekolah.'
          : 'Tidak ada rapor yang dapat ditampilkan.'}</p>
      )}
    </>
  );
}
