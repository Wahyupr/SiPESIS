import 'server-only';
import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, withTenant } from '@/lib/db';
import type { HostAction, HostState, PlayerState, QuizStatus } from '@/lib/quiz-types';

export const PLAYER_COOKIE = 'kuis_p';
export const PLAYER_COOKIE_MAX_AGE = 60 * 60 * 6;
export const MAX_PLAYERS = 200;
export const MAX_QUESTIONS = 50;
const BASE_POINTS = 1000;
const GRACE_MS = 1500; // toleransi jaringan setelah waktu habis

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export class QuizError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

interface Core {
  id: string; quiz_id: string; host_id: string | null; pin: string; status: QuizStatus;
  current_position: number | null; title: string; total: number; question_no: number;
  elapsed_ms: number | null;
  q_id: string | null; body: string | null; options: string[] | null; correct_index: number | null; time_limit: number | null;
}

async function loadCore(q: PoolClient, sessionId: string): Promise<Core | null> {
  const r = await q.query<Core>(
    `SELECT s.id, s.quiz_id, s.host_id, s.pin, s.status, s.current_position, z.title,
            (SELECT count(*)::int FROM quiz_questions x WHERE x.quiz_id = s.quiz_id) AS total,
            (SELECT count(*)::int FROM quiz_questions x WHERE x.quiz_id = s.quiz_id AND x.position <= coalesce(s.current_position, 0)) AS question_no,
            CASE WHEN s.status = 'question' THEN (extract(epoch FROM (now() - s.question_started_at)) * 1000)::int END AS elapsed_ms,
            qq.id AS q_id, qq.body, qq.options, qq.correct_index, qq.time_limit
       FROM quiz_sessions s
       JOIN quizzes z ON z.id = s.quiz_id
       LEFT JOIN quiz_questions qq ON qq.quiz_id = s.quiz_id AND qq.position = s.current_position
      WHERE s.id = $1`, [sessionId]);
  return r.rows[0] ?? null;
}

const remaining = (c: Core): number =>
  c.status === 'question' && c.time_limit != null && c.elapsed_ms != null
    ? Math.max(0, c.time_limit * 1000 - c.elapsed_ms) : 0;

const showAnswer = (c: Core) => c.status === 'reveal' || c.status === 'ended';

/** Peringkat dengan skor sama berbagi nomor. */
function rankOf<T extends { score: number }>(rows: T[]): (T & { rank: number })[] {
  let last = -1, rank = 0;
  return rows.map((r, i) => { if (r.score !== last) { rank = i + 1; last = r.score; } return { ...r, rank }; });
}

export async function hostState(q: PoolClient, sessionId: string): Promise<HostState | null> {
  const c = await loadCore(q, sessionId);
  if (!c) return null;
  const players = (await q.query<{ id: string; nickname: string; score: number; answered: boolean }>(
    `SELECT p.id, p.nickname, p.score, (a.player_id IS NOT NULL) AS answered
       FROM quiz_players p LEFT JOIN quiz_answers a ON a.player_id = p.id AND a.question_id = $2
      WHERE p.session_id = $1 ORDER BY p.score DESC, p.joined_at`, [sessionId, c.q_id])).rows;
  let distribution: number[] | null = null;
  if (c.q_id && showAnswer(c) && c.options) {
    const d = (await q.query<{ choice: number; n: number }>(
      'SELECT choice, count(*)::int AS n FROM quiz_answers WHERE session_id = $1 AND question_id = $2 GROUP BY choice', [sessionId, c.q_id])).rows;
    distribution = c.options.map((_, i) => d.find((x) => x.choice === i)?.n ?? 0);
  }
  return {
    status: c.status, pin: c.pin, title: c.title, total: c.total, questionNo: c.question_no,
    question: c.q_id && c.body && c.options && c.time_limit
      ? { body: c.body, options: c.options, timeLimit: c.time_limit, remainingMs: remaining(c), correctIndex: showAnswer(c) ? c.correct_index : null }
      : null,
    players: rankOf(players),
    answeredCount: players.filter((p) => p.answered).length,
    distribution,
  };
}

export async function playerState(q: PoolClient, playerId: string): Promise<PlayerState | null> {
  const me = (await q.query<{ session_id: string; nickname: string; score: number }>(
    'SELECT session_id, nickname, score FROM quiz_players WHERE id = $1', [playerId])).rows[0];
  if (!me) return null;
  const c = await loadCore(q, me.session_id);
  if (!c) return null;
  const agg = (await q.query<{ rank: number; n: number }>(
    `SELECT (count(*) FILTER (WHERE score > $2) + 1)::int AS rank, count(*)::int AS n FROM quiz_players WHERE session_id = $1`,
    [me.session_id, me.score])).rows[0];
  const mine = c.q_id
    ? (await q.query<{ choice: number; points: number }>(
        'SELECT choice, points FROM quiz_answers WHERE player_id = $1 AND question_id = $2', [playerId, c.q_id])).rows[0]
    : undefined;
  const top = showAnswer(c)
    ? (await q.query<{ nickname: string; score: number }>(
        'SELECT nickname, score FROM quiz_players WHERE session_id = $1 ORDER BY score DESC, joined_at LIMIT 5', [me.session_id])).rows
    : [];
  return {
    status: c.status, title: c.title, nickname: me.nickname, score: me.score, rank: agg.rank, playerCount: agg.n,
    total: c.total, questionNo: c.question_no,
    question: c.status !== 'lobby' && c.status !== 'ended' && c.body && c.options && c.time_limit
      ? { body: c.body, options: c.options, timeLimit: c.time_limit, remainingMs: remaining(c) } : null,
    myChoice: mine?.choice ?? null,
    result: c.status === 'reveal' && c.correct_index != null
      ? { correctIndex: c.correct_index, correct: mine?.choice === c.correct_index, points: mine?.points ?? 0 } : null,
    top,
  };
}

/** Aksi pemandu. Idempotent: klik ganda tidak merusak status. */
export async function hostAction(q: PoolClient, sessionId: string, action: HostAction, playerId?: string): Promise<void> {
  const c = await loadCore(q, sessionId);
  if (!c) throw new QuizError(404, 'Sesi tidak ditemukan');
  switch (action) {
    case 'start': {
      if (c.status !== 'lobby') return;
      const n = (await q.query<{ n: number }>('SELECT count(*)::int AS n FROM quiz_players WHERE session_id = $1', [sessionId])).rows[0].n;
      if (n < 1) throw new QuizError(409, 'Belum ada pemain yang bergabung');
      if (c.total < 1) throw new QuizError(409, 'Kuis belum punya soal');
      await q.query(
        `UPDATE quiz_sessions s SET status = 'question', question_started_at = now(),
                current_position = (SELECT min(position) FROM quiz_questions WHERE quiz_id = s.quiz_id)
          WHERE id = $1 AND status = 'lobby'`, [sessionId]);
      return;
    }
    case 'reveal':
      await q.query(`UPDATE quiz_sessions SET status = 'reveal' WHERE id = $1 AND status = 'question'`, [sessionId]);
      return;
    case 'next': {
      if (c.status !== 'reveal') return;
      const nxt = (await q.query<{ p: number | null }>(
        'SELECT min(position) AS p FROM quiz_questions WHERE quiz_id = $1 AND position > $2', [c.quiz_id, c.current_position])).rows[0].p;
      if (nxt == null) await q.query(`UPDATE quiz_sessions SET status = 'ended', ended_at = now() WHERE id = $1 AND status = 'reveal'`, [sessionId]);
      else await q.query(
        `UPDATE quiz_sessions SET status = 'question', current_position = $2, question_started_at = now() WHERE id = $1 AND status = 'reveal'`,
        [sessionId, nxt]);
      return;
    }
    case 'end':
      await q.query(`UPDATE quiz_sessions SET status = 'ended', ended_at = now() WHERE id = $1 AND status <> 'ended'`, [sessionId]);
      return;
    case 'kick':
      if (!playerId || !UUID.test(playerId)) throw new QuizError(400, 'Pemain tidak valid');
      await q.query('DELETE FROM quiz_players WHERE id = $1 AND session_id = $2', [playerId, sessionId]);
      return;
  }
}

export async function submitAnswer(q: PoolClient, playerId: string, choice: number): Promise<'ok' | 'closed' | 'duplicate'> {
  const me = (await q.query<{ session_id: string; school_id: string }>(
    'SELECT session_id, school_id FROM quiz_players WHERE id = $1', [playerId])).rows[0];
  if (!me) throw new QuizError(401, 'Pemain tidak dikenal');
  const c = await loadCore(q, me.session_id);
  if (!c || c.status !== 'question' || !c.q_id || !c.options || !c.time_limit || c.elapsed_ms == null) return 'closed';
  const limitMs = c.time_limit * 1000;
  if (c.elapsed_ms > limitMs + GRACE_MS) return 'closed';
  if (!Number.isInteger(choice) || choice < 0 || choice >= c.options.length) throw new QuizError(400, 'Pilihan tidak valid');
  // Benar: 1000 poin bila instan, turun linear sampai 500 di akhir waktu. Salah: 0.
  const points = choice === c.correct_index
    ? Math.round(BASE_POINTS * (1 - Math.min(c.elapsed_ms, limitMs) / limitMs / 2)) : 0;
  const ins = await q.query(
    `INSERT INTO quiz_answers (school_id, session_id, player_id, question_id, choice, points)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`, [me.school_id, me.session_id, playerId, c.q_id, choice, points]);
  if (!ins.rowCount) return 'duplicate';
  if (points > 0) await q.query('UPDATE quiz_players SET score = score + $2 WHERE id = $1', [playerId, points]);
  return 'ok';
}

// ---------------- Pemain tanpa login ----------------
export function newPlayerToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(24).toString('base64url');
  return { token, hash: sha(token) };
}

export function parsePlayerCookie(v: string | undefined): { playerId: string; token: string } | null {
  if (!v) return null;
  const [playerId, token] = v.split('.');
  return playerId && token && UUID.test(playerId) && /^[A-Za-z0-9_-]{20,64}$/.test(token) ? { playerId, token } : null;
}

/** Jalankan fn untuk pemain terverifikasi (cookie = id.token) dalam konteks tenant sekolahnya. null bila tidak sah. */
export async function withPlayer<T>(cookie: string | undefined, fn: (q: PoolClient, playerId: string) => Promise<T>): Promise<T | null> {
  const p = parsePlayerCookie(cookie);
  if (!p) return null;
  const ctx = (await pool.query<{ school_id: string }>('SELECT school_id FROM quiz_player_ctx($1)', [p.playerId])).rows[0];
  if (!ctx) return null;
  return withTenant(ctx.school_id, async (q) => {
    const row = (await q.query<{ token_hash: string }>('SELECT token_hash FROM quiz_players WHERE id = $1', [p.playerId])).rows[0];
    if (!row) return null;
    const a = Buffer.from(row.token_hash), b = Buffer.from(sha(p.token));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return fn(q, p.playerId);
  });
}

export function randomPin(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}
