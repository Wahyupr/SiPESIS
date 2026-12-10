import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { can } from '@/lib/rbac/policy';
import { assignCoach, assignTeaching, createUser, grantRole, removeCoach, removeTeaching, revokeRole, setHomeroom } from './actions';

export default async function PenggunaPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const ctx = await guardPage('role:manage');
  const { ok, err } = await searchParams;

  const d = await withTenant(ctx.schoolId, async (q) => {
    const users = await q.query<{ id: string; full_name: string; email: string | null; roles: string[] }>(
      `SELECT u.id, u.full_name, u.email, array_agg(r.key ORDER BY r.key) AS roles
         FROM user_roles ur JOIN users u ON u.id = ur.user_id JOIN roles r ON r.id = ur.role_id
        GROUP BY u.id ORDER BY u.full_name`);
    const roles = await q.query<{ key: string; name: string }>(
      `SELECT key, name FROM roles WHERE school_id IS NULL OR school_id = $1 ORDER BY name`, [ctx.schoolId]);
    const classes = await q.query<{ id: string; name: string }>('SELECT id, name FROM classes ORDER BY name');
    const subjects = await q.query<{ id: string; name: string }>('SELECT id, name FROM subjects ORDER BY name');
    const teaching = await q.query<{ id: string; teacher: string; class_name: string; subject_name: string }>(
      `SELECT ta.id, u.full_name AS teacher, c.name AS class_name, s.name AS subject_name
         FROM teaching_assignments ta JOIN users u ON u.id = ta.user_id
         JOIN classes c ON c.id = ta.class_id JOIN subjects s ON s.id = ta.subject_id
        ORDER BY c.name, s.name`);
    const homeroom = await q.query<{ class_name: string; teacher: string }>(
      `SELECT c.name AS class_name, u.full_name AS teacher FROM homeroom_assignments h
         JOIN classes c ON c.id = h.class_id JOIN users u ON u.id = h.user_id ORDER BY c.name`);
    const ekskul = await q.query<{ id: string; name: string }>('SELECT id, name FROM extracurriculars ORDER BY name');
    const coaches = await q.query<{ ekskul_id: string; ekskul: string; user_id: string; coach: string }>(
      `SELECT e.id AS ekskul_id, e.name AS ekskul, u.id AS user_id, u.full_name AS coach
         FROM extracurricular_coaches ec JOIN extracurriculars e ON e.id = ec.extracurricular_id
         JOIN users u ON u.id = ec.user_id ORDER BY e.name, u.full_name`);
    return { users: users.rows, roles: roles.rows, classes: classes.rows, subjects: subjects.rows, teaching: teaching.rows, homeroom: homeroom.rows,
             ekskul: ekskul.rows, coaches: coaches.rows };
  });

  const roleName = Object.fromEntries(d.roles.map((r) => [r.key, r.name]));
  const teachers = d.users.filter((u) => u.roles.includes('guru_mapel'));
  const walis = d.users.filter((u) => u.roles.includes('wali_kelas'));
  const pembina = d.users.filter((u) => u.roles.includes('pembina_ekskul'));
  const canCreate = can(ctx, 'user:manage', { schoolId: ctx.schoolId });

  return (
    <>
      <div><h1>Pengguna & peran</h1><span className="muted">Peran menentukan fitur; penugasan menentukan data yang boleh disentuh.</span></div>
      {ok && <div className="notice ok" role="status">{ok}</div>}
      {err && <div className="notice" role="alert">{err}</div>}

      <section className="card scroll">
        <h2>Pengguna sekolah</h2>
        <table className="table">
          <thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Tambah peran</th></tr></thead>
          <tbody>
            {d.users.map((u) => (
              <tr key={u.id}>
                <td>{u.full_name}</td>
                <td data-label="Email">{u.email}</td>
                <td data-label="Peran">
                  {u.roles.map((k) => (
                    <form key={k} action={revokeRole} style={{ display: 'inline' }}>
                      <input type="hidden" name="userId" value={u.id} />
                      <input type="hidden" name="roleKey" value={k} />
                      <span className="pill">{roleName[k] ?? k}{' '}
                        {u.id !== ctx.userId && <button type="submit" aria-label={`Cabut ${roleName[k] ?? k} dari ${u.full_name}`} style={{ border: 0, background: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}>×</button>}
                      </span>
                    </form>
                  ))}
                </td>
                <td data-label="Tambah peran">
                  <form action={grantRole} className="row" style={{ alignItems: 'center' }}>
                    <input type="hidden" name="userId" value={u.id} />
                    <select name="roleKey" aria-label={`Peran untuk ${u.full_name}`}>
                      {d.roles.filter((r) => !u.roles.includes(r.key)).map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
                    </select>
                    <button className="btn small" type="submit">Tambah</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {canCreate && (
        <form action={createUser} className="card">
          <h2>Tambah pengguna</h2>
          <div className="row">
            <label className="field">Nama lengkap<input name="fullName" required /></label>
            <label className="field">Email<input name="email" type="email" required /></label>
            <label className="field">Kata sandi awal<input name="password" type="password" minLength={10} autoComplete="new-password" required /></label>
            <label className="field">Peran
              <select name="roleKey">{d.roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select>
            </label>
            <button className="btn primary" type="submit">Buat</button>
          </div>
        </form>
      )}

      <section className="card scroll">
        <h2>Penugasan mengajar</h2>
        <p className="muted" style={{ margin: 0 }}>Guru Mapel hanya dapat mengakses kelas+mapel yang tercantum di sini.</p>
        <table className="table">
          <thead><tr><th>Guru</th><th>Kelas</th><th>Mapel</th><th></th></tr></thead>
          <tbody>
            {d.teaching.length === 0 && <tr><td colSpan={4} className="muted">Belum ada penugasan.</td></tr>}
            {d.teaching.map((t) => (
              <tr key={t.id}>
                <td>{t.teacher}</td><td data-label="Kelas">{t.class_name}</td><td data-label="Mapel">{t.subject_name}</td>
                <td className="actions"><form action={removeTeaching}><input type="hidden" name="assignmentId" value={t.id} /><button className="btn small danger" type="submit">Hapus</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
        <form action={assignTeaching} className="row">
          <label className="field">Guru<select name="userId">{teachers.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></label>
          <label className="field">Kelas<select name="classId">{d.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field">Mapel<select name="subjectId">{d.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <button className="btn primary" type="submit">Tugaskan</button>
        </form>
      </section>

      <section className="card scroll">
        <h2>Wali kelas</h2>
        <table className="table">
          <thead><tr><th>Kelas</th><th>Wali kelas</th></tr></thead>
          <tbody>
            {d.homeroom.length === 0 && <tr><td colSpan={2} className="muted">Belum ada wali kelas.</td></tr>}
            {d.homeroom.map((h) => <tr key={h.class_name}><td>{h.class_name}</td><td data-label="Wali kelas">{h.teacher}</td></tr>)}
          </tbody>
        </table>
        <form action={setHomeroom} className="row">
          <label className="field">Kelas<select name="classId">{d.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field">Wali kelas<select name="userId">{walis.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></label>
          <button className="btn primary" type="submit">Simpan</button>
        </form>
      </section>

      <section className="card scroll">
        <h2>Pembina ekstrakurikuler</h2>
        <p className="muted" style={{ margin: 0 }}>Pembina mengisi anggota dan nilai ekstrakurikuler binaannya. Daftar ekstrakurikuler ada di Data master.</p>
        <table className="table">
          <thead><tr><th>Ekstrakurikuler</th><th>Pembina</th><th></th></tr></thead>
          <tbody>
            {d.coaches.length === 0 && <tr><td colSpan={3} className="muted">Belum ada pembina.</td></tr>}
            {d.coaches.map((c) => (
              <tr key={`${c.ekskul_id}:${c.user_id}`}>
                <td>{c.ekskul}</td><td data-label="Pembina">{c.coach}</td>
                <td className="actions">
                  <form action={removeCoach}>
                    <input type="hidden" name="ekskulId" value={c.ekskul_id} />
                    <input type="hidden" name="userId" value={c.user_id} />
                    <button className="btn small danger" type="submit" aria-label={`Hapus ${c.coach} dari pembina ${c.ekskul}`}>Hapus</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.ekskul.length > 0 && pembina.length > 0 ? (
          <form action={assignCoach} className="row">
            <label className="field">Ekstrakurikuler<select name="ekskulId">{d.ekskul.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
            <label className="field">Pembina<select name="userId">{pembina.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></label>
            <button className="btn primary" type="submit">Tugaskan</button>
          </form>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            {d.ekskul.length === 0 ? 'Tambahkan ekstrakurikuler dulu di Data master.' : 'Beri peran Pembina Ekskul ke seorang pengguna dulu.'}
          </p>
        )}
      </section>
    </>
  );
}
