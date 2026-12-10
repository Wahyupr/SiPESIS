'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { withTenant } from '@/lib/db';
import { AuthzError, audit, requireSchoolPermission } from '@/lib/rbac/guard';
import { invalidateAuthz } from '@/lib/rbac/loader';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = '/admin/pengguna';

class UserError extends Error {}
const need = (ok: unknown, msg: string) => { if (!ok) throw new UserError(msg); };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const id = (fd: FormData, k: string) => { const v = str(fd, k); need(UUID.test(v), 'Data tidak valid'); return v; };

/** Menjalankan aksi; kegagalan input -> pesan di halaman, kegagalan hak -> /forbidden. */
async function run(fn: () => Promise<string>): Promise<never> {
  let msg: string;
  try {
    msg = `ok=${encodeURIComponent(await fn())}`;
  } catch (e) {
    if (e instanceof UserError) msg = `err=${encodeURIComponent(e.message)}`;
    else if (e instanceof AuthzError) redirect(e.code === 'UNAUTHENTICATED' ? '/login' : e.code === 'MFA_REQUIRED' ? '/mfa' : '/forbidden');
    else throw e;
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}?${msg}`);
}

export async function grantRole(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('role:manage');
    const userId = id(fd, 'userId');
    const roleKey = str(fd, 'roleKey');
    await withTenant(ctx.schoolId, async (q) => {
      const member = await q.query('SELECT 1 FROM user_roles WHERE user_id = $1 LIMIT 1', [userId]);
      need(member.rowCount, 'Pengguna bukan anggota sekolah ini');
      const r = await q.query(
        `INSERT INTO user_roles (user_id, school_id, role_id, granted_by)
         SELECT $1, $2, id, $3 FROM roles WHERE key = $4 AND (school_id IS NULL OR school_id = $2)
         ON CONFLICT DO NOTHING`, [userId, ctx.schoolId, ctx.userId, roleKey]);
      need(r.rowCount, 'Peran tidak ditemukan atau sudah dimiliki');
    });
    await audit(ctx, 'rbac.role_granted', 'user', userId, { role: roleKey });
    await invalidateAuthz(userId, ctx.schoolId);
    return 'Peran ditambahkan';
  });
}

export async function revokeRole(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('role:manage');
    const userId = id(fd, 'userId');
    const roleKey = str(fd, 'roleKey');
    need(userId !== ctx.userId, 'Anda tidak dapat mencabut peran Anda sendiri');
    await withTenant(ctx.schoolId, async (q) => {
      const count = await q.query<{ n: string }>('SELECT count(*)::text AS n FROM user_roles WHERE user_id = $1', [userId]);
      need(Number(count.rows[0].n) > 1, 'Ini peran terakhir pengguna. Nonaktifkan akun bila ingin menghentikan aksesnya.');
      await q.query(
        `DELETE FROM user_roles WHERE user_id = $1 AND role_id IN (SELECT id FROM roles WHERE key = $2)`,
        [userId, roleKey]);
    });
    await audit(ctx, 'rbac.role_revoked', 'user', userId, { role: roleKey });
    await invalidateAuthz(userId, ctx.schoolId);
    return 'Peran dicabut';
  });
}

export async function createUser(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('user:manage');
    await requireSchoolPermission('role:manage');
    const email = str(fd, 'email').toLowerCase();
    const fullName = str(fd, 'fullName');
    const password = String(fd.get('password') ?? '');
    const roleKey = str(fd, 'roleKey');
    need(/^\S+@\S+\.\S+$/.test(email), 'Email tidak valid');
    need(fullName.length >= 2, 'Nama wajib diisi');
    need(password.length >= 10, 'Kata sandi minimal 10 karakter');

    const hash = await bcrypt.hash(password, 12);
    const newId = await withTenant(ctx.schoolId, async (q) => {
      const role = await q.query<{ id: string }>(
        `SELECT id FROM roles WHERE key = $1 AND (school_id IS NULL OR school_id = $2)`, [roleKey, ctx.schoolId]);
      need(role.rowCount, 'Peran tidak ditemukan');
      const u = await q.query<{ id: string }>(
        `INSERT INTO users (email, full_name, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id`, [email, fullName, hash]);
      need(u.rowCount, 'Email sudah terdaftar');
      await q.query(
        `INSERT INTO user_roles (user_id, school_id, role_id, granted_by) VALUES ($1, $2, $3, $4)`,
        [u.rows[0].id, ctx.schoolId, role.rows[0].id, ctx.userId]);
      return u.rows[0].id;
    });
    await audit(ctx, 'rbac.user_created', 'user', newId, { role: roleKey });
    return 'Pengguna dibuat';
  });
}

export async function assignTeaching(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('role:manage');
    const userId = id(fd, 'userId'), classId = id(fd, 'classId'), subjectId = id(fd, 'subjectId');
    await withTenant(ctx.schoolId, async (q) => {
      const isTeacher = await q.query(
        `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 AND r.key = 'guru_mapel'`, [userId]);
      need(isTeacher.rowCount, 'Pengguna belum memiliki peran Guru Mapel');
      // Kelas & mapel diambil lewat RLS: yang di luar sekolah ini tidak akan ditemukan.
      const r = await q.query(
        `INSERT INTO teaching_assignments (school_id, user_id, class_id, subject_id)
         SELECT $1, $2, c.id, s.id FROM classes c, subjects s WHERE c.id = $3 AND s.id = $4
         ON CONFLICT (class_id, subject_id) DO UPDATE SET user_id = EXCLUDED.user_id`,
        [ctx.schoolId, userId, classId, subjectId]);
      need(r.rowCount, 'Kelas atau mapel tidak ditemukan');
    });
    await audit(ctx, 'rbac.teaching_assigned', 'user', userId, { classId, subjectId });
    await invalidateAuthz(userId, ctx.schoolId);
    return 'Penugasan mengajar disimpan';
  });
}

export async function removeTeaching(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('role:manage');
    const assignmentId = id(fd, 'assignmentId');
    const userId = await withTenant(ctx.schoolId, async (q) => {
      const r = await q.query<{ user_id: string }>('DELETE FROM teaching_assignments WHERE id = $1 RETURNING user_id', [assignmentId]);
      need(r.rowCount, 'Penugasan tidak ditemukan');
      return r.rows[0].user_id;
    });
    await audit(ctx, 'rbac.teaching_removed', 'teaching_assignment', assignmentId);
    await invalidateAuthz(userId, ctx.schoolId);
    return 'Penugasan dihapus';
  });
}

export async function assignCoach(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('role:manage');
    const userId = id(fd, 'userId'), ekskulId = id(fd, 'ekskulId');
    await withTenant(ctx.schoolId, async (q) => {
      const isCoach = await q.query(
        `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 AND r.key = 'pembina_ekskul'`, [userId]);
      need(isCoach.rowCount, 'Pengguna belum memiliki peran Pembina Ekskul');
      // extracurricular_coaches tidak ber-tenant: ekskul dicari lewat RLS agar milik sekolah ini.
      const e = await q.query('SELECT 1 FROM extracurriculars WHERE id = $1', [ekskulId]);
      need(e.rowCount, 'Ekstrakurikuler tidak ditemukan');
      const r = await q.query('INSERT INTO extracurricular_coaches (extracurricular_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ekskulId, userId]);
      need(r.rowCount, 'Pengguna itu sudah menjadi pembina ekstrakurikuler ini');
    });
    await audit(ctx, 'rbac.coach_assigned', 'user', userId, { ekskulId });
    await invalidateAuthz(userId, ctx.schoolId);
    return 'Pembina ekstrakurikuler disimpan';
  });
}

export async function removeCoach(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('role:manage');
    const userId = id(fd, 'userId'), ekskulId = id(fd, 'ekskulId');
    await withTenant(ctx.schoolId, async (q) => {
      const r = await q.query(
        `DELETE FROM extracurricular_coaches WHERE user_id = $1 AND extracurricular_id = $2
            AND extracurricular_id IN (SELECT id FROM extracurriculars)`, [userId, ekskulId]);
      need(r.rowCount, 'Penugasan pembina tidak ditemukan');
    });
    await audit(ctx, 'rbac.coach_removed', 'user', userId, { ekskulId });
    await invalidateAuthz(userId, ctx.schoolId);
    return 'Pembina dihapus';
  });
}

export async function setHomeroom(fd: FormData) {
  await run(async () => {
    const ctx = await requireSchoolPermission('role:manage');
    const userId = id(fd, 'userId'), classId = id(fd, 'classId');
    const prev = await withTenant(ctx.schoolId, async (q) => {
      const isWali = await q.query(
        `SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1 AND r.key = 'wali_kelas'`, [userId]);
      need(isWali.rowCount, 'Pengguna belum memiliki peran Wali Kelas');
      const old = await q.query<{ user_id: string }>('SELECT user_id FROM homeroom_assignments WHERE class_id = $1', [classId]);
      const r = await q.query(
        `INSERT INTO homeroom_assignments (school_id, class_id, user_id)
         SELECT $1, c.id, $2 FROM classes c WHERE c.id = $3
         ON CONFLICT (class_id) DO UPDATE SET user_id = EXCLUDED.user_id`, [ctx.schoolId, userId, classId]);
      need(r.rowCount, 'Kelas tidak ditemukan');
      return old.rows[0]?.user_id;
    });
    await audit(ctx, 'rbac.homeroom_set', 'class', classId, { userId });
    await invalidateAuthz(userId, ctx.schoolId);
    if (prev && prev !== userId) await invalidateAuthz(prev, ctx.schoolId);
    return 'Wali kelas disimpan';
  });
}
