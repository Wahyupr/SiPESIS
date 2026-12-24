import type { NextRequest } from 'next/server';
import { isUuid } from '@/lib/action-runner';
import { randomPassword } from '@/lib/auth/password';
import { withTenant } from '@/lib/db';
import { accountTemplate, xlsxResponse } from '@/lib/excel';
import { AuthzError, requireSchoolPermission } from '@/lib/rbac/guard';

/**
 * Unduh daftar akun satu kelas (?kelas=<id>). Kata sandi acak hanya ada di berkas ini dan baru berlaku setelah berkasnya diunggah,
 * jadi server tidak pernah menyimpan atau mengirim ulang kata sandi yang bisa dibaca.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requireSchoolPermission('user:manage');
    const classId = req.nextUrl.searchParams.get('kelas') ?? '';
    const d = isUuid(classId) ? await withTenant(ctx.schoolId, async (q) => ({
      name: (await q.query<{ name: string }>('SELECT name FROM classes WHERE id = $1', [classId])).rows[0]?.name,
      rows: (await q.query<{ id: string; name: string; nisn: string | null; email: string | null; parent: string | null; parent_email: string | null; consent: boolean | null }>(
        `SELECT s.id, s.full_name AS name, s.nisn, u.email, p.full_name AS parent, p.email AS parent_email, p.consent
           FROM class_members m JOIN students s ON s.id = m.student_id LEFT JOIN users u ON u.id = s.user_id
           LEFT JOIN LATERAL (SELECT g.full_name, g.email, gs.consented_at IS NOT NULL AS consent
                                FROM guardianships gs JOIN users g ON g.id = gs.user_id
                               WHERE gs.student_id = s.id ORDER BY g.full_name LIMIT 1) p ON true
          WHERE m.class_id = $1 ORDER BY s.full_name, s.id`, [classId])).rows,
    })) : null;
    if (!d?.name) return new Response('Kelas tidak ditemukan', { status: 404 });
    const body = await accountTemplate(d.name, d.rows.map((r) => ({
      id: r.id, name: r.name, nisn: r.nisn ?? '',
      email: r.email ?? '', password: r.email ? '' : randomPassword(),
      parent: r.parent ?? '', parentEmail: r.parent_email ?? '', parentPassword: r.parent_email ? '' : randomPassword(),
      consent: r.consent ? 'Ya' : '',
    })));
    return xlsxResponse(body, `akun-${d.name.replace(/[^A-Za-z0-9]+/g, '-')}.xlsx`);
  } catch (e) {
    if (e instanceof AuthzError) return new Response('Akses ditolak', { status: e.code === 'FORBIDDEN' ? 403 : 401 });
    throw e;
  }
}
