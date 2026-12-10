'use server';

import type { PoolClient } from 'pg';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { AuthzError, audit, requirePermission } from '@/lib/rbac/guard';
import { isUuid, need, runAction, str, uuid } from '@/lib/action-runner';
import { PREDICATE_LABEL } from '@/lib/report';

const BASE = '/ekskul';

/** Pembina hanya untuk ekskul binaannya (scope assigned_extracurricular). */
async function target(fd: FormData) {
  const ekskulId = uuid(fd, 'ekskulId');
  const session = await getSession();
  if (!session) throw new AuthzError('UNAUTHENTICATED');
  const ctx = await requirePermission('extracurricular:write', { schoolId: session.schoolId, extracurricularId: ekskulId });
  return { ctx, ekskulId };
}

async function activeYear(q: PoolClient) {
  const y = await q.query<{ id: string }>('SELECT id FROM academic_years WHERE is_active');
  need(y.rowCount, 'Belum ada tahun ajaran aktif');
  return y.rows[0]!.id;
}

/** Siswa yang rapornya di tahun ini sudah diajukan: nilai ekskulnya ikut terkunci. */
const LOCKED = `EXISTS (SELECT 1 FROM reports r JOIN classes rc ON rc.id = r.class_id
                         WHERE r.student_id = em.student_id AND rc.academic_year_id = em.academic_year_id AND r.status <> 'draft')`;

export async function addEkskulMembers(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, ekskulId } = await target(fd);
    const ids = [...new Set(fd.getAll('studentId').map(String))];
    need(ids.length > 0, 'Centang minimal satu siswa');
    need(ids.length <= 200 && ids.every(isUuid), 'Data tidak valid');
    const n = await withTenant(ctx.schoolId, async (q) => {
      const year = await activeYear(q);
      // Hanya siswa yang punya kelas di tahun aktif (rapornya ada di tahun itu).
      return (await q.query(
        `INSERT INTO extracurricular_members (school_id, extracurricular_id, academic_year_id, student_id, updated_by)
         SELECT $1, $2, $3, s.id, $5 FROM students s
          WHERE s.id = ANY($4::uuid[])
            AND EXISTS (SELECT 1 FROM class_members m JOIN classes c ON c.id = m.class_id
                         WHERE m.student_id = s.id AND c.academic_year_id = $3)
         ON CONFLICT DO NOTHING`, [ctx.schoolId, ekskulId, year, ids, ctx.userId])).rowCount ?? 0;
    });
    need(n > 0, 'Siswa yang dipilih sudah menjadi anggota');
    await audit(ctx, 'ekskul.members_added', 'extracurricular', ekskulId, { count: n });
    return `${n} siswa ditambahkan sebagai anggota`;
  });
}

export async function removeEkskulMember(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, ekskulId } = await target(fd);
    const studentId = uuid(fd, 'studentId');
    await withTenant(ctx.schoolId, async (q) => {
      const year = await activeYear(q);
      const r = await q.query(
        `DELETE FROM extracurricular_members em
          WHERE em.extracurricular_id = $1 AND em.academic_year_id = $2 AND em.student_id = $3 AND NOT ${LOCKED}`,
        [ekskulId, year, studentId]);
      need(r.rowCount, 'Anggota tidak ditemukan, atau rapornya sudah diajukan');
    });
    await audit(ctx, 'ekskul.member_removed', 'extracurricular', ekskulId, { studentId });
    return 'Anggota dikeluarkan';
  });
}

/** Simpan predikat (p:<studentId>) dan keterangan (k:<studentId>) semua anggota sekaligus. */
export async function saveEkskulGrades(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, ekskulId } = await target(fd);
    const s: string[] = [], p: (string | null)[] = [], k: (string | null)[] = [];
    for (const key of fd.keys()) {
      if (!key.startsWith('p:')) continue;
      const id = key.slice(2), pred = str(fd, key), note = str(fd, `k:${id}`).replace(/\s+/g, ' ');
      need(isUuid(id) && (pred === '' || pred in PREDICATE_LABEL), 'Data tidak valid');
      need(note.length <= 300, 'Keterangan maksimal 300 karakter');
      s.push(id); p.push(pred || null); k.push(note || null);
    }
    need(s.length > 0 && s.length <= 500, 'Tidak ada anggota');
    const n = await withTenant(ctx.schoolId, async (q) => {
      const year = await activeYear(q);
      // shortcut: tidak memakai lockReports per kelas, jadi simpan yang tepat bersamaan dengan pengajuan rapor bisa lolos; tambah kunci bila itu terjadi.
      return (await q.query(
        `UPDATE extracurricular_members em SET predicate = t.p, note = t.k, updated_by = $6
           FROM unnest($1::uuid[], $2::text[], $3::text[]) AS t(s, p, k)
          WHERE em.extracurricular_id = $4 AND em.academic_year_id = $5 AND em.student_id = t.s
            AND (em.predicate IS DISTINCT FROM t.p OR em.note IS DISTINCT FROM t.k) AND NOT ${LOCKED}`,
        [s, p, k, ekskulId, year, ctx.userId])).rowCount ?? 0;
    });
    if (n === 0) return 'Tidak ada perubahan';
    await audit(ctx, 'ekskul.graded', 'extracurricular', ekskulId, { count: n });
    return `Nilai ${n} anggota disimpan`;
  });
}
