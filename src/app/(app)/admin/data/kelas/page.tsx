import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { gradesFor } from '@/lib/questions';
import { guardPage } from '@/lib/rbac/guard';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PendingButton } from '@/components/pending-button';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { createClass, deleteClass, updateClass } from '../actions';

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
    // Hanya isian awal formulir: semua tingkat tetap bisa dipilih, karena satu sekolah bisa menampung dua jenjang.
    const level = (await q.query<{ level: string }>('SELECT level FROM schools WHERE id = $1', [ctx.schoolId])).rows[0]?.level ?? 'SMP';
    return { years, year, total, classes, firstGrade: gradesFor(level)[0] };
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

      <section>
        <div className="cardhead">
          <h2>Kelas <span className="count">{d.total}</span></h2>
          <div className="headtools">
          <SearchForm q={term} placeholder="Cari nama kelas" resetHref={urlWith(BASE, { tahun: d.year.id })} active={!!(term || tingkat)}>
            <label className="sr-only" htmlFor="tahun">Tahun ajaran</label>
            <select key={d.year.id} id="tahun" name="tahun" defaultValue={d.year.id}>
              {d.years.map((y) => <option key={y.id} value={y.id}>{y.label} smt {y.semester}{y.is_active ? ' (aktif)' : ''}</option>)}
            </select>
            <label className="sr-only" htmlFor="tingkat">Tingkat</label>
            <select id="tingkat" name="tingkat" defaultValue={tingkat}>
              <option value="">Semua tingkat</option>
              {LEVELS.map((n) => <option key={n} value={n}>Tingkat {n}</option>)}
            </select>
          </SearchForm>
          <Modal label="Tambah kelas" title={`Tambah kelas · ${d.year.label} semester ${d.year.semester}`}>
            <ActionForm action={createClass} className="stack">
              <input type="hidden" name="yearId" value={d.year.id} />
              <input type="hidden" name="back" value={urlWith(BASE, { tahun: d.year.id })} />
              <label className="field">Tingkat
                <select name="gradeLevel" defaultValue={tingkat || d.firstGrade}>{LEVELS.map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
              <label className="field">Nama kelas
                <textarea name="name" rows={3} placeholder={d.firstGrade === 7 ? 'VII A, VII B, VII C' : 'X A, X B, X C'} maxLength={1000} required />
                <small className="hint">Pisahkan dengan koma atau baris baru. Semuanya masuk ke tingkat yang dipilih.</small>
              </label>
              <PendingButton pendingText="Menambah…">Tambah</PendingButton>
            </ActionForm>
          </Modal>
          </div>
        </div>
        {d.classes.length === 0 && (
          <p className="emptynote">{term || tingkat ? 'Tidak ada kelas yang cocok.' : 'Belum ada kelas di tahun ajaran ini. Klik “Tambah kelas” untuk memulai.'}</p>
        )}
        {[...new Set(d.classes.map((c) => c.grade_level))].map((lvl) => (
          <div key={lvl} className="levelgroup">
            <h3>Tingkat {lvl}</h3>
            <div className="classgrid">
              {d.classes.filter((c) => c.grade_level === lvl).map((c) => (
                <div key={c.id} className="card itemcard linked">
                  <div className="itemcard-top">
                    <strong><Link href={`${BASE}/${c.id}`} className="stretch">{c.name}</Link></strong>
                    <div className="itemcard-tools">
                    <Modal title={`Ubah kelas ${c.name}`} icon="edit" className="btn small ghost iconic" aria-label={`Ubah kelas ${c.name}`}>
                      <ActionForm action={updateClass} className="stack">
                        <input type="hidden" name="classId" value={c.id} />
                        <input type="hidden" name="back" value={back} />
                        <label className="field">Nama kelas<input name="name" defaultValue={c.name} maxLength={40} required autoComplete="off" /></label>
                        <label className="field">Tingkat
                          <select key={c.grade_level} name="gradeLevel" defaultValue={c.grade_level}>
                            {[...new Set([c.grade_level, ...LEVELS])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </label>
                        <PendingButton pendingText="Menyimpan…">Simpan</PendingButton>
                      </ActionForm>
                    </Modal>
                    {c.siswa === 0 && (
                      <ActionForm action={deleteClass}>
                        <input type="hidden" name="classId" value={c.id} />
                        <input type="hidden" name="back" value={back} />
                        <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus kelas ${c.name}`}
                                       confirm={`Hapus kelas ${c.name}? Wali dan penugasan guru di kelas ini ikut terhapus. Tindakan ini tidak bisa dibatalkan.`}><Icon name="trash" /></PendingButton>
                      </ActionForm>
                    )}
                    </div>
                  </div>
                  <span>{c.wali ?? <span className="pill warn">Belum ada wali</span>}</span>
                  <div className="itemcard-foot"><Icon name="users" size={16} />{c.siswa > 0 ? `${c.siswa} siswa` : 'Masukkan siswa'}<Icon name="arrow" /></div>
                </div>
              ))}
            </div>
          </div>
        ))}
        <Pager total={d.total} page={page} href={(n) => urlWith(BASE, { ...filters, p: n })} />
        <p className="hint">Klik kelas untuk mengatur siswanya. Wali kelas diatur di <Link href="/admin/pengguna?bagian=wali">Pengguna &amp; peran</Link>. Hanya kelas tanpa siswa yang bisa dihapus.</p>
      </section>
    </>
  );
}
