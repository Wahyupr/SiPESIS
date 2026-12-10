import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { Flash } from '@/components/flash';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { createStudent, deleteStudent, importStudents, importStudentsExcel } from '../actions';

const BASE = '/admin/data/siswa';

export default async function SiswaPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; err?: string; q?: string; p?: string; kelas?: string }>;
}) {
  const ctx = await guardPage('master_data:manage');
  const sp = await searchParams;
  const term = cleanTerm(sp.q);
  const page = pageNum(sp.p);
  const kelas = sp.kelas === 'none' || isUuid(sp.kelas ?? '') ? sp.kelas! : '';

  const d = await withTenant(ctx.schoolId, async (q) => {
    // $2: '' = semua, 'none' = belum punya kelas di tahun aktif, selain itu id kelas
    const where = `WHERE ($1 = '' OR strpos(lower(s.full_name), lower($1)) > 0 OR strpos(coalesce(s.nisn, ''), $1) > 0)
      AND ($2 = '' OR ($2 = 'none') = NOT EXISTS (
            SELECT 1 FROM class_members m JOIN classes c ON c.id = m.class_id JOIN academic_years y ON y.id = c.academic_year_id
             WHERE m.student_id = s.id AND y.is_active AND ($2 = 'none' OR c.id::text = $2)))`;
    const total = (await q.query<{ n: number }>(`SELECT count(*)::int AS n FROM students s ${where}`, [term, kelas])).rows[0].n;
    const rows = (await q.query<{ id: string; full_name: string; nisn: string | null; kelas: string | null; nilai: number }>(
      `SELECT s.id, s.full_name, s.nisn,
              (SELECT string_agg(c.name, ', ') FROM class_members m JOIN classes c ON c.id = m.class_id
                 JOIN academic_years y ON y.id = c.academic_year_id WHERE m.student_id = s.id AND y.is_active) AS kelas,
              (SELECT count(*)::int FROM grades g WHERE g.student_id = s.id) AS nilai
         FROM students s ${where} ORDER BY s.full_name, s.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, [term, kelas])).rows;
    const classes = (await q.query<{ id: string; name: string }>(
      `SELECT c.id, c.name FROM classes c JOIN academic_years y ON y.id = c.academic_year_id
        WHERE y.is_active ORDER BY c.grade_level, c.name`)).rows;
    const all = (await q.query<{ n: number }>('SELECT count(*)::int AS n FROM students')).rows[0].n;
    return { total, rows, classes, all };
  });

  const filters = { q: term, kelas };
  const back = urlWith(BASE, { ...filters, p: page });
  const classOptions = d.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="foldgrid">
        <details className="card fold" open={d.all === 0}>
          <summary><span className="foldicon" aria-hidden="true">⇪</span>Impor dari Excel<small>Cepat untuk banyak siswa sekaligus</small></summary>
          <ol className="howto">
            <li><a href={`${BASE}/template`} download className="btn small">Unduh template Excel</a></li>
            <li>Isi nama, NISN, dan kelas (pilih dari dropdown) di lembar <b>Siswa</b>.</li>
            <li>Unggah file .xlsx di bawah. Baris salah ditolak semua, jadi tidak ada data setengah masuk.</li>
          </ol>
          <form action={importStudentsExcel} className="row">
            <label className="field grow">File Excel (.xlsx)
              <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
            </label>
            <label className="field">Kelas bila kolom kelas kosong
              <select name="classId"><option value="">— biarkan tanpa kelas —</option>{classOptions}</select>
            </label>
            <button className="btn primary" type="submit">Unggah &amp; impor</button>
          </form>
          <details className="subfold">
            <summary>Atau tempel langsung dari spreadsheet</summary>
            <form action={importStudents} className="stack">
              <label className="field">Satu siswa per baris: <code>Nama, NISN, Kelas</code> (NISN dan kelas boleh kosong)
                <textarea name="csv" rows={6} placeholder={'Nama, NISN, Kelas\nAhmad Fauzi, 0051234567, VII A\nSiti Aisyah'} required />
              </label>
              <div className="row">
                <label className="field">Kelas bila kolom kelas kosong
                  <select name="classId"><option value="">— biarkan tanpa kelas —</option>{classOptions}</select>
                </label>
                <button className="btn" type="submit">Impor teks</button>
              </div>
            </form>
          </details>
        </details>

        <details className="card fold">
          <summary><span className="foldicon" aria-hidden="true">+</span>Tambah satu siswa<small>Isi manual</small></summary>
          <form action={createStudent} className="stack">
            <input type="hidden" name="back" value={back} />
            <label className="field">Nama lengkap<input name="fullName" maxLength={120} required autoComplete="off" /></label>
            <div className="row">
              <label className="field grow">NISN (opsional)<input name="nisn" inputMode="numeric" pattern="\d{5,20}" autoComplete="off" /></label>
              <label className="field grow">Kelas (opsional)
                <select name="classId"><option value="">— belum ada kelas —</option>{classOptions}</select>
              </label>
            </div>
            <div><button className="btn primary" type="submit">Simpan siswa</button></div>
          </form>
        </details>
      </div>

      <section className="card">
        <div className="cardhead">
          <h2>Daftar siswa <span className="count">{d.all}</span></h2>
          <SearchForm q={term} placeholder="Cari nama atau NISN" resetHref={BASE} active={!!(term || kelas)}>
            <label className="sr-only" htmlFor="kelas">Kelas</label>
            <select id="kelas" name="kelas" defaultValue={kelas}>
              <option value="">Semua kelas</option>
              <option value="none">Belum ada kelas</option>
              {classOptions}
            </select>
          </SearchForm>
        </div>
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Nama</th><th>NISN</th><th>Kelas (tahun aktif)</th><th></th></tr></thead>
            <tbody>
              {d.rows.length === 0 && <tr><td colSpan={4} className="muted">{term || kelas ? 'Tidak ada siswa yang cocok dengan pencarian.' : 'Belum ada siswa. Impor dari Excel atau tambah satu per satu di atas.'}</td></tr>}
              {d.rows.map((s) => (
                <tr key={s.id}>
                  <td>{s.full_name}</td>
                  <td data-label="NISN" className="muted">{s.nisn ?? '—'}</td>
                  <td data-label="Kelas">{s.kelas ? <span className="pill">{s.kelas}</span> : <span className="pill warn">Belum ada kelas</span>}</td>
                  <td className="actions">
                    {s.nilai === 0 && (
                      <form action={deleteStudent}>
                        <input type="hidden" name="studentId" value={s.id} />
                        <input type="hidden" name="back" value={back} />
                        <button className="btn small danger" type="submit" aria-label={`Hapus ${s.full_name}`}>Hapus</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager total={d.total} page={page} href={(n) => urlWith(BASE, { ...filters, p: n })} />
      </section>
    </>
  );
}
