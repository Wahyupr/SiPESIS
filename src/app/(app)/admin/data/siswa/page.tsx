import Link from 'next/link';
import { initials } from '@/lib/initials';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { isUuid } from '@/lib/action-runner';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import { PendingButton } from '@/components/pending-button';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { createStudent, deleteStudent, importStudents, importStudentsExcel, updateStudent } from '../actions';
import { importAccounts, linkAccount, recordConsent, unlinkAccount } from './actions';

const BASE = '/admin/data/siswa';
export const maxDuration = 120; // detik; membuat akun sekelas butuh belasan detik

type Row = {
  id: string; full_name: string; nisn: string | null; kelas: string | null; nilai: number;
  akun: { id: string; email: string | null } | null;
  ortu: { id: string; name: string; email: string | null; setuju: boolean }[];
};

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
    const rows = (await q.query<Row>(
      `SELECT s.id, s.full_name, s.nisn,
              (SELECT string_agg(c.name, ', ') FROM class_members m JOIN classes c ON c.id = m.class_id
                 JOIN academic_years y ON y.id = c.academic_year_id WHERE m.student_id = s.id AND y.is_active) AS kelas,
              (SELECT count(*)::int FROM grades g WHERE g.student_id = s.id) AS nilai,
              (SELECT json_build_object('id', u.id, 'email', u.email) FROM users u WHERE u.id = s.user_id) AS akun,
              (SELECT coalesce(json_agg(json_build_object('id', u.id, 'name', u.full_name, 'email', u.email, 'setuju', g.consented_at IS NOT NULL)
                                        ORDER BY u.full_name), '[]')
                 FROM guardianships g JOIN users u ON u.id = g.user_id WHERE g.student_id = s.id) AS ortu
         FROM students s ${where} ORDER BY s.full_name, s.id LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`, [term, kelas])).rows;
    const classes = (await q.query<{ id: string; name: string }>(
      `SELECT c.id, c.name FROM classes c JOIN academic_years y ON y.id = c.academic_year_id
        WHERE y.is_active ORDER BY c.grade_level, c.name`)).rows;
    const all = (await q.query<{ n: number }>('SELECT count(*)::int AS n FROM students')).rows[0].n;
    const tanpa = (await q.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM students s WHERE NOT EXISTS (
         SELECT 1 FROM class_members m JOIN classes c ON c.id = m.class_id JOIN academic_years y ON y.id = c.academic_year_id
          WHERE m.student_id = s.id AND y.is_active)`)).rows[0].n;
    return { total, rows, classes, all, tanpa };
  });

  const filters = { q: term, kelas };
  const back = urlWith(BASE, { ...filters, p: page });
  const classOptions = d.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);
  const school = { schoolId: ctx.schoolId };
  const canAccounts = can(ctx, 'user:manage', school) && can(ctx, 'role:manage', school);

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />

      <section className="card">
        <div className="cardhead">
          <h2>Daftar siswa</h2>
          <div className="headtools">
            <Modal label="Impor Excel" title="Impor siswa dari Excel" icon="upload" className="btn" wide>
              <ol className="howto">
                <li><a href={`${BASE}/template`} download className="btn small">Unduh template Excel</a></li>
                <li><span>Isi nama, NISN, dan kelas (pilih dari dropdown) di lembar <b>Siswa</b>.</span></li>
                <li>Unggah file .xlsx di bawah. Bila ada baris salah, tidak ada data yang masuk.</li>
              </ol>
              <ActionForm action={importStudentsExcel} className="stack">
                <div className="row">
                  <label className="field grow">File Excel (.xlsx)
                    <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
                  </label>
                  <label className="field grow">Kelas bila kolom kelas kosong
                    <select name="classId"><option value="">— biarkan tanpa kelas —</option>{classOptions}</select>
                  </label>
                </div>
                <PendingButton pendingText="Mengimpor…">Unggah dan impor</PendingButton>
              </ActionForm>
              <details className="fold">
                <summary>Atau tempel langsung dari spreadsheet</summary>
                <ActionForm action={importStudents} className="stack">
                  <label className="field">Satu siswa per baris: Nama, NISN, Kelas
                    <textarea name="csv" rows={6} placeholder={'Nama, NISN, Kelas\nAhmad Fauzi, 0051234567, VII A\nSiti Aisyah'} required />
                    <small>NISN dan kelas boleh kosong.</small>
                  </label>
                  <label className="field">Kelas bila kolom kelas kosong
                    <select name="classId"><option value="">— biarkan tanpa kelas —</option>{classOptions}</select>
                  </label>
                  <PendingButton className="btn" pendingText="Mengimpor…">Impor teks</PendingButton>
                </ActionForm>
              </details>
            </Modal>
            {canAccounts && d.classes.length > 0 && (
              <Modal label="Akun sekelas" title="Buat akun siswa dan orang tua sekelas" icon="users" className="btn" wide>
                <ol className="howto">
                  <li>
                    <form action={`${BASE}/akun`} className="row grow">
                      <label className="field grow">Unduh daftar siswa kelas<select name="kelas" defaultValue={kelas === 'none' ? undefined : kelas || undefined}>{classOptions}</select></label>
                      <button className="btn">Unduh daftar</button>
                    </form>
                  </li>
                  <li><span>Isi email siswa serta nama dan email orang tua. Kata sandinya sudah dibuatkan. Yang emailnya kosong dilewati.</span></li>
                  <li><span>Unggah file itu di bawah, lalu bagikan kata sandinya. Setelah masuk pertama kali, pemiliknya wajib membuat yang baru.</span></li>
                </ol>
                <ActionForm action={importAccounts} className="stack">
                  <input type="hidden" name="back" value={back} />
                  <label className="field">Daftar yang sudah diisi (.xlsx)
                    <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
                    <small>Satu kelas perlu sekitar 20 detik. Bila ada baris salah, tidak ada yang disimpan.</small>
                  </label>
                  <PendingButton pendingText="Membuat akun…">Unggah dan buat akun</PendingButton>
                </ActionForm>
              </Modal>
            )}
            <Modal label="Tambah siswa" title="Tambah satu siswa">
              <ActionForm action={createStudent} className="stack">
                <input type="hidden" name="back" value={back} />
                <label className="field">Nama lengkap<input name="fullName" maxLength={120} required autoComplete="off" /></label>
                <div className="row">
                  <label className="field grow">NISN (opsional)<input name="nisn" inputMode="numeric" pattern="\d{5,20}" title="NISN berupa angka, 5–20 digit" autoComplete="off" /></label>
                  <label className="field grow">Kelas (opsional)
                    <select name="classId"><option value="">— belum ada kelas —</option>{classOptions}</select>
                  </label>
                </div>
                <PendingButton pendingText="Menyimpan…">Simpan siswa</PendingButton>
              </ActionForm>
            </Modal>
          </div>
        </div>
        <div className="cardhead">
          <nav className="chips" aria-label="Saring cepat">
            <Link href={urlWith(BASE, { q: term })} scroll={false} aria-current={kelas === '' ? 'true' : undefined}>Semua <b>{d.all}</b></Link>
            <Link href={urlWith(BASE, { q: term, kelas: 'none' })} scroll={false} aria-current={kelas === 'none' ? 'true' : undefined}>Belum ada kelas <b>{d.tanpa}</b></Link>
          </nav>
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
            <thead><tr><th>Nama</th><th>NISN</th><th>Kelas (tahun aktif)</th><th>Akun</th><th></th></tr></thead>
            <tbody>
              {d.rows.length === 0 && <tr><td colSpan={5} className="emptycell">{term || kelas ? 'Tidak ada siswa yang cocok dengan pencarian.' : 'Belum ada siswa. Mulai dengan “Impor Excel” atau “Tambah siswa”.'}</td></tr>}
              {d.rows.map((s) => (
                <tr key={s.id}>
                  <td><span className="person"><span className="avatar" aria-hidden="true">{initials(s.full_name)}</span><strong>{s.full_name}</strong></span></td>
                  <td data-label="NISN" className="muted">{s.nisn ?? '—'}</td>
                  <td data-label="Kelas">{s.kelas ? <span className="pill">{s.kelas}</span> : <span className="pill warn">Belum ada kelas</span>}</td>
                  <td data-label="Akun">
                    {!s.akun && s.ortu.length === 0 ? <span className="muted">Belum ada</span> : (
                      <span className="pills">
                        {s.akun && <span className="pill good">Siswa</span>}
                        {s.ortu.length > 0 && (s.ortu.some((o) => !o.setuju)
                          ? <span className="pill warn">Orang tua belum setuju</span> : <span className="pill good">Orang tua</span>)}
                      </span>
                    )}
                  </td>
                  <td className="actions">
                    {canAccounts && <Accounts s={s} back={back} />}
                    <Modal title="Ubah data siswa" icon="edit" className="btn small ghost iconic" aria-label={`Ubah ${s.full_name}`}>
                      <ActionForm action={updateStudent} className="stack">
                        <input type="hidden" name="studentId" value={s.id} />
                        <input type="hidden" name="back" value={back} />
                        <label className="field">Nama lengkap<input name="fullName" defaultValue={s.full_name} minLength={2} maxLength={120} required autoComplete="off" /></label>
                        <label className="field">NISN (opsional)
                          <input name="nisn" defaultValue={s.nisn ?? ''} inputMode="numeric" pattern="\d{5,20}" title="NISN berupa angka, 5–20 digit" autoComplete="off" />
                        </label>
                        <p className="hint">Nama baru langsung dipakai di daftar nilai dan rapor, termasuk rapor yang sudah terbit. Kelas siswa diatur di tab Kelas.</p>
                        <PendingButton pendingText="Menyimpan…">Simpan</PendingButton>
                      </ActionForm>
                    </Modal>
                    {s.nilai === 0 && (
                      <ActionForm action={deleteStudent}>
                        <input type="hidden" name="studentId" value={s.id} />
                        <input type="hidden" name="back" value={back} />
                        <PendingButton className="btn small ghost trash" pendingText="Menghapus…" aria-label={`Hapus ${s.full_name}`}
                                       confirm={`Hapus siswa ${s.full_name}? Data kelas, kehadiran, ekskul, dan tautan orang tuanya ikut terhapus. Tindakan ini tidak bisa dibatalkan.`}><Icon name="trash" /></PendingButton>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager total={d.total} page={page} href={(n) => urlWith(BASE, { ...filters, p: n })} />
        <p className="hint">Siswa yang sudah punya nilai tidak bisa dihapus.</p>
      </section>
    </>
  );
}

/** Akun yang boleh membuka nilai dan rapor siswa ini: akunnya sendiri dan orang tuanya. */
function Accounts({ s, back }: { s: Row; back: string }) {
  const ids = (userId?: string) => (<>
    <input type="hidden" name="studentId" value={s.id} />
    <input type="hidden" name="back" value={back} />
    {userId && <input type="hidden" name="userId" value={userId} />}
  </>);
  const unlink = (userId: string, name: string) => (
    <ActionForm action={unlinkAccount}>
      {ids(userId)}
      <PendingButton className="btn small ghost danger" pendingText="Melepas…" aria-label={`Lepas ${name}`}
                     confirm={`Lepas ${name} dari ${s.full_name}? Akun itu langsung tidak bisa melihat rapor siswa ini. Akunnya sendiri tidak dihapus.`}>Lepas</PendingButton>
    </ActionForm>
  );
  const password = (
    <label className="field">Kata sandi awal
      <input name="password" autoComplete="off" spellCheck={false} minLength={10} />
      <small>Minimal 10 karakter, wajib diganti saat masuk pertama. Kosongkan bila emailnya sudah punya akun di sekolah ini.</small>
    </label>
  );
  const addParent = (
    <ActionForm action={linkAccount} className="stack">
      {ids()}
      <input type="hidden" name="role" value="orang_tua" />
      <label className="field">Email orang tua<input name="email" type="email" required autoComplete="off" /></label>
      <label className="field">Nama lengkap<input name="name" maxLength={120} autoComplete="off" /></label>
      {password}
      <label className="check"><input type="checkbox" name="consent" /> Sudah setuju data anaknya dibuka lewat aplikasi (UU PDP)</label>
      <PendingButton pendingText="Menghubungkan…">Hubungkan orang tua</PendingButton>
    </ActionForm>
  );
  return (
    <Modal title={`Akun untuk ${s.full_name}`} icon="users" className="btn small ghost iconic" aria-label={`Akun ${s.full_name}`}>
      <section className="modal-part">
        <h3>Siswa</h3>
        {s.akun ? <ul className="rows"><li><span>{s.akun.email}</span>{unlink(s.akun.id, s.akun.email ?? 'akun siswa')}</li></ul> : (
          <ActionForm action={linkAccount} className="stack">
            {ids()}
            <input type="hidden" name="role" value="siswa" />
            <label className="field">Email siswa<input name="email" type="email" required autoComplete="off" /></label>
            {password}
            <PendingButton pendingText="Menghubungkan…">Hubungkan akun siswa</PendingButton>
          </ActionForm>
        )}
      </section>
      <section className="modal-part">
        <h3>Orang tua atau wali</h3>
        {s.ortu.length > 0 && (
          <ul className="rows">
            {s.ortu.map((o) => (
              <li key={o.id}>
                <span className="person"><span><strong>{o.name}</strong><small>{o.email}</small></span></span>
                <span className="pills">
                  {!o.setuju && (
                    <ActionForm action={recordConsent}>
                      {ids(o.id)}
                      <PendingButton className="btn small" pendingText="Mencatat…" aria-label={`Catat persetujuan ${o.name}`}
                                     confirm={`Catat bahwa ${o.name} sudah setuju? Setelah ini ia bisa melihat rapor ${s.full_name}. Pastikan persetujuannya memang sudah diberikan.`}>Catat persetujuan</PendingButton>
                    </ActionForm>
                  )}
                  {unlink(o.id, o.name)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {s.ortu.length > 0 ? <details className="fold"><summary>Hubungkan orang tua lain</summary>{addParent}</details> : addParent}
      </section>
    </Modal>
  );
}
