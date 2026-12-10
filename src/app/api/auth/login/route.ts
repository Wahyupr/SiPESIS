import { NextResponse, type NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { pool } from '@/lib/db';
import { rateLimit } from '@/lib/redis';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/auth/session-token';
import { audit } from '@/lib/rbac/guard';

// Hash tiruan agar waktu respons sama untuk email yang tidak terdaftar (cegah enumerasi akun).
const DUMMY_HASH = bcrypt.hashSync('tidak-dipakai', 12);

const back = (req: NextRequest, path: string) =>
  NextResponse.redirect(new URL(path, req.url), 303);

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

  if (!(await rateLimit(`login:${ip}:${email}`, 5, 15 * 60))) return back(req, '/login?error=terlalu-banyak');

  const { rows } = await pool.query<{
    id: string; password_hash: string | null; is_active: boolean;
  }>('SELECT id, password_hash, is_active FROM users WHERE email = $1', [email]);
  const user = rows[0];

  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok || !user.is_active) return back(req, '/login?error=salah');

  const schools = await pool.query<{ school_id: string; requires_mfa: boolean }>(
    'SELECT school_id, requires_mfa FROM my_schools($1)', [user.id]);
  if (schools.rowCount === 0) return back(req, '/login?error=tanpa-peran');

  const active = schools.rows[0];
  const token = await signSession({ userId: user.id, schoolId: active.school_id, mfaVerified: false });
  await audit({ schoolId: active.school_id, userId: user.id }, 'auth.login');

  const res = back(req, active.requires_mfa ? '/mfa' : '/');
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
