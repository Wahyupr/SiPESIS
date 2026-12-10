import 'server-only';
import { cookies } from 'next/headers';
import { pool } from '@/lib/db';
import { SESSION_COOKIE, verifySession, type Session } from './session-token';
import { DEV_COOKIE, devBypassEnabled, isDemoEmail } from './dev-bypass';

export type { Session };

/** Sesi saat ini dari cookie httpOnly bertanda tangan; null bila tidak login/kedaluwarsa. */
export async function getSession(): Promise<Session | null> {
  const jar = await cookies();

  if (devBypassEnabled()) {
    const fromCookie = jar.get(DEV_COOKIE)?.value;
    const email = isDemoEmail(fromCookie) ? fromCookie : (process.env.DEV_AUTH_USER ?? 'operator@demo.id');
    const { rows } = await pool.query<{ user_id: string; school_id: string }>(
      `SELECT u.id AS user_id, (SELECT school_id FROM my_schools(u.id) LIMIT 1) AS school_id
         FROM users u WHERE u.email = $1 AND u.is_active`, [email]);
    if (rows[0]?.school_id) return { userId: rows[0].user_id, schoolId: rows[0].school_id, mfaVerified: true };
    return null; // akun demo belum di-seed
  }

  return verifySession(jar.get(SESSION_COOKIE)?.value);
}
