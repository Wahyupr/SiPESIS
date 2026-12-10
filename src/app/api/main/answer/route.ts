import { NextResponse, type NextRequest } from 'next/server';
import { PLAYER_COOKIE, QuizError, playerState, submitAnswer, withPlayer } from '@/lib/quiz';

const headers = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest) {
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) {
    return NextResponse.json({ error: 'Content-Type harus application/json' }, { status: 415, headers });
  }
  const body = (await req.json().catch(() => null)) as { choice?: unknown } | null;
  if (typeof body?.choice !== 'number') return NextResponse.json({ error: 'Pilihan tidak valid' }, { status: 400, headers });
  try {
    const out = await withPlayer(req.cookies.get(PLAYER_COOKIE)?.value, async (q, playerId) => {
      const result = await submitAnswer(q, playerId, body.choice as number);
      return { result, state: await playerState(q, playerId) };
    });
    if (!out) return NextResponse.json({ error: 'Tidak ada sesi pemain' }, { status: 401, headers });
    return NextResponse.json(out, { headers });
  } catch (e) {
    if (e instanceof QuizError) return NextResponse.json({ error: e.message }, { status: e.status, headers });
    throw e;
  }
}
