'use server';

import { redirect } from 'next/navigation';
import type { PoolClient } from 'pg';
import { withTenant } from '@/lib/db';
import { getSession } from '@/lib/auth/session';
import { AuthzError, GATE, audit, requirePermission } from '@/lib/rbac/guard';
import type { Permission } from '@/lib/rbac/types';
import { need, runAction, str, uuid } from '@/lib/action-runner';
import { readGradeSheet } from '@/lib/excel';
import { KIND_LABEL, parseScore, type GradeFile } from '@/lib/grades';
import { lockReports } from '@/lib/report-data';

const BASE = '/penilaian';

/** Kelas+mapel dari formulir; hak dicek pada kelas+mapel itu (guru hanya yang diampu). */
async function target(fd: FormData, permission: Permission) {
  const classId = uuid(fd, 'classId'), subjectId = uuid(fd, 'subjectId');
  const session = await getSession();
  if (!session) throw new AuthzError('UNAUTHENTICATED');
  const ctx = await requirePermission(permission, { schoolId: session.schoolId, classId, subjectId });
  return { ctx, classId, subjectId };
}

/** Kunci kelas+mapel sampai transaksi selesai (simpan nilai vs finalisasi tidak saling balap), lalu tolak bila sudah final. */
async function lockOpen(q: PoolClient, classId: string, subjectId: string) {
  await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`grades:${classId}:${subjectId}`]);
  const f = await q.query('SELECT 1 FROM grade_finalizations WHERE class_id = $1 AND subject_id = $2', [classId, subjectId]);
  need(f.rowCount === 0, 'Nilai sudah final. Minta waka kurikulum membuka kunci.');
}

function plan(fd: FormData) {
  const name = str(fd, 'name').replace(/\s+/g, ' ');
  const kind = str(fd, 'kind');
  const weight = parseScore(str(fd, 'weight'));
  need(name.length >= 1 && name.length <= 80, 'Nama penilaian 1–80 karakter');
  need(kind in KIND_LABEL, 'Pilih jenis penilaian');
  need(weight != null && weight > 0, 'Bobot harus angka lebih dari 0 sampai 100');
  const kktp = parseScore(str(fd, 'kktp'));
  need(kktp === null || (kktp !== undefined && kktp > 0), 'KKTP harus angka lebih dari 0 sampai 100, atau dikosongkan');
  return { name, kind, weight, kktp };
}

/** Isian tabel bernama <awalan><assessmentId>:<studentId>; kosong = null. */
function scores(fd: FormData, prefix: string) {
  const cells = new Map<string, number | null>();
  for (const [k, raw] of fd.entries()) {
    if (!k.startsWith(prefix) || typeof raw !== 'string') continue;
    const v = parseScore(raw);
    need(v !== undefined, `Nilai "${raw.slice(0, 12)}" tidak valid. Isi angka 0–100, paling banyak 2 desimal.`);
    cells.set(k.slice(prefix.length), v as number | null);
  }
  return cells;
}

export async function createAssessment(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId, subjectId } = await target(fd, 'assessment_plan:write');
    const p = plan(fd);
    const id = await withTenant(ctx.schoolId, async (q) => {
      await lockOpen(q, classId, subjectId);
      return (await q.query<{ id: string }>(
        `INSERT INTO assessments (school_id, class_id, subject_id, name, kind, weight, kktp, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [ctx.schoolId, classId, subjectId, p.name, p.kind, p.weight, p.kktp, ctx.userId])).rows[0].id;
    });
    await audit(ctx, 'grade.assessment_created', 'assessment', id, { classId, subjectId, ...p });
    return 'Kolom penilaian ditambahkan';
  });
}

export async function updateAssessment(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId, subjectId } = await target(fd, 'assessment_plan:write');
    const id = uuid(fd, 'assessmentId');
    const p = plan(fd);
    const all = str(fd, 'all') === '1';
    await withTenant(ctx.schoolId, async (q) => {
      await lockOpen(q, classId, subjectId);
      // class_id/subject_id ikut di WHERE: id penilaian kelas lain tidak bisa diubah lewat kelas yang diampu.
      const r = await q.query(
        'UPDATE assessments SET name = $4, kind = $5, weight = $6, kktp = $7 WHERE id = $1 AND class_id = $2 AND subject_id = $3',
        [id, classId, subjectId, p.name, p.kind, p.weight, p.kktp]);
      need(r.rowCount, 'Kolom penilaian tidak ditemukan');
      if (all) await q.query('UPDATE assessments SET kktp = $3 WHERE class_id = $1 AND subject_id = $2', [classId, subjectId, p.kktp]);
    });
    await audit(ctx, 'grade.assessment_updated', 'assessment', id, { ...p, ...(all && { kktpSemuaKolom: true }) });
    return 'Kolom penilaian disimpan';
  });
}

export async function deleteAssessment(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId, subjectId } = await target(fd, 'assessment_plan:write');
    const id = uuid(fd, 'assessmentId');
    await withTenant(ctx.schoolId, async (q) => {
      await lockOpen(q, classId, subjectId);
      const g = await q.query('SELECT 1 FROM grades WHERE assessment_id = $1 LIMIT 1', [id]);
      need(g.rowCount === 0, 'Kolom ini sudah berisi nilai. Kosongkan nilainya dulu bila memang ingin menghapus.');
      const r = await q.query('DELETE FROM assessments WHERE id = $1 AND class_id = $2 AND subject_id = $3', [id, classId, subjectId]);
      need(r.rowCount, 'Kolom penilaian tidak ditemukan');
    });
    await audit(ctx, 'grade.assessment_deleted', 'assessment', id, { classId, subjectId });
    return 'Kolom penilaian dihapus';
  });
}

/** Simpan seluruh tabel nilai. Sel bernama g:<assessmentId>:<studentId>; kosong = hapus nilai. Hanya sel yang berubah ditulis. */
export async function saveGrades(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId, subjectId } = await target(fd, 'grade:write');
    const cells = scores(fd, 'g:');

    const r = await withTenant(ctx.schoolId, async (q) => {
      await lockOpen(q, classId, subjectId);
      // Pasangan sah = penilaian kelas+mapel ini × anggota kelas. Sel lain (rekayasa/basi) diabaikan.
      const known = (await q.query<{ a: string; s: string; v: number | null; redone: boolean }>(
        `SELECT a.id AS a, m.student_id AS s, g.value::float8 AS v, g.remedial IS NOT NULL AS redone
           FROM assessments a JOIN class_members m ON m.class_id = a.class_id
           LEFT JOIN grades g ON g.assessment_id = a.id AND g.student_id = m.student_id
          WHERE a.class_id = $1 AND a.subject_id = $2`, [classId, subjectId])).rows;
      const up = { a: [] as string[], s: [] as string[], v: [] as number[] };
      const del = { a: [] as string[], s: [] as string[] };
      for (const k of known) {
        const key = `${k.a}:${k.s}`;
        if (!cells.has(key)) continue;
        const v = cells.get(key)!;
        if (v === k.v) continue;
        need(v !== null || !k.redone, 'Nilai yang sudah punya remedial tidak bisa dikosongkan. Kosongkan dulu nilai remedialnya.');
        if (v === null) { del.a.push(k.a); del.s.push(k.s); }
        else { up.a.push(k.a); up.s.push(k.s); up.v.push(v); }
      }
      if (up.a.length) await q.query(
        `INSERT INTO grades (school_id, assessment_id, student_id, value, updated_by)
         SELECT $1, t.a, t.s, t.v, $2 FROM unnest($3::uuid[], $4::uuid[], $5::numeric[]) AS t(a, s, v)
         ON CONFLICT (assessment_id, student_id) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by`,
        [ctx.schoolId, ctx.userId, up.a, up.s, up.v]);
      if (del.a.length) await q.query(
        `DELETE FROM grades g USING unnest($1::uuid[], $2::uuid[]) AS t(a, s) WHERE g.assessment_id = t.a AND g.student_id = t.s`,
        [del.a, del.s]);
      return { changed: up.a.length, cleared: del.a.length };
    });
    if (r.changed + r.cleared === 0) return 'Tidak ada perubahan';
    await audit(ctx, 'grade.saved', 'class', classId, { subjectId, ...r });
    return `${r.changed + r.cleared} nilai disimpan`;
  });
}

/** Simpan nilai remedial (sel r:<assessmentId>:<studentId>, kosong = hapus). Nilai awalnya tidak pernah diubah. */
export async function saveRemedials(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId, subjectId } = await target(fd, 'remedial:manage');
    const cells = scores(fd, 'r:');
    const n = await withTenant(ctx.schoolId, async (q) => {
      await lockOpen(q, classId, subjectId);
      const known = (await q.query<{ a: string; s: string; r: number | null; below: boolean | null }>(
        `SELECT a.id AS a, g.student_id AS s, g.remedial::float8 AS r, g.value < a.kktp AS below
           FROM assessments a JOIN grades g ON g.assessment_id = a.id
           JOIN class_members m ON m.class_id = a.class_id AND m.student_id = g.student_id
          WHERE a.class_id = $1 AND a.subject_id = $2`, [classId, subjectId])).rows;
      const up = { a: [] as string[], s: [] as string[], v: [] as (number | null)[] };
      for (const k of known) {
        const v = cells.get(`${k.a}:${k.s}`);
        if (v === undefined || v === k.r) continue;
        need(v === null || k.below, 'Nilai remedial hanya bisa diisi bila nilai awalnya di bawah KKTP. Kosongkan isian itu, atau muat ulang halaman.');
        up.a.push(k.a); up.s.push(k.s); up.v.push(v);
      }
      if (up.a.length) await q.query(
        `UPDATE grades g SET remedial = t.v, updated_by = $1 FROM unnest($2::uuid[], $3::uuid[], $4::numeric[]) AS t(a, s, v)
          WHERE g.assessment_id = t.a AND g.student_id = t.s`, [ctx.userId, up.a, up.s, up.v]);
      return up.a.length;
    });
    if (n === 0) return 'Tidak ada perubahan';
    await audit(ctx, 'grade.remedial_saved', 'class', classId, { subjectId, changed: n });
    return `${n} nilai remedial disimpan`;
  });
}

/** Membaca file nilai untuk ditampilkan di tabel. Tidak menyimpan apa pun: guru memeriksanya dulu, lalu saveGrades. null = file tidak dikenal. */
export async function readGradeFile(fd: FormData): Promise<GradeFile | null> {
  try { await target(fd, 'grade:write'); }
  catch (e) { if (e instanceof AuthzError) redirect(GATE[e.code]); throw e; }
  const file = fd.get('file');
  return file instanceof File ? readGradeSheet(await file.arrayBuffer()).catch(() => null) : null;
}

export async function finalizeGrades(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId, subjectId } = await target(fd, 'grade:finalize');
    need(str(fd, 'confirm') === '1', 'Centang konfirmasi dulu');
    await withTenant(ctx.schoolId, async (q) => {
      await lockOpen(q, classId, subjectId);
      const s = (await q.query<{ a: number; empty: number }>(
        `SELECT (SELECT count(*)::int FROM assessments WHERE class_id = $1 AND subject_id = $2) AS a,
                (SELECT count(*)::int FROM assessments a JOIN class_members m ON m.class_id = a.class_id
                   LEFT JOIN grades g ON g.assessment_id = a.id AND g.student_id = m.student_id
                  WHERE a.class_id = $1 AND a.subject_id = $2 AND g.id IS NULL) AS empty`, [classId, subjectId])).rows[0];
      need(s.a > 0, 'Belum ada kolom penilaian');
      need(s.empty === 0, `Masih ada ${s.empty} nilai kosong. Lengkapi dulu sebelum finalisasi.`);
      await q.query(
        'INSERT INTO grade_finalizations (school_id, class_id, subject_id, finalized_by) VALUES ($1, $2, $3, $4)',
        [ctx.schoolId, classId, subjectId, ctx.userId]);
    });
    await audit(ctx, 'grade.finalized', 'class', classId, { subjectId });
    return 'Nilai difinalkan dan dikunci';
  });
}

export async function unlockGrades(fd: FormData) {
  await runAction(fd, BASE, async () => {
    const { ctx, classId, subjectId } = await target(fd, 'grade:unlock');
    const reason = str(fd, 'reason').replace(/\s+/g, ' ');
    need(reason.length >= 5 && reason.length <= 300, 'Tulis alasan membuka kunci (5–300 karakter)');
    await withTenant(ctx.schoolId, async (q) => {
      await lockReports(q, classId);
      const rep = await q.query(`SELECT 1 FROM reports WHERE class_id = $1 AND status <> 'draft' LIMIT 1`, [classId]);
      need(rep.rowCount === 0, 'Rapor kelas ini sudah diajukan. Minta kepala sekolah mengembalikan rapor dulu.');
      const r = await q.query('DELETE FROM grade_finalizations WHERE class_id = $1 AND subject_id = $2', [classId, subjectId]);
      need(r.rowCount, 'Nilai ini belum final');
    });
    await audit(ctx, 'grade.unlock', 'class', classId, { subjectId, reason });
    return 'Kunci nilai dibuka. Guru dapat mengubah nilai lagi.';
  });
}
