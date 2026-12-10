import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { nextClassName } from '@/lib/promotion';
import { Flash } from '@/components/flash';
import { urlWith } from '@/components/list-tools';
import { promoteClasses } from '../actions';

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
    const members = (await q.query<{ class_id: string; id: string; full_name: string; placed: boolean }>(
      `SELECT m.class_id, s.id, s.full_name,
              EXISTS (SELECT 1 FROM class_members x JOIN classes c2 ON c2.id = x.class_id
                       WHERE x.student_id = s.id AND c2.academic_year_id = $2) AS placed
         FROM class_members m JOIN classes c ON c.id = m.class_id JOIN students s ON s.id = m.student_id
        WHERE c.academic_year_id = $1 ORDER BY s.full_name`, [from.id, to.id])).rows;
    return { years, from, to, classes, targets, members };
  });

  const picker = (
    <form method="get" className="card">
      <h2>Kenaikan kelas</h2>
      <p className="muted" style={{ margin: 0 }}>
        Pindahkan siswa per kelas ke tahun ajaran berikutnya. Pilih tahun yang sama dengan semester berbeda untuk
        melanjutkan kelas ke semester 2.
      </p>
      <div className="row">
        <label className="field">Dari
          <select name="dari" defaultValue={d.from?.id}>{d.years.map((y) => <option key={y.id} value={y.id}>{yearName(y)}</option>)}</select>
        </label>
        <label className="field">Ke
          <select name="ke" defaultValue={d.to?.id ?? ''}>
            {!d.to && <option value="">— pilih —</option>}
            {d.years.map((y) => <option key={y.id} value={y.id}>{yearName(y)}</option>)}
          </select>
        </label>
        <button className="btn" type="submit">Tampilkan</button>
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
  const step = from.label === to.label ? 0 : 1;
  const top = Math.max(0, ...classes.map((c) => c.grade_level));
  const back = urlWith(BASE, { dari: from.id, ke: to.id });

  const rows = classes.map((c) => {
    const list = members.filter((m) => m.class_id === c.id);
    const name = nextClassName(c.name, c.grade_level, step);
    const match = name ? targets.find((t) => t.name.toLowerCase() === name.toLowerCase()) : undefined;
    const graduate = step === 1 && c.grade_level === top;
    const pick = graduate ? '' : match?.id ?? (name ? 'new' : '');
    return { c, list, name, match, graduate, pick, placed: list.filter((m) => m.placed).length };
  });

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      {picker}

      <form action={promoteClasses} className="card">
        <input type="hidden" name="from" value={from.id} />
        <input type="hidden" name="to" value={to.id} />
        <input type="hidden" name="back" value={back} />
        <h2>{yearName(from)} → {yearName(to)}</h2>
        <p className="muted" style={{ margin: 0 }}>
          Tingkat tertinggi ({top}) otomatis dianggap lulus. Siswa tinggal kelas: buka daftar siswanya lalu centang. Mereka
          tidak dipindah dan bisa dimasukkan manual lewat halaman Kelas. Siswa yang sudah punya kelas di tahun tujuan dilewati.
        </p>
        {classes.length === 0 ? <p className="emptynote">Belum ada kelas di {yearName(from)}.</p> : (
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Kelas asal</th><th>Siswa</th><th>Kelas tujuan</th><th>Tinggal kelas</th></tr></thead>
              <tbody>
                {rows.map(({ c, list, name, match, graduate, pick, placed }) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td>
                    <td data-label="Siswa">
                      {list.length}
                      {placed > 0 && <span className="muted"> · {placed} sudah di tujuan</span>}
                    </td>
                    <td data-label="Kelas tujuan">
                      <input type="hidden" name="src" value={c.id} />
                      <label className="sr-only" htmlFor={`dst_${c.id}`}>Kelas tujuan untuk {c.name}</label>
                      <select id={`dst_${c.id}`} name={`dst_${c.id}`} defaultValue={pick}>
                        <option value="">{graduate ? 'Lulus (tidak dipindah)' : 'Tidak dipindah'}</option>
                        {name && !match && <option value="new">Buat kelas baru: {name}</option>}
                        {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                      </select>
                    </td>
                    <td data-label="Tinggal kelas">
                      {list.length === 0 ? <span className="muted">—</span> : (
                        <details>
                          <summary>Pilih siswa</summary>
                          <ul className="picklist">
                            {list.map((m) => (
                              <li key={m.id}><label><input type="checkbox" name="stay" value={m.id} /> <span>{m.full_name}</span></label></li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {classes.length > 0 && <div><button className="btn primary" type="submit">Proses kenaikan kelas</button></div>}
        <p className="muted" style={{ margin: 0 }}>
          Setelah selesai, aktifkan {to.label} semester {to.semester} di <Link href="/admin/data/tahun-ajaran">Tahun ajaran</Link>.
          Wali kelas dan guru mapel untuk kelas baru diatur di Pengguna &amp; peran.
        </p>
      </form>
    </>
  );
}
