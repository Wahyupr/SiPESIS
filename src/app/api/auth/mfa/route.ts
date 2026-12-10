import { NextResponse, type NextRequest } from 'next/server';
import { pool } from '@/lib/db';
import { rateLimit } from '@/lib/redis';
import { getSession } from '@/lib/auth/session';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/auth/session-token';
import { decryptSecret, verifyTotp } from '@/lib/auth/totp';
import { audit } from '@/lib/rbac/guard';

const go = (req: NextRequest, path: string) => NextResponse.redirect(new URL(path, req.url), 303);

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return go(req, '/login');

  if (!(await rateLimit(`mfa:${session.userId}`, 5, 10 * 60))) return go(req, '/mfa?error=terlalu-banyak');

  const code = String((await req.formData()).get('code') ?? '');
  const { rows } = await pool.query<{ mfa_secret: string | null }>(
    'SELECT mfa_secret FROM users WHERE id = $1 AND is_active', [session.userId]);
  const enc = rows[0]?.mfa_secret;
  if (!enc) return go(req, '/mfa');

  if (!verifyTotp(decryptSecret(enc), code)) return go(req, '/mfa?error=salah');

  await pool.query('UPDATE users SET mfa_enabled = true WHERE id = $1', [session.userId]);
  await audit(session, 'auth.mfa_verified');

  const token = await signSession({ ...session, mfaVerified: true });
  const res = go(req, '/');
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
