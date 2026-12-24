import type { NextRequest } from 'next/server';
import { redirectTo } from '@/lib/redirect';
import bcrypt from 'bcryptjs';
import { pool } from '@/lib/db';
import { rateLimit } from '@/lib/redis';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/auth/session-token';
import { audit } from '@/lib/rbac/guard';

// Hash tiruan agar waktu respons sama untuk email yang tidak terdaftar (cegah enumerasi akun).
const DUMMY_HASH = bcrypt.hashSync('tidak-dipakai', 12);

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  // Email yang tadi diketik dikembalikan ke formulirnya: cukup semenit, dan hanya untuk /login.
  const fail = (error: string) => {
    const res = redirectTo(req, `/login?error=${error}`);
    res.cookies.set('login_email', email, { ...sessionCookieOptions, path: '/login', maxAge: 60 });
    return res;
  };

  if (!(await rateLimit(`login:${ip}:${email}`, 5, 15 * 60))) return fail('terlalu-banyak');

  const { rows } = await pool.query<{
    id: string; password_hash: string | null; is_active: boolean; session_version: number;
  }>('SELECT id, password_hash, is_active, session_version FROM users WHERE email = $1', [email]);
  const user = rows[0];

  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.is_active) return fail('salah');

  const schools = await pool.query<{ school_id: string; requires_mfa: boolean }>(
    'SELECT school_id, requires_mfa FROM my_schools($1)', [user.id]);
  if (schools.rowCount === 0) return fail('tanpa-peran');

  const active = schools.rows[0];
  const token = await signSession({ userId: user.id, schoolId: active.school_id, mfaVerified: false, version: user.session_version });
  await audit({ schoolId: active.school_id, userId: user.id }, 'auth.login');

  const res = redirectTo(req, active.requires_mfa ? '/mfa' : '/');
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
