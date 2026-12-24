'use server';

import bcrypt from 'bcryptjs';
import type { PoolClient } from 'pg';
import { UserError, need, onUnique, runAction, str, uuid } from '@/lib/action-runner';
import { planLinks, type Account, type AccountRole, type Student, type Want } from '@/lib/accounts';
import { withTenant } from '@/lib/db';
import { readAccountSheet } from '@/lib/excel';
import { audit, requireSchoolPermission } from '@/lib/rbac/guard';
import { invalidateAuthz } from '@/lib/rbac/loader';
import type { AuthzContext } from '@/lib/rbac/types';

const PAGE = '/admin/data/siswa';
/** Sekelas penuh: siswa dan orang tuanya. Hash satu kata sandi ±0,3 detik. */
const MAX_NEW = 120;

/** Akun membuka data siswa dan memberi peran, jadi butuh hak yang sama dengan membuat pengguna. */
async function perm() {
  await requireSchoolPermission('user:manage');
  return requireSchoolPermission('role:manage');
}

/** Buat atau pakai akun, beri perannya, lalu hubungkan ke siswanya. Satu saja salah: tidak ada yang disimpan. */
async function linkAccounts(ctx: AuthzContext, wants: Want[]) {
  const emails = [...new Set(wants.map((w) => w.email))];
  const { students, accounts } = await withTenant(ctx.schoolId, async (q) => ({
    students: (await q.query<Student>(
      `SELECT s.id, s.full_name, s.user_id,
              (SELECT coalesce(json_agg(json_build_object('user_id', g.user_id, 'consented', g.consented_at IS NOT NULL)), '[]')
                 FROM guardianships g WHERE g.student_id = s.id) AS guardians
         FROM students s WHERE s.id::text = ANY($1)`, [wants.map((w) => w.studentId)])).rows,
    accounts: (await q.query<Account>(
      `SELECT u.id, u.email, (SELECT id FROM students s WHERE s.user_id = u.id) AS student_id,
              ARRAY(SELECT r.key FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS roles
         FROM users u WHERE u.email = ANY($1)`, [emails])).rows,
  }));

  const plan = planLinks(wants, students, accounts);
  const { errors } = plan;
  if (errors.length) {
    throw new UserError(wants[0]?.line === 0 ? errors[0]!
      : `Tidak ada yang disimpan. Perbaiki ${errors.slice(0, 5).join('; ')}${errors.length > 5 ? `; dan ${errors.length - 5} lagi` : ''}.`);
  }
  need(plan.create.length <= MAX_NEW, `Maksimal ${MAX_NEW} akun baru sekali unggah. Unggah per kelas.`);
  if (plan.links.length === 0) return plan;

  // Di luar transaksi: hash sekelas perlu belasan detik dan tidak boleh menahan koneksi database.
  const hashes: string[] = [];
  for (const c of plan.create) hashes.push(await bcrypt.hash(c.password, 12));

  const idOf = new Map(accounts.map((a) => [a.email, a.id]));
  const known = [...new Set(plan.links.flatMap((l) => idOf.get(l.email) ?? []))];
  const col = <K extends keyof (typeof plan.links)[number]>(list: typeof plan.links, k: K) => list.map((l) => l[k]);
  await withTenant(ctx.schoolId, async (q) => {
    const made = await q.query<{ id: string; email: string }>(
      `INSERT INTO users (email, full_name, password_hash, must_change_password)
       SELECT e, n, h, true FROM unnest($1::text[], $2::text[], $3::text[]) t(e, n, h)
       ON CONFLICT (email) DO NOTHING RETURNING id, email`,
      [plan.create.map((c) => c.email), plan.create.map((c) => c.name), hashes]);
    need(made.rowCount === plan.create.length, 'Ada email yang baru saja didaftarkan di tempat lain. Coba lagi.');
    for (const u of made.rows) idOf.set(u.email, u.id);

    const ids = (list: typeof plan.links) => list.map((l) => idOf.get(l.email)!);
    await q.query(
      `INSERT INTO user_roles (user_id, school_id, role_id, granted_by)
       SELECT DISTINCT t.u, $1::uuid, r.id, $2::uuid FROM unnest($3::uuid[], $4::text[]) t(u, k)
         JOIN roles r ON r.key = t.k AND r.school_id IS NULL
       ON CONFLICT DO NOTHING`, [ctx.schoolId, ctx.userId, ids(plan.links), col(plan.links, 'role')]);

    const own = plan.links.filter((l) => l.role === 'siswa');
    try {
      const r = await q.query(
        `UPDATE students s SET user_id = t.u FROM unnest($1::uuid[], $2::uuid[]) t(s, u) WHERE s.id = t.s AND s.user_id IS NULL`,
        [col(own, 'studentId'), ids(own)]);
      need(r.rowCount === own.length, 'Data siswa baru saja diubah di tempat lain. Coba lagi.');
    } catch (e) { onUnique(e, 'Akun itu baru saja dihubungkan ke siswa lain. Coba lagi.'); }

    const parents = plan.links.filter((l) => l.role === 'orang_tua');
    // JOIN students (RLS): guardianships sendiri tidak dibatasi per sekolah.
    await q.query(
      `INSERT INTO guardianships (user_id, student_id, consented_at)
       SELECT t.u, s.id, CASE WHEN bool_or(t.c) THEN now() END
         FROM unnest($1::uuid[], $2::uuid[], $3::boolean[]) t(u, s, c) JOIN students s ON s.id = t.s GROUP BY t.u, s.id
       ON CONFLICT (user_id, student_id) DO UPDATE SET consented_at = coalesce(guardianships.consented_at, excluded.consented_at)`,
      [ids(parents), col(parents, 'studentId'), col(parents, 'consent')]);
  });

  const nameOf = new Map(students.map((s) => [s.id, s.full_name]));
  await audit(ctx, 'student.account_linked', 'student', wants.length === 1 ? wants[0]!.studentId : undefined, {
    baru: plan.create.length, akun: plan.links.map((l) => `${nameOf.get(l.studentId)}: ${l.email}${l.role === 'orang_tua' && !l.consent ? ' (belum setuju)' : ''}`),
  });
  for (const id of known) await invalidateAuthz(id, ctx.schoolId);
  return plan;
}

export async function linkAccount(fd: FormData) {
  await runAction(fd, PAGE, async () => {
    const ctx = await perm();
    const role = str(fd, 'role');
    need(role === 'siswa' || role === 'orang_tua', 'Data tidak valid');
    const consent = fd.get('consent') !== null;
    const plan = await linkAccounts(ctx, [{
      line: 0, studentId: uuid(fd, 'studentId'), role: role as AccountRole, email: str(fd, 'email').toLowerCase(),
      name: str(fd, 'name'), password: String(fd.get('password') ?? ''), consent,
    }]);
    if (plan.links.length === 0) return 'Akun itu sudah terhubung';
    return `${plan.create.length ? 'Akun dibuat dan dihubungkan' : 'Akun yang sudah ada dihubungkan; kata sandinya tidak berubah'}`
      + (role === 'orang_tua' && !consent ? '. Rapor baru terlihat setelah persetujuannya dicatat.' : '');
  });
}

/** Unggah daftar akun dari /admin/data/siswa/akun. */
export async function importAccounts(fd: FormData) {
  await runAction(fd, PAGE, async () => {
    const ctx = await perm();
    const file = fd.get('file');
    need(file instanceof File && file.size > 0, 'Pilih file Excel dulu');
    const f = file as File;
    need(f.size <= 900 * 1024, 'Ukuran file maksimal 900 KB');
    const rows = await readAccountSheet(await f.arrayBuffer()).catch(() => null);
    if (!rows) throw new UserError('File tidak bisa dibaca. Unggah daftar akun yang diunduh dari halaman ini, dalam format .xlsx.');
    const wants = rows.flatMap((r): Want[] => [
      ...(r.email ? [{ line: r.line, studentId: r.id, role: 'siswa' as const, email: r.email.toLowerCase(), name: '', password: r.password, consent: false }] : []),
      ...(r.parentEmail || r.parent ? [{
        line: r.line, studentId: r.id, role: 'orang_tua' as const, email: r.parentEmail.toLowerCase(), name: r.parent, password: r.parentPassword,
        consent: r.consent.toLowerCase() === 'ya',
      }] : []),
    ]);
    need(wants.length, 'Belum ada email yang diisi di file itu');
    const { create, links, reused } = await linkAccounts(ctx, wants);
    if (links.length === 0) return 'Semua akun di file itu sudah terhubung';
    const wait = links.filter((l) => l.role === 'orang_tua' && !l.consent).length;
    return [
      `${create.length} akun dibuat, ${links.length} hubungan disimpan.`,
      reused.length ? `Akun yang sudah ada dipakai di baris ${reused.join(', ')}: kata sandi di file tidak berlaku untuk mereka.` : '',
      wait ? `${wait} orang tua belum setuju, jadi belum bisa melihat rapor.` : '',
    ].filter(Boolean).join(' ');
  });
}

/** Lepas akun dari siswa: aksesnya ke data siswa ini langsung berhenti, akunnya tetap ada. */
export async function unlinkAccount(fd: FormData) {
  await changeLink(fd, 'student.account_unlinked', 'Akun dilepas dari siswa ini', (q, student, user) => q.query(
    `WITH own AS (UPDATE students SET user_id = NULL WHERE id = $1 AND user_id = $2 RETURNING 1),
          par AS (DELETE FROM guardianships g USING students s WHERE s.id = $1 AND g.student_id = s.id AND g.user_id = $2 RETURNING 1)
     SELECT 1 FROM own UNION ALL SELECT 1 FROM par`, [student, user]));
}

export async function recordConsent(fd: FormData) {
  await changeLink(fd, 'student.consent_recorded', 'Persetujuan dicatat. Orang tua sekarang bisa melihat rapor yang sudah terbit.', (q, student, user) => q.query(
    `UPDATE guardianships g SET consented_at = now() FROM students s
      WHERE s.id = $1 AND g.student_id = s.id AND g.user_id = $2 AND g.consented_at IS NULL`, [student, user]));
}

async function changeLink(fd: FormData, action: string, done: string, change: (q: PoolClient, student: string, user: string) => Promise<{ rowCount: number | null }>) {
  await runAction(fd, PAGE, async () => {
    const ctx = await perm();
    const student = uuid(fd, 'studentId'), user = uuid(fd, 'userId');
    const email = await withTenant(ctx.schoolId, async (q) => {
      need((await change(q, student, user)).rowCount, 'Hubungan ini sudah berubah. Muat ulang halaman.');
      return (await q.query<{ email: string | null }>('SELECT email FROM users WHERE id = $1', [user])).rows[0]?.email;
    });
    await audit(ctx, action, 'student', student, { akun: email });
    await invalidateAuthz(user, ctx.schoolId);
    return done;
  });
}
