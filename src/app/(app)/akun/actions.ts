'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { need, runAction } from '@/lib/action-runner';
import { passwordError } from '@/lib/auth/password';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/auth/session-token';
import { pool } from '@/lib/db';
import { rateLimit } from '@/lib/redis';
import { audit, getAuthz } from '@/lib/rbac/guard';
import type { AuthzContext } from '@/lib/rbac/types';

/** Perangkat ini tetap masuk dengan token baru; semua perangkat lain keluar. `old` = hash yang diganti. */
async function replacePassword(ctx: AuthzContext, old: string, next: string) {
  const { rows } = await pool.query<{ session_version: number }>(
    `UPDATE users SET password_hash = $1, must_change_password = false, session_version = session_version + 1
      WHERE id = $2 AND password_hash = $3 RETURNING session_version`, [await bcrypt.hash(next, 12), ctx.userId, old]);
  need(rows[0], 'Kata sandi baru saja diubah di tempat lain. Coba lagi.');
  const token = await signSession({
    userId: ctx.userId, schoolId: ctx.schoolId, mfaVerified: ctx.mfaVerified, version: rows[0]!.session_version,
  });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
  await audit(ctx, 'auth.password_changed', 'user', ctx.userId);
}

export async function changePassword(fd: FormData) {
  await runAction(fd, '/akun', async () => {
    const ctx = await getAuthz({ fresh: true });
    const current = String(fd.get('current') ?? '');
    const next = String(fd.get('next') ?? '');
    const invalid = passwordError(next);
    need(!invalid, invalid ?? '');
    need(next === String(fd.get('repeat') ?? ''), 'Ulangan kata sandi baru tidak sama');
    need(next !== current, 'Kata sandi baru harus berbeda dari yang lama');
    need(await rateLimit(`password:${ctx.userId}`, 5, 15 * 60), 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.');

    const old = (await pool.query<{ password_hash: string | null }>(
      'SELECT password_hash FROM users WHERE id = $1', [ctx.userId])).rows[0]?.password_hash;
    need(old && await bcrypt.compare(current, old), 'Kata sandi lama salah');

    await replacePassword(ctx, old!, next);
    return 'Kata sandi diganti. Perangkat lain sudah dikeluarkan.';
  });
}

/** Mengganti kata sandi sementara dari operator. Yang lama tidak ditanya lagi: baru saja dipakai masuk. */
export async function replaceTempPassword(fd: FormData) {
  await runAction(fd, '/ganti-sandi', async () => {
    const ctx = await getAuthz({ fresh: true, tempPassword: true });
    const old = (await pool.query<{ password_hash: string }>(
      'SELECT password_hash FROM users WHERE id = $1 AND must_change_password', [ctx.userId])).rows[0]?.password_hash;
    if (!old) redirect('/'); // kata sandi biasa hanya bisa diganti lewat changePassword, yang menanyakan yang lama
    const next = String(fd.get('password') ?? '');
    const invalid = passwordError(next);
    need(!invalid, invalid ?? '');
    need(!(await bcrypt.compare(next, old)), 'Kata sandi baru harus berbeda dari yang diberikan sekolah');
    await replacePassword(ctx, old, next);
    redirect('/');
  });
}
