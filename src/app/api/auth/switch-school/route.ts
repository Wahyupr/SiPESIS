import { NextResponse, type NextRequest } from 'next/server';
import { pool } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/auth/session-token';

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL('/login', req.url), 303);

  const schoolId = String((await req.formData()).get('schoolId') ?? '');
  // Hanya sekolah tempat user benar-benar punya peran.
  const { rowCount } = await pool.query(
    'SELECT 1 FROM my_schools($1) WHERE school_id::text = $2', [session.userId, schoolId]);
  if (!rowCount) return NextResponse.redirect(new URL('/forbidden', req.url), 303);

  const token = await signSession({ userId: session.userId, schoolId, mfaVerified: session.mfaVerified });
  const res = NextResponse.redirect(new URL('/', req.url), 303);
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
  return res;
}
