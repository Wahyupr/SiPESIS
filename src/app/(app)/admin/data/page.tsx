import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { Bubbles } from '@/components/bubbles';
import { Flash } from '@/components/flash';
import { Icon, type IconName } from '@/components/icon';

type Step = { href: string; icon: IconName; title: string; n: number | null; done: boolean; detail: string; todo?: { href: string; text: string } };

export default async function DataOverview({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('master_data:manage');
  const { ok, err } = await searchParams;

  const d = await withTenant(ctx.schoolId, async (q) => (await q.query<{
    tahun: string | null; mapel: number; kelas: number; tanpa_wali: number; siswa: number; terdaftar: number; guru: number; ekskul: number; tanpa_pembina: number;
  }>(`WITH k AS (SELECT c.id FROM classes c JOIN academic_years y ON y.id = c.academic_year_id WHERE y.is_active)
      SELECT (SELECT label || ' semester ' || semester FROM academic_years WHERE is_active) AS tahun,
             (SELECT count(*)::int FROM subjects) AS mapel,
             (SELECT count(*)::int FROM k) AS kelas,
             (SELECT count(*)::int FROM k WHERE NOT EXISTS (SELECT 1 FROM homeroom_assignments h WHERE h.class_id = k.id)) AS tanpa_wali,
             (SELECT count(*)::int FROM students) AS siswa,
             (SELECT count(DISTINCT m.student_id)::int FROM class_members m JOIN k ON k.id = m.class_id) AS terdaftar,
             (SELECT count(*)::int FROM teaching_assignments t JOIN k ON k.id = t.class_id) AS guru,
             (SELECT count(*)::int FROM extracurriculars) AS ekskul,
             (SELECT count(*)::int FROM extracurriculars e
               WHERE NOT EXISTS (SELECT 1 FROM extracurricular_coaches c WHERE c.extracurricular_id = e.id)) AS tanpa_pembina`)).rows[0]!);

  const steps: Step[] = [
    { href: '/admin/data/tahun-ajaran', icon: 'calendar', title: 'Tahun ajaran', n: null, done: !!d.tahun, detail: d.tahun ?? 'Belum ada yang aktif' },
    { href: '/admin/data/mapel', icon: 'book', title: 'Mata pelajaran', n: d.mapel, done: d.mapel > 0, detail: 'mapel terdaftar' },
    { href: '/admin/data/kelas', icon: 'door', title: 'Kelas', n: d.kelas, done: d.kelas > 0, detail: 'kelas di tahun ajaran aktif',
      todo: d.tanpa_wali > 0 ? { href: '/admin/pengguna?bagian=wali', text: `${d.tanpa_wali} belum punya wali` } : undefined },
    { href: '/admin/data/siswa', icon: 'users', title: 'Siswa', n: d.siswa, done: d.siswa > 0, detail: 'siswa terdaftar',
      todo: d.siswa > d.terdaftar ? { href: '/admin/data/siswa?kelas=none', text: `${d.siswa - d.terdaftar} belum punya kelas` } : undefined },
    { href: '/admin/pengguna?bagian=mengajar', icon: 'teacher', title: 'Penugasan guru', n: d.guru, done: d.guru > 0, detail: 'mapel per kelas sudah ada gurunya' },
  ];
  const next = steps.find((s) => !s.done);
  const done = steps.filter((s) => s.done).length;
  // Ekskul pelengkap: tidak dihitung sebagai langkah wajib.
  const cards: Step[] = [...steps, {
    href: '/admin/data/ekskul', icon: 'star', title: 'Ekstrakurikuler', n: d.ekskul, done: true, detail: 'ekskul terdaftar (opsional)',
    todo: d.tanpa_pembina > 0 ? { href: '/admin/pengguna?bagian=pembina', text: `${d.tanpa_pembina} belum punya pembina` } : undefined,
  }];

  return (
    <>
      <Flash ok={ok} err={err} />
      {next && (
        <section className="card setup" aria-label="Kelengkapan data">
          <Bubbles n={done} total={steps.length} />
          <div>
            <h3>Langkah berikutnya: isi {next.title.toLowerCase()}</h3>
            <p>{done} dari {steps.length} data wajib sudah terisi. Isi berurutan agar pilihan di langkah berikutnya tersedia.</p>
          </div>
          <Link href={next.href} className="btn primary">Isi sekarang</Link>
        </section>
      )}
      <div className="datagrid">
        {cards.map((s) => (
          <div key={s.title} className={`card itemcard linked ${s === next ? 'is-next' : ''}`}>
            <div className="itemcard-top">
              <strong><Link href={s.href} className="stretch">{s.title}</Link></strong>
              <Icon name={s.icon} size={22} />
            </div>
            <span>{s.n !== null && <b className="itemcard-n">{s.n.toLocaleString('id-ID')}</b>} {s.detail}</span>
            <div className="itemcard-foot">
              {!s.done && <span className="pill warn">Belum diisi</span>}
              {s.todo && <Link href={s.todo.href} className="pill warn todo-link">{s.todo.text}</Link>}
              <Icon name="arrow" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
