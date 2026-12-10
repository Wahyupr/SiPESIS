import 'server-only';
import Redis from 'ioredis';

declare global {
  // eslint-disable-next-line no-var
  var __redis: Redis | undefined;
}

/** Tanpa REDIS_URL, Redis dianggap tidak dipakai: semua helper jatuh ke perilaku "tanpa cache". */
function create(): Redis | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  if (globalThis.__redis) return globalThis.__redis;
  const c = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy: (n) => Math.min(n * 500, 5000),
  });
  c.on('error', () => { /* Redis hanya cache: gangguan tidak boleh menjatuhkan aplikasi */ });
  if (process.env.NODE_ENV !== 'production') globalThis.__redis = c;
  return c;
}

const client = create();

/**
 * Redis dipakai sebagai cache dan pembatas laju; Postgres tetap sumber kebenaran.
 * Bila Redis mati/tidak dikonfigurasi, semua helper ini diam-diam jatuh ke "tanpa cache".
 */
export async function cacheGet(k: string): Promise<string | null> {
  try { return client ? await client.get(k) : null; } catch { return null; }
}

export async function cacheSet(k: string, v: string, ttlSeconds: number): Promise<void> {
  try { await client?.set(k, v, 'EX', ttlSeconds); } catch { /* abaikan */ }
}

export async function cacheDel(k: string): Promise<void> {
  try { await client?.del(k); } catch { /* abaikan */ }
}

/** Pembatas laju sederhana. Fail-open bila Redis tidak tersedia. Mengembalikan true bila masih boleh. */
export async function rateLimit(k: string, max: number, windowSeconds: number): Promise<boolean> {
  try {
    if (!client) return true;
    const n = await client.incr(k);
    if (n === 1) await client.expire(k, windowSeconds);
    return n <= max;
  } catch {
    return true;
  }
}
