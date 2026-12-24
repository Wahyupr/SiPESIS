import Link from 'next/link';
import { ACTION_LABEL, ago, percent } from '@/lib/activity';
import { withTenant } from '@/lib/db';
import { fmtNum } from '@/lib/grades';
import { can, listFilter } from '@/lib/rbac/policy';
import type { AuthzContext } from '@/lib/rbac/types';
import { STATUS_LABEL, type ReportStatus } from '@/lib/report';
import { Bubbles, StatusMark } from '@/components/bubbles';
import { Icon } from '@/components/icon';
import { SkinArt } from '@/components/skin-art';

type ClassRow = {
  id: string; name: string; wali: string | null; n: number; subjects: number; final: number; status: ReportStatus | null;
  draft: number; submitted: number; approved: number; published: number;
};
type Totals = { tahun: string; siswa: number; tanpa_kelas: number; guru: number; pengguna: number; ditolak: number };

/** Dasbor sekolah hanya untuk peran yang boleh membaca nilai dan rapor SELURUH sekolah (operator, waka, kepala sekolah). */
export const seesDashboard = (ctx: AuthzContext) =>
  listFilter(ctx, 'grade:read').kind === 'all' && listFilter(ctx, 'report:read').kind === 'all';

/** Semua angka memakai tahun ajaran aktif. null = belum ada tahun ajaran aktif atau kelasnya. */
export async function loadDashboard(ctx: AuthzContext) {
  const audit = can(ctx, 'audit:read');
  return withTenant(ctx.schoolId, async (q) => {
    const classes = (await q.query<ClassRow>(
      `WITH subj AS (SELECT class_id, subject_id FROM teaching_assignments UNION SELECT class_id, subject_id FROM assessments),
            prog AS (SELECT s.class_id, count(*)::int AS subjects, count(g.class_id)::int AS final
                       FROM subj s LEFT JOIN grade_finalizations g ON g.class_id = s.class_id AND g.subject_id = s.subject_id
                      GROUP BY s.class_id),
            rep AS (SELECT m.class_id, count(*)::int AS n, min(coalesce(r.status, 'draft'))::text AS status,
                           count(*) FILTER (WHERE coalesce(r.status, 'draft') = 'draft')::int AS draft,
                           count(*) FILTER (WHERE r.status = 'submitted')::int AS submitted,
                           count(*) FILTER (WHERE r.status = 'approved')::int AS approved,
                           count(*) FILTER (WHERE r.status = 'published')::int AS published
                      FROM class_members m LEFT JOIN reports r ON r.class_id = m.class_id AND r.student_id = m.student_id
                     WHERE m.class_id IN (SELECT id FROM classes)
                     GROUP BY m.class_id)
       SELECT c.id, c.name, u.full_name AS wali, coalesce(p.subjects, 0) AS subjects, coalesce(p.final, 0) AS final,
              coalesce(r.n, 0) AS n, r.status, coalesce(r.draft, 0) AS draft, coalesce(r.submitted, 0) AS submitted,
              coalesce(r.approved, 0) AS approved, coalesce(r.published, 0) AS published
         FROM classes c JOIN academic_years y ON y.id = c.academic_year_id AND y.is_active
         LEFT JOIN prog p ON p.class_id = c.id
         LEFT JOIN rep r ON r.class_id = c.id
         LEFT JOIN homeroom_assignments h ON h.class_id = c.id
         LEFT JOIN users u ON u.id = h.user_id
        ORDER BY c.grade_level, c.name`)).rows;
    if (classes.length === 0) return null;

    const totals = (await q.query<Totals>(
      `SELECT (SELECT label || ' semester ' || semester FROM academic_years WHERE is_active) AS tahun,
              (SELECT count(*)::int FROM students) AS siswa,
              (SELECT count(*)::int FROM students s WHERE NOT EXISTS (
                 SELECT 1 FROM class_members m JOIN classes c ON c.id = m.class_id
                   JOIN academic_years y ON y.id = c.academic_year_id WHERE m.student_id = s.id AND y.is_active)) AS tanpa_kelas,
              (SELECT count(DISTINCT t.user_id)::int FROM teaching_assignments t JOIN classes c ON c.id = t.class_id
                 JOIN academic_years y ON y.id = c.academic_year_id WHERE y.is_active) AS guru,
              (SELECT count(DISTINCT user_id)::int FROM user_roles) AS pengguna,
              (SELECT count(*)::int FROM audit_logs WHERE action = 'authz.denied' AND created_at > now() - interval '7 days') AS ditolak`)).rows[0]!;

    // Nilai akhir per siswa per mapel dihitung seperti summarize() di lib/report.ts (rata-rata berbobot, dibulatkan).
    const subjects = (await q.query<{ name: string; n: number; avg: number }>(
      `SELECT s.name, count(*)::int AS n, avg(f.score)::float8 AS avg
         FROM (SELECT a.subject_id, round(sum(GREATEST(g.value, g.remedial) * a.weight) / sum(a.weight)) AS score
                 FROM grades g JOIN assessments a ON a.id = g.assessment_id
                 JOIN classes c ON c.id = a.class_id JOIN academic_years y ON y.id = c.academic_year_id
                WHERE y.is_active GROUP BY a.class_id, a.subject_id, g.student_id) f
         JOIN subjects s ON s.id = f.subject_id
        GROUP BY s.id, s.name ORDER BY avg DESC, s.name`)).rows;

    // Login tidak ditampilkan: terlalu sering dan menutupi perubahan data.
    const activity = audit ? (await q.query<{ id: string; at: Date; actor: string; action: string }>(
      `SELECT a.id::text, a.created_at AS at, u.full_name AS actor, a.action
         FROM audit_logs a JOIN users u ON u.id = a.actor_id
        WHERE a.action NOT LIKE 'auth.%' ORDER BY a.created_at DESC, a.id DESC LIMIT 7`)).rows : [];

    return { classes, totals, subjects, activity };
  });
}

type Data = NonNullable<Awaited<ReturnType<typeof loadDashboard>>>;
const STATUSES = Object.keys(STATUS_LABEL) as ReportStatus[];
const sum = <T,>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0);

export function Dashboard({ ctx, data, children }: { ctx: AuthzContext; data: Data; children: React.ReactNode }) {
  const { classes, totals: t, subjects, activity } = data;
  const mapel = sum(classes, (c) => c.subjects);
  const final = sum(classes, (c) => c.final);
  const pct = percent(final, mapel);
  const scored = sum(subjects, (s) => s.n);
  const reports = sum(classes, (c) => c.n);
  const count = (s: ReportStatus) => sum(classes, (c) => c[s]);

  const siap = classes.filter((c) => c.n > 0 && c.subjects > 0 && c.final === c.subjects && c.status === 'draft').length;
  const tanpaWali = classes.filter((c) => !c.wali).length;
  const manageData = can(ctx, 'master_data:manage');
  const tanpaKelasHref = manageData ? '/admin/data/siswa?kelas=none' : undefined;

  const todos = [
    { n: count('submitted'), text: 'rapor menunggu persetujuan', hint: can(ctx, 'report:approve') ? 'Tinjau lalu setujui.' : 'Diperiksa oleh kepala sekolah.', href: '/rapor' },
    { n: count('approved'), text: 'rapor siap diterbitkan', hint: 'Sudah disetujui, belum terlihat oleh siswa.', href: '/rapor' },
    { n: siap, text: 'kelas siap mengajukan rapor', hint: 'Semua nilai final, menunggu wali kelas.', href: '/rapor' },
    { n: mapel - final, text: 'nilai mapel belum final', hint: 'Dihitung per mapel di tiap kelas.', href: '/penilaian' },
    { n: tanpaWali, text: 'kelas belum punya wali', hint: 'Rapor diajukan oleh wali kelas.', href: can(ctx, 'role:manage') ? '/admin/pengguna?bagian=wali' : undefined },
    { n: t.tanpa_kelas, text: 'siswa belum punya kelas', hint: 'Di tahun ajaran aktif.', href: tanpaKelasHref },
    { n: can(ctx, 'audit:read') ? t.ditolak : 0, text: 'akses ditolak dalam 7 hari', hint: 'Periksa di audit trail.', href: '/admin/audit' },
  ].filter((x) => x.n > 0);

  return (
    <>
      <section className="card hero">
        <SkinArt at="hero" p={pct} />
        <div className="hero-main">
          {children}
          <ol className="steps" aria-label="Rapor menurut status">
            {STATUSES.map((s) => (
              <li key={s} style={{ '--p': `${percent(count(s), reports)}%` } as React.CSSProperties}><StatusMark status={s} /><b>{fmtNum(count(s))}</b><small>{fmtNum(percent(count(s), reports))}% dari {fmtNum(reports)} rapor</small></li>
            ))}
          </ol>
        </div>
        <div className="hero-side" style={{ '--pct': pct } as React.CSSProperties}>
          <p className="hero-n"><b>{pct}%</b> nilai final<small>{final} dari {mapel} nilai mapel, {t.tahun}.<span className="legend"> Satu bulatan = 1%.</span></small></p>
          <Bubbles n={pct} total={100} className="hundred" />
        </div>
      </section>

      <section aria-label="Ringkasan" className="stats">
        <div><span>Siswa</span><b>{fmtNum(t.siswa)}</b><small>{t.tanpa_kelas > 0 ? `${fmtNum(t.tanpa_kelas)} belum punya kelas` : 'Semua sudah punya kelas'}</small></div>
        <div><span>Kelas</span><b>{classes.length}</b><small>Rata-rata {fmtNum(Math.round(reports / classes.length))} siswa per kelas</small></div>
        <div><span>Guru mengajar</span><b>{t.guru}</b><small>Dari {t.pengguna} pengguna</small></div>
        <div>
          <span>Rata-rata nilai</span>
          <b>{scored > 0 ? (sum(subjects, (s) => s.avg * s.n) / scored).toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '–'}</b>
          <small>{scored > 0 ? `Dari ${subjects.length} mapel yang sudah dinilai` : 'Belum ada nilai masuk'}</small>
        </div>
      </section>

      <div className="dash">
        <section className="card" aria-labelledby="d-todo">
          <h2 id="d-todo">Perlu ditindaklanjuti</h2>
          {todos.length === 0 ? <p className="emptynote">Semua beres. Tidak ada yang menunggu.</p> : (
            <ul className="todo">
              {todos.map((x) => {
                const body = <><b>{fmtNum(x.n)}</b><span><strong>{x.text}</strong><small>{x.hint}</small></span></>;
                return <li key={x.text}>{x.href ? <Link href={x.href}>{body}<Icon name="arrow" /></Link> : <div>{body}</div>}</li>;
              })}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="d-kelas">
          <div className="cardhead">
            <h2 id="d-kelas">Progres tiap kelas</h2>
            <span className="hint">Satu bulatan = satu mapel, yang penuh = nilainya final</span>
          </div>
          <ol className="answers">
            {classes.map((c) => (
              <li key={c.id}>
                <Link href={`/rapor/${c.id}`}>
                  <strong>{c.name}</strong>
                  <span className="answers-who">{c.wali ?? 'Belum ada wali'}<small>{c.n} siswa</small></span>
                  <Bubbles n={c.final} total={c.subjects} />
                  <span className="answers-n">{c.final}/{c.subjects}<span className="sr-only"> mapel final</span></span>
                  <StatusMark status={c.status ?? 'draft'} />
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section className="card" aria-labelledby="d-mapel">
          <div className="cardhead"><h2 id="d-mapel">Rata-rata nilai per mapel</h2><span className="hint">Skala 0–100</span></div>
          {subjects.length === 0 ? <p className="emptynote">Belum ada nilai di tahun ajaran ini.</p> : (
            <ul className="bars">
              {subjects.map((s) => (
                <li key={s.name} title={`${s.name}: ${fmtNum(s.avg)} dari ${s.n} nilai akhir`}>
                  <span>{s.name}</span>
                  <span className="bar" aria-hidden="true"><i style={{ width: `${s.avg}%` }} /></span>
                  <b>{s.avg.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>
                </li>
              ))}
            </ul>
          )}
        </section>

        {can(ctx, 'audit:read') && (
          <section className="card" aria-labelledby="d-akt">
            <div className="cardhead"><h2 id="d-akt">Aktivitas terbaru</h2><Link href="/admin/audit">Lihat semua</Link></div>
            {activity.length === 0 ? <p className="emptynote">Belum ada aktivitas.</p> : (
              <ol className="feed">
                {activity.map((x) => (
                  <li key={x.id} className={x.action === 'authz.denied' ? 'warn' : ''}>
                    <span><strong>{x.actor}</strong> {ACTION_LABEL[x.action] ?? x.action}</span>
                    <time dateTime={x.at.toISOString()}>{ago(x.at)}</time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </>
  );
}
