import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { Flash } from '@/components/flash';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { createClass, deleteClass } from '../actions';

const BASE = '/admin/data/kelas';
const LEVELS = [7, 8, 9, 10, 11, 12];

export default async function KelasPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; err?: string; tahun?: string; q?: string; p?: string; tingkat?: string }>;
}) {
  const ctx = await guardPage('master_data:manage');
  const sp = await searchParams;
  const term = cleanTerm(sp.q);
  const page = pageNum(sp.p);
  const tingkat = LEVELS.includes(Number(sp.tingkat)) ? sp.tingkat! : '';

  const d = await withTenant(ctx.schoolId, async (q) => {
    const years = (await q.query<{ id: string; label: string; semester: number; is_active: boolean }>(
      'SELECT id, label, semester, is_active FROM academic_years ORDER BY label DESC, semester DESC')).rows;
    const year = years.find((y) => y.id === sp.tahun) ?? years.find((y) => y.is_active) ?? years[0];
    if (!year) return { years, year, total: 0, classes: [] };
    const where = `WHERE c.academic_year_id = $1 AND ($2 = '' OR strpos(lower(c.name), lower($2)) > 0)
                     AND ($3 = '' OR c.grade_level::text = $3)`;
    const args = [year.id, term, tingkat];
    const total = (await q.query<{ n: number }>(`SELECT count(*)::int AS n FROM classes c ${where}`, args)).rows[0].n;
    const classes = (await q.query<{ id: string; name: string; grade_level: number; siswa: number; wali: string | null }>(
      `SELECT c.id, c.name, c.grade_level,
              (SELECT count(*)::int FROM class_members m WHERE m.class_id = c.id) AS siswa,
              (SELECT u.full_name FROM homeroom_assignments h JOIN users u ON u.id = h.user_id WHERE h.class_id = c.id LIMIT 1) AS wali
         FROM classes c ${where} ORDER BY c.grade_level, c.name LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, args)).rows;
    return { years, year, total, classes };
  });

  if (!d.year) {
    return (
      <>
        <Flash ok={sp.ok} err={sp.err} />
        <p className="emptynote">Buat <Link href="/admin/data/tahun-ajaran">tahun ajaran</Link> dulu sebelum menambah kelas.</p>
      </>
    );
  }

  const filters = { tahun: d.year.id, q: term, tingkat };
  const back = urlWith(BASE, { ...filters, p: page });

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />

      <form action={createClass} className="card">
        <h2>Tambah kelas <span className="muted" style={{ fontWeight: 400 }}>· {d.year.label} semester {d.year.semester}</span></h2>
        <input type="hidden" name="yearId" value={d.year.id} />
        <input type="hidden" name="back" value={back} />
        <div className="row">
          <label className="field grow">Nama kelas — pisahkan dengan koma untuk banyak sekaligus
            <input name="name" placeholder="VII A, VII B, VII C" maxLength={1000} required autoComplete="off" />
          </label>
          <label className="field">Tingkat
            <select name="gradeLevel" defaultValue={tingkat || '7'}>{LEVELS.map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <button className="btn primary" type="submit">Tambah</button>
        </div>
      </form>

      <section className="card">
        <div className="cardhead">
          <h2>Kelas <span className="count">{d.total}</span></h2>
          <SearchForm q={term} placeholder="Cari nama kelas" resetHref={urlWith(BASE, { tahun: d.year.id })} active={!!(term || tingkat)}>
            <label className="sr-only" htmlFor="tahun">Tahun ajaran</label>
            <select id="tahun" name="tahun" defaultValue={d.year.id}>
              {d.years.map((y) => <option key={y.id} value={y.id}>{y.label} smt {y.semester}{y.is_active ? ' (aktif)' : ''}</option>)}
            </select>
            <label className="sr-only" htmlFor="tingkat">Tingkat</label>
            <select id="tingkat" name="tingkat" defaultValue={tingkat}>
              <option value="">Semua tingkat</option>
              {LEVELS.map((n) => <option key={n} value={n}>Tingkat {n}</option>)}
            </select>
          </SearchForm>
        </div>
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Kelas</th><th>Tingkat</th><th>Siswa</th><th>Wali kelas</th><th></th></tr></thead>
            <tbody>
              {d.classes.length === 0 && <tr><td colSpan={5} className="muted">{term || tingkat ? 'Tidak ada kelas yang cocok.' : 'Belum ada kelas di tahun ajaran ini.'}</td></tr>}
              {d.classes.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`${BASE}/${c.id}`}><strong>{c.name}</strong></Link></td>
                  <td data-label="Tingkat">{c.grade_level}</td>
                  <td data-label="Siswa">{c.siswa}</td>
                  <td data-label="Wali kelas" className={c.wali ? '' : 'muted'}>{c.wali ?? 'Belum ditentukan'}</td>
                  <td className="actions">
                    <Link href={`${BASE}/${c.id}`} className="btn small">Kelola siswa</Link>
                    {c.siswa === 0 && (
                      <form action={deleteClass}>
                        <input type="hidden" name="classId" value={c.id} />
                        <input type="hidden" name="back" value={back} />
                        <button className="btn small danger" type="submit" aria-label={`Hapus kelas ${c.name}`}>Hapus</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager total={d.total} page={page} href={(n) => urlWith(BASE, { ...filters, p: n })} />
        <p className="muted" style={{ margin: 0 }}>Wali kelas diatur di Pengguna &amp; peran.</p>
      </section>
    </>
  );
}
