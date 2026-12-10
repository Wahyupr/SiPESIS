import type { NextRequest } from 'next/server';
import { redirectTo } from '@/lib/redirect';
import { pool } from '@/lib/db';
import { rateLimit } from '@/lib/redis';
import { getSession } from '@/lib/auth/session';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/auth/session-token';
import { decryptSecret, verifyTotp } from '@/lib/auth/totp';
import { audit } from '@/lib/rbac/guard';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return redirectTo(req, '/login');

  if (!(await rateLimit(`mfa:${session.userId}`, 5, 10 * 60))) return redirectTo(req, '/mfa?error=terlalu-banyak');

  const code = String((await req.formData()).get('code') ?? '');
  const { rows } = await pool.query<{ mfa_secret: string | null }>(
    'SELECT mfa_secret FROM users WHERE id = $1 AND is_active', [session.userId]);
  const enc = rows[0]?.mfa_secret;
  if (!enc) return redirectTo(req, '/mfa');

  if (!verifyTotp(decryptSecret(enc), code)) return redirectTo(req, '/mfa?error=salah');

  await pool.query('UPDATE users SET mfa_enabled = true WHERE id = $1', [session.userId]);
  await audit(session, 'auth.mfa_verified');

  const token = await signSession({ ...session, mfaVerified: true });
  const res = redirectTo(req, '/');
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
