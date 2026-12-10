import 'server-only';
import { cache } from 'react';
import { pool } from '@/lib/db';

/** Profil + daftar sekolah pengguna; dimemoisasi per request (layout dan halaman memakainya bersama). */
export const getMe = cache(async (userId: string) => {
  const [schools, me] = await Promise.all([
    pool.query<{ school_id: string; school_name: string }>('SELECT school_id, school_name FROM my_schools($1)', [userId]),
    pool.query<{ full_name: string; email: string | null }>('SELECT full_name, email FROM users WHERE id = $1', [userId]),
  ]);
  return { schools: schools.rows, fullName: me.rows[0]?.full_name ?? '', email: me.rows[0]?.email ?? null };
});
