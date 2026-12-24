import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { loadAuthz } from './loader';
import { can, mfaRequired } from './policy';
import type { AuthzContext, Permission, ResourceRef } from './types';

export class AuthzError extends Error {
  constructor(
    public readonly code: 'UNAUTHENTICATED' | 'MFA_REQUIRED' | 'PASSWORD_CHANGE_REQUIRED' | 'FORBIDDEN',
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** Halaman tujuan untuk tiap alasan penolakan. */
export const GATE: Record<AuthzError['code'], string> = {
  UNAUTHENTICATED: '/login', MFA_REQUIRED: '/mfa', PASSWORD_CHANGE_REQUIRED: '/ganti-sandi', FORBIDDEN: '/forbidden',
};

/** Aksi yang butuh data hak terbaru (tanpa cache Redis). */
const SENSITIVE: ReadonlySet<Permission> = new Set([
  'grade:finalize', 'grade:unlock', 'role:manage', 'user:manage', 'report:approve',
]);

/** Layout dan halaman memanggil guard di request yang sama: muat hak sekali per request (di luar render, cache() tidak memoisasi). */
const loadOncePerRequest = cache((userId: string, schoolId: string, mfaVerified: boolean) =>
  loadAuthz(userId, schoolId, { mfaVerified }));

/** `tempPassword: true` = boleh dengan kata sandi sementara; hanya untuk aksi yang menggantinya. */
export async function getAuthz(opts: { fresh?: boolean; tempPassword?: boolean } = {}): Promise<AuthzContext> {
  const session = await getSession();
  if (!session) throw new AuthzError('UNAUTHENTICATED');

  const ctx = opts.fresh
    ? await loadAuthz(session.userId, session.schoolId, { mfaVerified: session.mfaVerified, fresh: true })
    : await loadOncePerRequest(session.userId, session.schoolId, session.mfaVerified);
  if (!ctx) throw new AuthzError('UNAUTHENTICATED');
  if (mfaRequired(ctx)) throw new AuthzError('MFA_REQUIRED');
  if (session.mustChangePassword && !opts.tempPassword) throw new AuthzError('PASSWORD_CHANGE_REQUIRED');
  return ctx;
}

/**
 * Untuk Server Action / Route Handler: melempar AuthzError bila tidak berhak.
 * Cek ini WAJIB di server; menyembunyikan tombol di UI hanyalah kenyamanan.
 */
export async function requirePermission(
  permission: Permission,
  resource?: ResourceRef,
): Promise<AuthzContext> {
  const ctx = await getAuthz({ fresh: SENSITIVE.has(permission) });
  if (!can(ctx, permission, resource)) {
    await auditDenied(ctx, permission, resource);
    throw new AuthzError('FORBIDDEN', `Tidak berhak: ${permission}`);
  }
  return ctx;
}

/** Seperti requirePermission, untuk aksi tingkat sekolah tanpa resource spesifik (sekolah = sesi aktif). */
export async function requireSchoolPermission(permission: Permission): Promise<AuthzContext> {
  const session = await getSession();
  if (!session) throw new AuthzError('UNAUTHENTICATED');
  return requirePermission(permission, { schoolId: session.schoolId });
}

/**
 * Untuk Server Component / halaman: mengubah kegagalan menjadi redirect.
 *   const ctx = await guardPage('grade:read');
 *   const ctx = await guardPage('grade:read', { schoolId, classId, subjectId });
 * Tanpa argumen = hanya wajib login.
 */
export async function guardPage(
  permission?: Permission,
  resource?: ResourceRef,
): Promise<AuthzContext> {
  try {
    return permission ? await requirePermission(permission, resource) : await getAuthz();
  } catch (e) {
    if (e instanceof AuthzError) redirect(GATE[e.code]);
    throw e;
  }
}

async function auditDenied(ctx: AuthzContext, permission: Permission, resource?: ResourceRef) {
  try {
    const h = await headers();
    const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
    await withTenant(ctx.schoolId, (q) =>
      q.query(
        `INSERT INTO audit_logs (school_id, actor_id, action, entity, detail, ip)
         VALUES ($1, $2, 'authz.denied', $3, $4, $5)`,
        [ctx.schoolId, ctx.userId, permission, JSON.stringify({ resource }), ip],
      ),
    );
  } catch {
    // Kegagalan audit tidak boleh mengubah keputusan menolak.
  }
}

/** Catat kejadian audit biasa (login, pemberian role, dst.). */
export async function audit(
  ctx: Pick<AuthzContext, 'schoolId' | 'userId'>,
  action: string,
  entity?: string,
  entityId?: string,
  detail: Record<string, unknown> = {},
) {
  await withTenant(ctx.schoolId, (q) =>
    q.query(
      `INSERT INTO audit_logs (school_id, actor_id, action, entity, entity_id, detail)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [ctx.schoolId, ctx.userId, action, entity ?? null, entityId ?? null, JSON.stringify(detail)],
    ),
  );
}
