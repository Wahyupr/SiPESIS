import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { Flash } from '@/components/flash';

export default async function DataOverview({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('master_data:manage');
  const { ok, err } = await searchParams;

  const d = await withTenant(ctx.schoolId, async (q) => (await q.query<{
    tahun: string | null; mapel: number; kelas: number; siswa: number; terdaftar: number; guru: number;
  }>(`SELECT (SELECT label || ' semester ' || semester FROM academic_years WHERE is_active) AS tahun,
             (SELECT count(*)::int FROM subjects) AS mapel,
             (SELECT count(*)::int FROM classes c JOIN academic_years y ON y.id = c.academic_year_id WHERE y.is_active) AS kelas,
             (SELECT count(*)::int FROM students) AS siswa,
             (SELECT count(DISTINCT m.student_id)::int FROM class_members m JOIN classes c ON c.id = m.class_id
                JOIN academic_years y ON y.id = c.academic_year_id WHERE y.is_active) AS terdaftar,
             (SELECT count(*)::int FROM teaching_assignments) AS guru`)).rows[0]);

  const steps = [
    { href: '/admin/data/tahun-ajaran', title: 'Tahun ajaran aktif', done: !!d.tahun, detail: d.tahun ?? 'Belum ada tahun ajaran aktif' },
    { href: '/admin/data/mapel', title: 'Mata pelajaran', done: d.mapel > 0, detail: d.mapel > 0 ? `${d.mapel} mapel` : 'Belum ada mapel' },
    { href: '/admin/data/kelas', title: 'Kelas', done: d.kelas > 0, detail: d.kelas > 0 ? `${d.kelas} kelas di tahun ajaran aktif` : 'Belum ada kelas' },
    { href: '/admin/data/siswa', title: 'Siswa', done: d.siswa > 0, detail: d.siswa > 0 ? `${d.siswa} siswa, ${d.terdaftar} sudah punya kelas` : 'Belum ada siswa' },
    { href: '/admin/pengguna', title: 'Penugasan guru', done: d.guru > 0, detail: d.guru > 0 ? `${d.guru} penugasan mengajar` : 'Belum ada penugasan (di Pengguna & peran)' },
  ];
  const next = steps.findIndex((s) => !s.done);

  return (
    <>
      <Flash ok={ok} err={err} />
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={s.title} className={s.done ? 'done' : i === next ? 'next' : ''}>
            <span className="step-mark" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
            <div className="step-body">
              <strong>{s.title}</strong>
              <span>{s.detail}</span>
            </div>
            <Link href={s.href} className={`btn small ${i === next ? 'primary' : ''}`}>{s.done ? 'Kelola' : 'Isi sekarang'}</Link>
          </li>
        ))}
      </ol>
    </>
  );
}
