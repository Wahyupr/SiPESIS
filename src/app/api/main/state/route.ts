import { NextResponse, type NextRequest } from 'next/server';
import { PLAYER_COOKIE, playerState, withPlayer } from '@/lib/quiz';

export async function GET(req: NextRequest) {
  const state = await withPlayer(req.cookies.get(PLAYER_COOKIE)?.value, (q, playerId) => playerState(q, playerId));
  const headers = { 'Cache-Control': 'no-store' };
  // 401 = tidak punya/tidak sah/ditendang; klien kembali ke halaman gabung.
  if (!state) return NextResponse.json({ error: 'Tidak ada sesi pemain' }, { status: 401, headers });
  return NextResponse.json(state, { headers });
}
