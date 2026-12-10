import type { NextRequest } from 'next/server';
import { redirectTo } from '@/lib/redirect';
import { SESSION_COOKIE } from '@/lib/auth/session-token';

export async function POST(req: NextRequest) {
  const res = redirectTo(req, '/login');
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
