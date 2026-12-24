import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { gradesFor } from '@/lib/questions';
import { guardPage } from '@/lib/rbac/guard';
import { Flash } from '@/components/flash';
import { urlWith } from '@/components/list-tools';
import { Icon } from '@/components/icon';
import { PendingButton } from '@/components/pending-button';
import { promoteClasses } from '../actions';
import { Planner } from './planner';

const BASE = '/admin/data/kenaikan';
type Year = { id: string; label: string; semester: number; is_active: boolean };
const yearName = (y: Year) => `${y.label} smt ${y.semester}${y.is_active ? ' (aktif)' : ''}`;

export default async function KenaikanPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; err?: string; dari?: string; ke?: string }>;
}) {
  const ctx = await guardPage('master_data:manage');
  const sp = await searchParams;

  const d = await withTenant(ctx.schoolId, async (q) => {
    const years = (await q.query<Year>('SELECT id, label, semester, is_active FROM academic_years ORDER BY label, semester')).rows;
    const from = years.find((y) => y.id === sp.dari) ?? years.find((y) => y.is_active) ?? years[0];
    const to = years.find((y) => y.id === sp.ke) ?? (from && years[years.indexOf(from) + 1]);
    if (!from || !to || from.id === to.id) return { years, from, to };
    const classes = (await q.query<{ id: string; name: string; grade_level: number }>(
      'SELECT id, name, grade_level FROM classes WHERE academic_year_id = $1 ORDER BY grade_level, name', [from.id])).rows;
    const targets = (await q.query<{ id: string; name: string; grade_level: number }>(
      'SELECT id, name, grade_level FROM classes WHERE academic_year_id = $1 ORDER BY grade_level, name', [to.id])).rows;
    const members = (await q.query<{ class_id: string; id: string; full_name: string; placed: string | null }>(
      `SELECT m.class_id, s.id, s.full_name,
              (SELECT c2.name FROM class_members x JOIN classes c2 ON c2.id = x.class_id
                WHERE x.student_id = s.id AND c2.academic_year_id = $2 LIMIT 1) AS placed
         FROM class_members m JOIN classes c ON c.id = m.class_id JOIN students s ON s.id = m.student_id
        WHERE c.academic_year_id = $1 ORDER BY s.full_name`, [from.id, to.id])).rows;
    // Kelas akhir menurut jenjang sekolah, bukan tingkat tertinggi yang ada: SMA baru dengan kelas X saja belum meluluskan siapa pun.
    const level = (await q.query<{ level: string }>('SELECT level FROM schools WHERE id = $1', [ctx.schoolId])).rows[0]?.level ?? 'SMP';
    return { years, from, to, classes, targets, members, finalLevel: Math.max(...gradesFor(level)) };
  });

  const picker = (
    <form method="get" className="card">
      <h2>Kenaikan kelas</h2>
      <p>
        Pindahkan siswa per kelas ke tahun ajaran berikutnya. Pilih tahun yang sama dengan semester berbeda untuk
        melanjutkan kelas ke semester 2.
      </p>
      <div className="row">
        <label className="field grow">Dari
          <select name="dari" defaultValue={d.from?.id}>{d.years.map((y) => <option key={y.id} value={y.id}>{yearName(y)}</option>)}</select>
        </label>
        <span className="yeararrow" aria-hidden="true"><Icon name="arrow" /></span>
        <label className="field grow">Ke
          <select name="ke" defaultValue={d.to?.id ?? ''}>
            {!d.to && <option value="">— pilih —</option>}
            {d.years.map((y) => <option key={y.id} value={y.id}>{yearName(y)}</option>)}
          </select>
        </label>
        <PendingButton className="btn" pendingText="Memuat…">Tampilkan</PendingButton>
      </div>
    </form>
  );

  if (!('classes' in d) || !d.classes) {
    return (
      <>
        <Flash ok={sp.ok} err={sp.err} />
        {d.years.length > 0 && picker}
        <p className="emptynote">
          {d.from && d.to && d.from.id === d.to.id ? 'Tahun asal dan tujuan harus berbeda.'
            : <>Buat <Link href="/admin/data/tahun-ajaran">tahun ajaran tujuan</Link> dulu, lalu kembali ke sini.</>}
        </p>
      </>
    );
  }

  const { from, to, classes, targets, members } = d;
  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      {picker}
      {classes.length === 0 ? <p className="emptynote">Belum ada kelas di {yearName(from)}.</p> : (
        // key: setelah berhasil diproses, rencana lama dibuang; bila gagal, pilihan pengguna tetap.
        <Planner key={`${from.id}:${to.id}:${targets.length}:${members.filter((m) => m.placed).length}`}
                 action={promoteClasses} from={{ id: from.id, label: yearName(from) }} to={{ id: to.id, label: yearName(to) }}
                 back={urlWith(BASE, { dari: from.id, ke: to.id })} step={from.label === to.label ? 0 : 1} finalLevel={d.finalLevel}
                 classes={classes} targets={targets} members={members} />
      )}
      <p className="hint">
        Setelah selesai, aktifkan {to.label} semester {to.semester} di <Link href="/admin/data/tahun-ajaran">Tahun ajaran</Link>.
        Wali kelas dan guru mapel untuk kelas baru diatur di Pengguna &amp; peran.
      </p>
    </>
  );
}
