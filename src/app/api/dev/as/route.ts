import { NextResponse, type NextRequest } from 'next/server';
import { redirectTo } from '@/lib/redirect';
import { DEV_COOKIE, devBypassEnabled, isDemoEmail } from '@/lib/auth/dev-bypass';

/** Ganti akun demo saat bypass login aktif. 404 bila bypass mati (selalu di produksi). */
export async function POST(req: NextRequest) {
  if (!devBypassEnabled()) return new NextResponse(null, { status: 404 });
  const email = String((await req.formData()).get('email') ?? '');
  if (!isDemoEmail(email)) return new NextResponse(null, { status: 400 });
  const res = redirectTo(req, '/');
  res.cookies.set(DEV_COOKIE, email, { path: '/', httpOnly: true, sameSite: 'lax' });
  return res;
}
