import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { pool } from '@/lib/db';
import { SESSION_COOKIE, verifySession, type Session } from './session-token';
import { DEV_COOKIE, devBypassEnabled, isDemoEmail } from './dev-bypass';

export type { Session };

/**
 * Sesi saat ini dari cookie httpOnly bertanda tangan; null bila tidak login, kedaluwarsa, akun nonaktif, atau token dicabut.
 * `mustChangePassword`: kata sandinya masih buatan operator; guard menahan semua halaman sampai diganti.
 * Dimemoisasi per request karena mengecek database.
 */
export const getSession = cache(async (): Promise<Session & { mustChangePassword: boolean } | null> => {
  const jar = await cookies();

  if (devBypassEnabled()) {
    const fromCookie = jar.get(DEV_COOKIE)?.value;
    const email = isDemoEmail(fromCookie) ? fromCookie : (process.env.DEV_AUTH_USER ?? 'operator@demo.id');
    const { rows } = await pool.query<{ user_id: string; school_id: string }>(
      `SELECT u.id AS user_id, (SELECT school_id FROM my_schools(u.id) LIMIT 1) AS school_id
         FROM users u WHERE u.email = $1 AND u.is_active`, [email]);
    if (rows[0]?.school_id) return { userId: rows[0].user_id, schoolId: rows[0].school_id, mfaVerified: true, version: 1, mustChangePassword: false };
    return null; // akun demo belum di-seed
  }

  const session = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const { rows } = await pool.query<{ must_change_password: boolean }>(
    'SELECT must_change_password FROM users WHERE id = $1 AND is_active AND session_version = $2', [session.userId, session.version]);
  return rows[0] ? { ...session, mustChangePassword: rows[0].must_change_password } : null;
});
