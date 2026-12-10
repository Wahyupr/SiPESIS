import 'server-only';
import { pool } from '@/lib/db';
import { cacheDel, cacheGet, cacheSet } from '@/lib/redis';
import type { AuthzContext, Grant } from './types';

const TTL_SECONDS = 60;
const key = (schoolId: string, userId: string) => `authz:${schoolId}:${userId}`;

type CachedCtx = Omit<AuthzContext, 'mfaVerified'>;

/**
 * Muat konteks otorisasi. Redis hanya cache; sumber kebenaran tetap Postgres.
 * - `fresh: true` melewati cache (dipakai aksi sensitif: finalize/unlock nilai, kelola role).
 * - `mfaVerified` berasal dari sesi, TIDAK pernah dicache.
 */
export async function loadAuthz(
  userId: string,
  schoolId: string,
  opts: { mfaVerified: boolean; fresh?: boolean },
): Promise<AuthzContext | null> {
  if (!opts.fresh) {
    const hit = await cacheGet(key(schoolId, userId));
    if (hit) return { ...(JSON.parse(hit) as CachedCtx), mfaVerified: opts.mfaVerified };
  }

  const ctx = await loadFromDb(userId, schoolId);
  if (!ctx) return null;
  await cacheSet(key(schoolId, userId), JSON.stringify(ctx), TTL_SECONDS);
  return { ...ctx, mfaVerified: opts.mfaVerified };
}

async function loadFromDb(userId: string, schoolId: string): Promise<CachedCtx | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.school_id', $1, true)`, [schoolId]);

    // Satu query (satu bolak-balik jaringan). Jangan menjalankan banyak query serentak di satu client:
    // pg meng-antre dan menandainya deprecated.
    const { rows } = await client.query<{ d: Loaded | null }>(
      `SELECT CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object(
          'is_platform_admin', u.is_platform_admin,
          'authz_version', u.authz_version,
          'grants', (SELECT coalesce(json_agg(json_build_object('permission', e.permission_key, 'scope', e.scope)), '[]'::json)
                       FROM effective_permissions($1::uuid, $2::uuid) e),
          'roles', (SELECT coalesce(json_agg(json_build_object('key', x.key, 'requiresMfa', x.requires_mfa)), '[]'::json)
                      FROM (SELECT DISTINCT r.key, r.requires_mfa
                              FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                             WHERE ur.user_id = $1::uuid AND ur.school_id = $2::uuid
                               AND (ur.expires_at IS NULL OR ur.expires_at > now())) x),
          'teaching', (SELECT coalesce(json_agg(class_id || ':' || subject_id), '[]'::json)
                         FROM teaching_assignments WHERE user_id = $1::uuid),
          'homeroom', (SELECT coalesce(json_agg(class_id), '[]'::json)
                         FROM homeroom_assignments WHERE user_id = $1::uuid),
          'ekskul', (SELECT coalesce(json_agg(extracurricular_id), '[]'::json)
                       FROM extracurricular_coaches WHERE user_id = $1::uuid),
          'children', (SELECT coalesce(json_agg(g.student_id), '[]'::json)
                         FROM guardianships g JOIN students s ON s.id = g.student_id AND s.school_id = $2::uuid
                        WHERE g.user_id = $1::uuid AND g.consented_at IS NOT NULL),
          'own', (SELECT id FROM students WHERE user_id = $1::uuid LIMIT 1)
        ) END AS d
        FROM (SELECT 1) one
        LEFT JOIN users u ON u.id = $1::uuid AND u.is_active`,
      [userId, schoolId],
    );
    await client.query('COMMIT');

    const d = rows[0]?.d;
    if (!d) return null;
    return {
      userId,
      schoolId,
      isPlatformAdmin: d.is_platform_admin,
      authzVersion: d.authz_version,
      grants: d.grants,
      roles: d.roles,
      assignments: {
        teaching: d.teaching,
        homeroomClassIds: d.homeroom,
        extracurricularIds: d.ekskul,
        childStudentIds: d.children,
        ownStudentId: d.own ?? null,
      },
    };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

interface Loaded {
  is_platform_admin: boolean;
  authz_version: number;
  grants: Grant[];
  roles: { key: string; requiresMfa: boolean }[];
  teaching: string[];
  homeroom: string[];
  ekskul: string[];
  children: string[];
  own: string | null;
}

/** Panggil setelah mengubah role/penugasan/guardianship user (selain trigger authz_version di DB). */
export async function invalidateAuthz(userId: string, schoolId: string): Promise<void> {
  await cacheDel(key(schoolId, userId));
}
