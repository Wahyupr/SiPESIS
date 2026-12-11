import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/auth/session-token';

/**
 * Gerbang tipis di Edge: hanya memastikan ada sesi yang valid.
 * Otorisasi sebenarnya (role/scope) ada di server lewat guardPage/requirePermission,
 * karena Edge tidak bisa mengakses Postgres/Redis.
 */
const PUBLIC = ['/login', '/api/auth/login'];
// Kuis langsung: pemain (siswa) bergabung dengan PIN tanpa akun. Hanya /main dan /api/main yang terbuka;
// semua isinya diverifikasi di server lewat cookie pemain, dan tidak memberi akses ke fitur lain.
const isPublicQuiz = (p: string) => p === '/main' || p.startsWith('/main/') || p.startsWith('/api/main/');

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Bypass login khusus development (lihat src/lib/auth/dev-bypass.ts). Mati di produksi.
  if (process.env.NODE_ENV !== 'production' && process.env.DEV_AUTH_BYPASS === '1') return NextResponse.next();
  if (PUBLIC.some((p) => pathname === p) || isPublicQuiz(pathname)) return NextResponse.next();

  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }
  // Middleware wajib URL absolut; Next sendiri mengubah redirect sehost menjadi path relatif.
  return NextResponse.redirect(new URL('/login', req.url), 307);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
