import { NextResponse, type NextRequest } from 'next/server';
import { pool, withTenant } from '@/lib/db';
import { rateLimit } from '@/lib/redis';
import { MAX_PLAYERS, newPlayerToken, PLAYER_COOKIE, PLAYER_COOKIE_MAX_AGE } from '@/lib/quiz';

const noStore = { 'Cache-Control': 'no-store' };
const err = (status: number, error: string) => NextResponse.json({ error }, { status, headers: noStore });

/** Pemain bergabung dengan PIN + nama panggilan. Tanpa login, jadi hanya terbuka untuk sesi yang masih berjalan. */
export async function POST(req: NextRequest) {
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) return err(415, 'Content-Type harus application/json');
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!(await rateLimit(`kuis:join:${ip}`, 30, 60))) return err(429, 'Terlalu banyak percobaan. Tunggu sebentar.');

  const body = (await req.json().catch(() => null)) as { pin?: unknown; nickname?: unknown } | null;
  const pin = String(body?.pin ?? '').replace(/\s/g, '');
  // Buang karakter kontrol dan rapikan spasi; panjang 2–20.
  const nickname = String(body?.nickname ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!/^\d{6}$/.test(pin)) return err(400, 'PIN terdiri dari 6 angka');
  if (nickname.length < 2 || nickname.length > 20) return err(400, 'Nama panggilan 2–20 karakter');

  const found = (await pool.query<{ session_id: string; school_id: string }>(
    'SELECT session_id, school_id FROM quiz_find_session($1)', [pin])).rows[0];
  if (!found) return err(404, 'PIN tidak ditemukan atau kuis sudah selesai');

  const { token, hash } = newPlayerToken();
  try {
    const playerId = await withTenant(found.school_id, async (q) => {
      const n = (await q.query<{ n: number }>('SELECT count(*)::int AS n FROM quiz_players WHERE session_id = $1', [found.session_id])).rows[0].n;
      if (n >= MAX_PLAYERS) return null;
      const r = await q.query<{ id: string }>(
        'INSERT INTO quiz_players (school_id, session_id, nickname, token_hash) VALUES ($1, $2, $3, $4) RETURNING id',
        [found.school_id, found.session_id, nickname, hash]);
      return r.rows[0].id;
    });
    if (!playerId) return err(409, 'Ruangan penuh');
    const res = NextResponse.json({ ok: true }, { headers: noStore });
    res.cookies.set(PLAYER_COOKIE, `${playerId}.${token}`, {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: PLAYER_COOKIE_MAX_AGE,
    });
    return res;
  } catch (e) {
    if ((e as { code?: string })?.code === '23505') return err(409, 'Nama itu sudah dipakai, pilih yang lain');
    throw e;
  }
}
