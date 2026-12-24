import Link from 'next/link';
import { withTenant } from '@/lib/db';
import { initials } from '@/lib/initials';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { ActionForm } from '@/components/action-form';
import { Flash } from '@/components/flash';
import { PAGE_SIZE, Pager, SearchForm, cleanTerm, pageNum, urlWith } from '@/components/list-tools';
import { Modal } from '@/components/modal';
import { PageHead } from '@/components/page-head';
import { PendingButton } from '@/components/pending-button';
import {
  activateUser, assignCoach, assignTeaching, createUser, deactivateUser, grantRole, removeCoach, removeTeaching, resetMfa, resetPassword, revokeRole, setHomeroom,
} from './actions';

const BASE = '/admin/pengguna';
const TABS = { pengguna: 'Pengguna', mengajar: 'Guru mengajar', wali: 'Wali kelas', pembina: 'Pembina ekskul' } as const;
type Tab = keyof typeof TABS;

export default async function PenggunaPage({ searchParams }: {
  searchParams: Promise<{ ok?: string; err?: string; bagian?: string; q?: string; tahun?: string; p?: string }>;
}) {
  const ctx = await guardPage('role:manage');
  const sp = await searchParams;
  const tab: Tab = sp.bagian && sp.bagian in TABS ? sp.bagian as Tab : 'pengguna';
  const term = cleanTerm(sp.q);
  const page = pageNum(sp.p);

  const d = await withTenant(ctx.schoolId, async (q) => {
    const users = (await q.query<{ id: string; full_name: string; email: string | null; is_active: boolean; mfa_enabled: boolean; is_platform_admin: boolean; elsewhere: boolean; roles: string[] }>(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.mfa_enabled, u.is_platform_admin,
              EXISTS (SELECT 1 FROM my_schools(u.id) m WHERE m.school_id <> $1) AS elsewhere, array_agg(r.key ORDER BY r.key) AS roles
         FROM user_roles ur JOIN users u ON u.id = ur.user_id JOIN roles r ON r.id = ur.role_id
        GROUP BY u.id ORDER BY u.is_active DESC, u.full_name`, [ctx.schoolId])).rows;
    const roles = (await q.query<{ key: string; name: string }>(
      `SELECT key, name FROM roles WHERE school_id IS NULL OR school_id = $1 ORDER BY name`, [ctx.schoolId])).rows;

    // Kelas bernama sama bisa ada di beberapa tahun ajaran, jadi penugasan selalu dilihat per tahun.
    const years = (await q.query<{ id: string; label: string; semester: number; is_active: boolean }>(
      'SELECT id, label, semester, is_active FROM academic_years ORDER BY label DESC, semester DESC')).rows;
    const year = years.find((y) => y.id === sp.tahun) ?? years.find((y) => y.is_active) ?? years[0];
    const classes = !year ? [] : (await q.query<{ id: string; name: string; wali_id: string | null; wali: string | null }>(
      `SELECT c.id, c.name, h.user_id AS wali_id, u.full_name AS wali
         FROM classes c LEFT JOIN homeroom_assignments h ON h.class_id = c.id LEFT JOIN users u ON u.id = h.user_id
        WHERE c.academic_year_id = $1 ORDER BY c.grade_level, c.name`, [year.id])).rows;
    const teaching = tab !== 'mengajar' || !year ? [] : (await q.query<{ id: string; teacher: string; class_name: string; subject_name: string }>(
      `SELECT ta.id, u.full_name AS teacher, c.name AS class_name, s.name AS subject_name
         FROM teaching_assignments ta JOIN users u ON u.id = ta.user_id
         JOIN classes c ON c.id = ta.class_id JOIN subjects s ON s.id = ta.subject_id
        WHERE c.academic_year_id = $1 AND strpos(lower(u.full_name || ' ' || c.name || ' ' || s.name), lower($2)) > 0
        ORDER BY c.grade_level, c.name, s.name`, [year.id, term])).rows;
    const subjects = tab !== 'mengajar' ? [] : (await q.query<{ id: string; name: string }>('SELECT id, name FROM subjects ORDER BY name')).rows;
    const ekskul = tab !== 'pembina' ? [] : (await q.query<{ id: string; name: string }>('SELECT id, name FROM extracurriculars ORDER BY name')).rows;
    const coaches = tab !== 'pembina' ? [] : (await q.query<{ ekskul_id: string; ekskul: string; user_id: string; coach: string }>(
      `SELECT e.id AS ekskul_id, e.name AS ekskul, u.id AS user_id, u.full_name AS coach
         FROM extracurricular_coaches ec JOIN extracurriculars e ON e.id = ec.extracurricular_id
         JOIN users u ON u.id = ec.user_id ORDER BY e.name, u.full_name`)).rows;
    return { users, roles, years, year, classes, subjects, teaching, ekskul, coaches };
  });

  const roleName = Object.fromEntries(d.roles.map((r) => [r.key, r.name]));
  const withRole = (key: string) => d.users.filter((u) => u.is_active && u.roles.includes(key))
    .map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>);
  const canManage = can(ctx, 'user:manage', { schoolId: ctx.schoolId });
  const has = (text: string) => text.toLowerCase().includes(term.toLowerCase());

  const bagian = tab === 'pengguna' ? undefined : tab;
  const tahun = d.year && !d.year.is_active ? d.year.id : undefined;
  const back = <input type="hidden" name="back" value={urlWith(BASE, { bagian, tahun, q: term, p: page })} />;
  const search = (placeholder: string, perYear = false) => (
    <SearchForm q={term} placeholder={placeholder} keep={{ bagian }} resetHref={urlWith(BASE, { bagian })} active={!!(term || (perYear && tahun))}>
      {perYear && d.year && (
        <select key={d.year.id} name="tahun" defaultValue={d.year.id} aria-label="Tahun ajaran">
          {d.years.map((y) => <option key={y.id} value={y.id}>{y.label} smt {y.semester}{y.is_active ? ' (aktif)' : ''}</option>)}
        </select>
      )}
    </SearchForm>
  );
  const noYear = <p className="emptynote">Buat <Link href="/admin/data/tahun-ajaran">tahun ajaran</Link> dan kelasnya dulu di Data master.</p>;

  const users = d.users.filter((u) => has(`${u.full_name} ${u.email ?? ''} ${u.roles.map((k) => roleName[k] ?? k).join(' ')}`));
  const homerooms = d.classes.filter((c) => has(`${c.name} ${c.wali ?? ''}`));
  const coaches = d.coaches.filter((c) => has(`${c.ekskul} ${c.coach}`));
  const teachers = withRole('guru_mapel'), walis = withRole('wali_kelas'), pembina = withRole('pembina_ekskul');

  return (
    <>
      <PageHead title="Pengguna & peran">Peran menentukan fitur yang terlihat. Penugasan menentukan data yang boleh disentuh.</PageHead>
      <Flash ok={sp.ok} err={sp.err} />
      <nav className="tabs" aria-label="Pengguna dan penugasan">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link key={t} href={urlWith(BASE, { bagian: t === 'pengguna' ? undefined : t })} aria-current={t === tab ? 'page' : undefined}>{TABS[t]}</Link>
        ))}
      </nav>

      {tab === 'pengguna' && (
        <section className="card">
          <div className="cardhead">
            <h2>Pengguna sekolah <span className="count">{users.length}</span></h2>
            <div className="headtools">
              {search('Cari nama, email, atau peran')}
              {canManage && (
                <Modal label="Tambah pengguna" title="Tambah pengguna">
                  <ActionForm action={createUser} className="stack">
                    {back}
                    <label className="field">Nama lengkap<input name="fullName" required autoComplete="off" /></label>
                    <label className="field">Email<input name="email" type="email" required autoComplete="off" /></label>
                    <label className="field">Kata sandi awal
                      <input name="password" type="password" minLength={10} autoComplete="new-password" required />
                      <small>Minimal 10 karakter. Pengguna wajib menggantinya saat masuk pertama.</small>
                    </label>
                    <label className="field">Peran
                      <select name="roleKey">{d.roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select>
                      <small>Akun siswa dan orang tua sebaiknya dibuat dari Data master → Siswa, supaya langsung terhubung ke siswanya.</small>
                    </label>
                    <PendingButton pendingText="Membuat akun…">Buat akun</PendingButton>
                  </ActionForm>
                </Modal>
              )}
            </div>
          </div>
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Nama</th><th>Peran</th><th>Akun</th><th></th></tr></thead>
              <tbody>
                {users.length === 0 && <tr><td colSpan={4} className="emptycell">Tidak ada pengguna yang cocok.</td></tr>}
                {users.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((u) => {
                  const rest = d.roles.filter((r) => !u.roles.includes(r.key));
                  return (
                    <tr key={u.id}>
                      <td><span className="person"><span className="avatar" aria-hidden="true">{initials(u.full_name)}</span><span><strong>{u.full_name}</strong><small>{u.email}</small></span></span></td>
                      <td data-label="Peran"><span className="pills">{u.roles.map((k) => <span key={k} className="pill">{roleName[k] ?? k}</span>)}</span></td>
                      <td data-label="Akun"><span className="pills">
                        <span className={u.is_active ? 'pill good' : 'pill warn'}>{u.is_active ? 'Aktif' : 'Nonaktif'}</span>
                        {u.mfa_enabled && <span className="pill">MFA</span>}
                      </span></td>
                      <td className="actions">
                        <Modal label="Kelola" title={u.full_name} icon="settings" className="btn small" aria-label={`Kelola ${u.full_name}`}>
                          <section className="modal-part">
                            <h3>Peran</h3>
                            <ul className="rows">
                              {u.roles.map((k) => (
                                <li key={k}>
                                  <span>{roleName[k] ?? k}</span>
                                  {u.id !== ctx.userId && (
                                    <ActionForm action={revokeRole}>
                                      {back}
                                      <input type="hidden" name="userId" value={u.id} />
                                      <input type="hidden" name="roleKey" value={k} />
                                      <PendingButton className="btn small ghost danger" pendingText="Mencabut…" aria-label={`Cabut ${roleName[k] ?? k} dari ${u.full_name}`}
                                                     confirm={`Cabut peran ${roleName[k] ?? k} dari ${u.full_name}? Aksesnya lewat peran ini langsung berhenti.`}>Cabut</PendingButton>
                                    </ActionForm>
                                  )}
                                </li>
                              ))}
                            </ul>
                            {rest.length > 0 && (
                              <ActionForm action={grantRole} className="row">
                                {back}
                                <input type="hidden" name="userId" value={u.id} />
                                <label className="field grow">Tambah peran
                                  <select name="roleKey">{rest.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select>
                                </label>
                                <PendingButton className="btn" pendingText="Menambah…">Tambah</PendingButton>
                              </ActionForm>
                            )}
                          </section>
                          <section className="modal-part">
                            <h3>Akun</h3>
                            {u.id === ctx.userId ? <p className="hint">Ini akun Anda. Ganti kata sandi lewat <Link href="/akun">Akun saya</Link>.</p>
                              : u.elsewhere ? <p className="hint">Akun ini juga dipakai sekolah lain, jadi kata sandi dan statusnya tidak bisa diubah dari sini.</p>
                              : !canManage || u.is_platform_admin ? <p className="hint">Akun ini tidak bisa diubah dari sini.</p> : (
                              <>
                                <ActionForm action={resetPassword} className="row">
                                  {back}
                                  <input type="hidden" name="userId" value={u.id} />
                                  <label className="field grow">Kata sandi baru<input name="password" minLength={10} autoComplete="off" spellCheck={false} required /></label>
                                  <PendingButton className="btn" pendingText="Menyimpan…" confirm={`Ganti kata sandi ${u.full_name}? Semua perangkatnya akan keluar.`}>Reset kata sandi</PendingButton>
                                </ActionForm>
                                <div className="row">
                                  {u.mfa_enabled && (
                                    <ActionForm action={resetMfa}>
                                      {back}
                                      <input type="hidden" name="userId" value={u.id} />
                                      <PendingButton className="btn" pendingText="Mereset…" confirm={`Reset MFA ${u.full_name}? Pastikan permintaan ini benar dari orangnya.`}>Reset MFA</PendingButton>
                                    </ActionForm>
                                  )}
                                  <ActionForm action={u.is_active ? deactivateUser : activateUser}>
                                    {back}
                                    <input type="hidden" name="userId" value={u.id} />
                                    {u.is_active
                                      ? <PendingButton className="btn danger" pendingText="Menonaktifkan…" confirm={`Nonaktifkan ${u.full_name}? Akun langsung keluar dan tidak bisa masuk. Data dan penugasannya tetap tersimpan.`}>Nonaktifkan akun</PendingButton>
                                      : <PendingButton className="btn" pendingText="Mengaktifkan…">Aktifkan akun</PendingButton>}
                                  </ActionForm>
                                </div>
                              </>
                            )}
                          </section>
                        </Modal>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager total={users.length} page={page} href={(n) => urlWith(BASE, { q: term, p: n })} />
        </section>
      )}

      {tab === 'mengajar' && (!d.year || d.classes.length === 0 ? noYear : (
        <section className="card">
          <div className="cardhead">
            <h2>Guru mengajar <span className="count">{d.teaching.length}</span></h2>
            <div className="headtools">
              {search('Cari guru, kelas, atau mapel', true)}
              <Modal label="Tugaskan guru" title="Tugaskan guru">
                {teachers.length === 0 || d.subjects.length === 0
                  ? <p className="emptynote">{d.subjects.length === 0 ? 'Tambahkan mata pelajaran dulu di Data master.' : 'Beri peran Guru Mapel ke seorang pengguna dulu di tab Pengguna.'}</p> : (
                  <ActionForm action={assignTeaching} className="stack">
                    {back}
                    <label className="field">Guru<select name="userId">{teachers}</select></label>
                    <label className="field">Kelas<select name="classId">{d.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                    <label className="field">Mapel<select name="subjectId">{d.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                    <p className="hint">Bila mapel di kelas itu sudah ada gurunya, penugasannya dipindah ke guru ini.</p>
                    <PendingButton pendingText="Menugaskan…">Tugaskan</PendingButton>
                  </ActionForm>
                )}
              </Modal>
            </div>
          </div>
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Kelas</th><th>Mapel</th><th>Guru</th><th></th></tr></thead>
              <tbody>
                {d.teaching.length === 0 && <tr><td colSpan={4} className="emptycell">{term ? 'Tidak ada penugasan yang cocok.' : 'Belum ada penugasan. Klik “Tugaskan guru” untuk memulai.'}</td></tr>}
                {d.teaching.map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.class_name}</strong></td>
                    <td data-label="Mapel">{t.subject_name}</td>
                    <td data-label="Guru">{t.teacher}</td>
                    <td className="actions">
                      <ActionForm action={removeTeaching}>
                        {back}
                        <input type="hidden" name="assignmentId" value={t.id} />
                        <PendingButton className="btn small ghost danger" pendingText="Menghapus…" aria-label={`Hapus penugasan ${t.teacher}, ${t.subject_name} ${t.class_name}`}
                                       confirm={`Hapus penugasan ${t.teacher} di ${t.class_name}? Ia tidak bisa lagi membuka nilai ${t.subject_name} kelas ini. Nilai yang sudah masuk tetap tersimpan.`}>Hapus</PendingButton>
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Guru mapel hanya bisa membuka kelas dan mapel yang tercantum di sini.</p>
        </section>
      ))}

      {tab === 'wali' && (!d.year || d.classes.length === 0 ? noYear : (
        <section className="card">
          <div className="cardhead">
            <h2>Wali kelas <span className="count">{homerooms.filter((c) => c.wali).length}/{homerooms.length}</span></h2>
            {search('Cari kelas atau wali', true)}
          </div>
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Kelas</th><th>Wali kelas</th><th></th></tr></thead>
              <tbody>
                {homerooms.length === 0 && <tr><td colSpan={3} className="emptycell">Tidak ada kelas yang cocok.</td></tr>}
                {homerooms.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.name}</strong></td>
                    <td data-label="Wali kelas">{c.wali ?? <span className="pill warn">Belum ada wali</span>}</td>
                    <td className="actions">
                      <Modal label={c.wali ? 'Ganti' : 'Tetapkan'} title={`Wali kelas ${c.name}`} icon="edit" className="btn small" aria-label={`${c.wali ? 'Ganti' : 'Tetapkan'} wali kelas ${c.name}`}>
                        {walis.length === 0 ? <p className="emptynote">Beri peran Wali Kelas ke seorang pengguna dulu di tab Pengguna.</p> : (
                          <ActionForm action={setHomeroom} className="stack">
                            {back}
                            <input type="hidden" name="classId" value={c.id} />
                            <label className="field">Wali kelas<select key={c.wali_id} name="userId" defaultValue={c.wali_id ?? undefined}>{walis}</select></label>
                            <PendingButton pendingText="Menyimpan…">Simpan</PendingButton>
                          </ActionForm>
                        )}
                      </Modal>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {tab === 'pembina' && (
        <section className="card">
          <div className="cardhead">
            <h2>Pembina ekstrakurikuler <span className="count">{coaches.length}</span></h2>
            <div className="headtools">
              {search('Cari ekskul atau pembina')}
              <Modal label="Tugaskan pembina" title="Tugaskan pembina">
                {d.ekskul.length === 0 || pembina.length === 0
                  ? <p className="emptynote">{d.ekskul.length === 0 ? 'Tambahkan ekstrakurikuler dulu di Data master.' : 'Beri peran Pembina Ekskul ke seorang pengguna dulu di tab Pengguna.'}</p> : (
                  <ActionForm action={assignCoach} className="stack">
                    {back}
                    <label className="field">Ekstrakurikuler<select name="ekskulId">{d.ekskul.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
                    <label className="field">Pembina<select name="userId">{pembina}</select></label>
                    <PendingButton pendingText="Menugaskan…">Tugaskan</PendingButton>
                  </ActionForm>
                )}
              </Modal>
            </div>
          </div>
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Ekstrakurikuler</th><th>Pembina</th><th></th></tr></thead>
              <tbody>
                {coaches.length === 0 && <tr><td colSpan={3} className="emptycell">{term ? 'Tidak ada pembina yang cocok.' : 'Belum ada pembina. Klik “Tugaskan pembina” untuk memulai.'}</td></tr>}
                {coaches.map((c) => (
                  <tr key={`${c.ekskul_id}:${c.user_id}`}>
                    <td><strong>{c.ekskul}</strong></td>
                    <td data-label="Pembina">{c.coach}</td>
                    <td className="actions">
                      <ActionForm action={removeCoach}>
                        {back}
                        <input type="hidden" name="ekskulId" value={c.ekskul_id} />
                        <input type="hidden" name="userId" value={c.user_id} />
                        <PendingButton className="btn small ghost danger" pendingText="Menghapus…" aria-label={`Hapus ${c.coach} dari pembina ${c.ekskul}`}
                                       confirm={`Hapus ${c.coach} dari pembina ${c.ekskul}? Nilai ekskul yang sudah masuk tetap tersimpan.`}>Hapus</PendingButton>
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Pembina mengisi anggota dan nilai ekstrakurikuler binaannya.</p>
        </section>
      )}
    </>
  );
}
