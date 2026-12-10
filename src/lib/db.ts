import 'server-only';
import { Pool } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

export const pool: Pool =
  globalThis.__pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PG_POOL_MAX ?? 10),
    // Supabase mewajibkan SSL. DATABASE_SSL=require mengenkripsi koneksi; untuk verifikasi sertifikat
    // penuh, unduh CA dari dashboard Supabase dan ganti rejectUnauthorized menjadi true + ca.
    ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: false } : undefined,
  });

if (process.env.NODE_ENV !== 'production') globalThis.__pgPool = pool;

/**
 * Jalankan callback dalam transaksi dengan konteks tenant untuk Row Level Security.
 * Semua query data sekolah sebaiknya lewat fungsi ini.
 */
export async function withTenant<T>(
  schoolId: string,
  fn: (q: import('pg').PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.school_id', $1, true)`, [schoolId]);
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
