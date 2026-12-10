import { NextResponse } from 'next/server';
import { withTenant } from '@/lib/db';
import { AuthzError, requireSchoolPermission } from '@/lib/rbac/guard';
import { hostAction, hostState, QuizError } from '@/lib/quiz';
import type { HostAction } from '@/lib/quiz-types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS: ReadonlySet<string> = new Set<HostAction>(['start', 'reveal', 'next', 'end', 'kick']);
const noStore = { 'Cache-Control': 'no-store' };

function fail(e: unknown) {
  if (e instanceof AuthzError) {
    const status = e.code === 'FORBIDDEN' ? 403 : 401;
    return NextResponse.json({ error: e.code }, { status, headers: noStore });
  }
  if (e instanceof QuizError) return NextResponse.json({ error: e.message }, { status: e.status, headers: noStore });
  throw e;
}

/** Hanya pemandu (pembuat sesi) yang boleh membaca/mengendalikan sesi. Sesi orang lain dijawab 404. */
async function owned<T>(id: string, fn: (q: import('pg').PoolClient) => Promise<T>): Promise<T> {
  if (!UUID.test(id)) throw new QuizError(404, 'Sesi tidak ditemukan');
  const ctx = await requireSchoolPermission('quiz:manage');
  return withTenant(ctx.schoolId, async (q) => {
    const s = await q.query<{ host_id: string | null }>('SELECT host_id FROM quiz_sessions WHERE id = $1', [id]);
    if (!s.rows[0] || s.rows[0].host_id !== ctx.userId) throw new QuizError(404, 'Sesi tidak ditemukan');
    return fn(q);
  });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const state = await owned(id, (q) => hostState(q, id));
    return NextResponse.json(state, { headers: noStore });
  } catch (e) { return fail(e); }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    // JSON wajib: formulir lintas situs tidak bisa mengirim content-type ini tanpa preflight.
    if (!(req.headers.get('content-type') ?? '').includes('application/json')) throw new QuizError(415, 'Content-Type harus application/json');
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as { action?: string; playerId?: string } | null;
    if (!body || !body.action || !ACTIONS.has(body.action)) throw new QuizError(400, 'Aksi tidak dikenal');
    const state = await owned(id, async (q) => {
      await hostAction(q, id, body.action as HostAction, body.playerId);
      return hostState(q, id);
    });
    return NextResponse.json(state, { headers: noStore });
  } catch (e) { return fail(e); }
}
