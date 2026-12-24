// Tanpa 'server-only': dipakai juga oleh middleware (Edge runtime).
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'sp_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 8;

export interface Session {
  userId: string;
  /** Sekolah aktif. User multi-sekolah memilih; hak dihitung per sekolah. */
  schoolId: string;
  mfaVerified: boolean;
  /** users.session_version saat token dibuat; token dengan versi lama ditolak getSession(). */
  version: number;
}

function secretKey(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET wajib diisi, minimal 32 karakter');
  return new TextEncoder().encode(s);
}

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ sid: s.schoolId, mfa: s.mfaVerified, ver: s.version })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(s.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] });
    if (!payload.sub || typeof payload.sid !== 'string') return null;
    // Token dari sebelum ada versi dianggap versi 1 (nilai bawaan kolomnya).
    return { userId: payload.sub, schoolId: payload.sid, mfaVerified: payload.mfa === true, version: typeof payload.ver === 'number' ? payload.ver : 1 };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: SESSION_TTL_SECONDS,
};
