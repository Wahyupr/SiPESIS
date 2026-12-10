'use server';

import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { AuthzError, audit, requirePermission } from '@/lib/rbac/guard';
import type { Permission } from '@/lib/rbac/types';
import { isUuid, need, runAction, str, uuid } from '@/lib/action-runner';
import { lockReports, readiness } from '@/lib/report-data';
import { parseDays } from '@/lib/report';

const BASE = '/rapor';

/** Aksi berlaku untuk seluruh kelas; hak dicek pada kelas itu (wali kelas hanya kelas perwaliannya). */
async function target(fd: FormData, permission: Permission) {
  const classId = uuid(fd, 'classId');
  const session = await getSession();
  if (!session) throw new AuthzError('UNAUTHENTICATED');
  const ctx = await requirePermission(permission, { schoolId: session.schoolId, classId });
  return { ctx, classId };
}

/**
 * Ketidakhadiran + catatan wali kelas, satu formulir untuk sekelas (field s:/i:/a:/n:<studentId>).
 * Butuh attendance:write DAN homeroom_note:write (keduanya milik wali kelas). Rapor yang sudah diajukan tidak berubah.
 */
export async function saveExtras(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { classId } = await target(fd, 'attendance:write');
    const { ctx } = await target(fd, 'homeroom_note:write');
    const rows = { s: [] as string[], sick: [] as number[], permit: [] as number[], absent: [] as number[], note: [] as (string | null)[] };
    const ids = new Set([...fd.keys()].filter((k) => k.startsWith('n:')).map((k) => k.slice(2)));
    need(ids.size <= 500 && [...ids].every(isUuid), 'Data tidak valid');
    for (const id of ids) {
      const days = ['s', 'i', 'a'].map((p) => parseDays(str(fd, `${p}:${id}`)));
      need(days.every((d) => d !== undefined), 'Jumlah hari harus bilangan bulat 0–200');
      const note = str(fd, `n:${id}`).replace(/\r\n/g, '\n');
      need(note.length <= 1000, 'Catatan wali kelas maksimal 1000 karakter');
      rows.s.push(id); rows.sick.push(days[0]!); rows.permit.push(days[1]!); rows.absent.push(days[2]!); rows.note.push(note || null);
    }
    need(rows.s.length > 0, 'Tidak ada data siswa');
    const n = await withTenant(ctx.schoolId, async (q) => {
      await lockReports(q, classId);
      // Hanya anggota kelas ini; baris rekayasa (siswa lain) tidak ikut karena JOIN class_members.
      return (await q.query(
        `INSERT INTO reports (school_id, class_id, student_id, sick, permit, absent, note)
         SELECT $1, m.class_id, m.student_id, t.sick, t.permit, t.absent, t.note
           FROM unnest($3::uuid[], $4::int[], $5::int[], $6::int[], $7::text[]) AS t(s, sick, permit, absent, note)
           JOIN class_members m ON m.class_id = $2 AND m.student_id = t.s
         ON CONFLICT (class_id, student_id) DO UPDATE
           SET sick = EXCLUDED.sick, permit = EXCLUDED.permit, absent = EXCLUDED.absent, note = EXCLUDED.note
           WHERE reports.status = 'draft'`,
        [ctx.schoolId, classId, rows.s, rows.sick, rows.permit, rows.absent, rows.note])).rowCount ?? 0;
    });
    need(n > 0, 'Rapor kelas ini sudah diajukan, data terkunci');
    await audit(ctx, 'report.extras_saved', 'class', classId, { students: n });
    return `Kehadiran dan catatan ${n} siswa disimpan`;
  });
}

/** Wali kelas mengajukan rapor semua siswa yang masih draf. Siswa yang sudah diajukan/disetujui tidak tersentuh. */
export async function submitReports(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId } = await target(fd, 'report:submit');
    const n = await withTenant(ctx.schoolId, async (q) => {
      await lockReports(q, classId);
      const s = await readiness(q, classId);
      need(s.members > 0, 'Kelas ini belum punya siswa');
      need(s.subjects > 0, 'Belum ada mata pelajaran di kelas ini');
      need(s.open === 0, `${s.open} mata pelajaran belum final. Minta guru mapel memfinalkan nilai dulu.`);
      need(s.empty === 0, `Masih ada ${s.empty} nilai kosong (mis. siswa yang masuk setelah nilai difinalkan).`);
      const r = await q.query(
        `INSERT INTO reports (school_id, class_id, student_id, status, submitted_by, submitted_at)
         SELECT $1, m.class_id, m.student_id, 'submitted', $3, now() FROM class_members m WHERE m.class_id = $2
         ON CONFLICT (class_id, student_id) DO UPDATE
           SET status = 'submitted', submitted_by = EXCLUDED.submitted_by, submitted_at = EXCLUDED.submitted_at
           WHERE reports.status = 'draft'`,
        [ctx.schoolId, classId, ctx.userId]);
      need(r.rowCount, 'Rapor kelas ini sudah diajukan');
      return r.rowCount!;
    });
    await audit(ctx, 'report.submitted', 'class', classId, { students: n });
    return `Rapor ${n} siswa diajukan ke kepala sekolah`;
  });
}

export async function approveReports(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId } = await target(fd, 'report:approve');
    const r = await withTenant(ctx.schoolId, (q) => q.query(
      `UPDATE reports SET status = 'approved', approved_by = $2, approved_at = now() WHERE class_id = $1 AND status = 'submitted'`,
      [classId, ctx.userId]));
    need(r.rowCount, 'Tidak ada rapor yang menunggu persetujuan');
    await audit(ctx, 'report.approved', 'class', classId, { students: r.rowCount });
    return `Rapor ${r.rowCount} siswa disetujui`;
  });
}

/** Terbit = siswa dan orang tua bisa melihat rapornya. */
export async function publishReports(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId } = await target(fd, 'report:export');
    const r = await withTenant(ctx.schoolId, (q) => q.query(
      `UPDATE reports SET status = 'published', published_at = now() WHERE class_id = $1 AND status = 'approved'`, [classId]));
    need(r.rowCount, 'Belum ada rapor yang disetujui kepala sekolah');
    await audit(ctx, 'report.published', 'class', classId, { students: r.rowCount });
    return `Rapor ${r.rowCount} siswa diterbitkan`;
  });
}

/** Kepala sekolah mengembalikan rapor ke draf (juga yang sudah terbit) agar nilai bisa dibuka dan diperbaiki. */
export async function returnReports(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId } = await target(fd, 'report:approve');
    const reason = str(fd, 'reason').replace(/\s+/g, ' ');
    need(reason.length >= 5 && reason.length <= 300, 'Tulis alasan pengembalian (5–300 karakter)');
    const r = await withTenant(ctx.schoolId, async (q) => {
      await lockReports(q, classId);
      return q.query(
        `UPDATE reports SET status = 'draft', submitted_by = NULL, submitted_at = NULL,
                approved_by = NULL, approved_at = NULL, published_at = NULL
          WHERE class_id = $1 AND status <> 'draft'`, [classId]);
    });
    need(r.rowCount, 'Rapor kelas ini masih draf');
    await audit(ctx, 'report.returned', 'class', classId, { students: r.rowCount, reason });
    return 'Rapor dikembalikan ke wali kelas';
  });
}
