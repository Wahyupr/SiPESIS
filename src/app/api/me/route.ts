import { NextResponse } from 'next/server';
import { AuthzError, getAuthz } from '@/lib/rbac/guard';

/** Konteks hak user saat ini (untuk klien/pengujian). Tidak memuat data sensitif lain. */
export async function GET() {
  try {
    const ctx = await getAuthz();
    return NextResponse.json({
      userId: ctx.userId,
      schoolId: ctx.schoolId,
      roles: ctx.roles.map((r) => r.key),
      grants: ctx.grants,
      assignments: ctx.assignments,
    });
  } catch (e) {
    if (e instanceof AuthzError) {
      const status = e.code === 'FORBIDDEN' ? 403 : 401;
      return NextResponse.json({ error: e.code }, { status });
    }
    throw e;
  }
}
