'use server';

import type { PoolClient } from 'pg';
import { withTenant } from '@/lib/db';
import { audit, requireSchoolPermission } from '@/lib/rbac/guard';
import { need, onUnique, runAction, str, uuid, isUuid, UserError } from '@/lib/action-runner';
import type { AuthzContext } from '@/lib/rbac/types';
import { MAX_IMPORT_ROWS, readStudentSheet, type StudentRow } from '@/lib/excel';
import { nextClassName } from '@/lib/promotion';

const BASE = '/admin/data';
const perm = () => requireSchoolPermission('master_data:manage');

/** Satu siswa hanya boleh di satu kelas per tahun ajaran. */
async function placeStudent(q: PoolClient, classId: string, studentId: string) {
  const c = await q.query<{ academic_year_id: string; name: string }>('SELECT academic_year_id, name FROM classes WHERE id = $1', [classId]);
  need(c.rowCount, 'Kelas tidak ditemukan');
  const s = await q.query('SELECT 1 FROM students WHERE id = $1', [studentId]);
  need(s.rowCount, 'Siswa tidak ditemukan');
  const other = await q.query<{ name: string }>(
    `SELECT c.name FROM class_members m JOIN classes c ON c.id = m.class_id
      WHERE m.student_id = $1 AND c.academic_year_id = $2`, [studentId, c.rows[0].academic_year_id]);
  need(other.rowCount === 0, `Siswa sudah ada di kelas ${other.rows[0]?.name} pada tahun ajaran ini`);
  await q.query('INSERT INTO class_members (class_id, student_id) VALUES ($1, $2)', [classId, studentId]);
}

// ---------------- Tahun ajaran ----------------
export async function createYear(fd: FormData) {
  await runAction(fd, `${BASE}/tahun-ajaran`, async () => {
    const ctx = await perm();
    const label = str(fd, 'label');
    const semester = Number(str(fd, 'semester'));
    const m = /^(\d{4})\/(\d{4})$/.exec(label);
    need(m && Number(m[2]) === Number(m[1]) + 1, 'Tahun ajaran harus berbentuk 2026/2027');
    need(semester === 1 || semester === 2, 'Semester harus 1 atau 2');
    const id = await withTenant(ctx.schoolId, async (q) => {
      const hasActive = (await q.query('SELECT 1 FROM academic_years WHERE is_active')).rowCount! > 0;
      const active = fd.get('active') === 'on' || !hasActive; // tahun pertama otomatis aktif
      if (active) await q.query('UPDATE academic_years SET is_active = false WHERE is_active');
      try {
        const r = await q.query<{ id: string }>(
          'INSERT INTO academic_years (school_id, label, semester, is_active) VALUES ($1, $2, $3, $4) RETURNING id',
          [ctx.schoolId, label, semester, active]);
        return r.rows[0].id;
      } catch (e) { return onUnique(e, 'Tahun ajaran dan semester itu sudah ada'); }
    });
    await audit(ctx, 'master.year_created', 'academic_year', id, { label, semester });
    return `Tahun ajaran ${label} semester ${semester} ditambahkan`;
  });
}

export async function setActiveYear(fd: FormData) {
  await runAction(fd, `${BASE}/tahun-ajaran`, async () => {
    const ctx = await perm();
    const id = uuid(fd, 'yearId');
    const label = await withTenant(ctx.schoolId, async (q) => {
      const y = await q.query<{ label: string; semester: number }>('SELECT label, semester FROM academic_years WHERE id = $1', [id]);
      need(y.rowCount, 'Tahun ajaran tidak ditemukan');
      await q.query('UPDATE academic_years SET is_active = false WHERE is_active');
      await q.query('UPDATE academic_years SET is_active = true WHERE id = $1', [id]);
      return `${y.rows[0].label} semester ${y.rows[0].semester}`;
    });
    await audit(ctx, 'master.year_activated', 'academic_year', id, { label });
    return `${label} dijadikan aktif`;
  });
}

export async function deleteYear(fd: FormData) {
  await runAction(fd, `${BASE}/tahun-ajaran`, async () => {
    const ctx = await perm();
    const id = uuid(fd, 'yearId');
    await withTenant(ctx.schoolId, async (q) => {
      const used = await q.query('SELECT 1 FROM classes WHERE academic_year_id = $1 LIMIT 1', [id]);
      need(used.rowCount === 0, 'Tahun ajaran ini masih punya kelas. Hapus kelasnya dulu.');
      const r = await q.query('DELETE FROM academic_years WHERE id = $1', [id]);
      need(r.rowCount, 'Tahun ajaran tidak ditemukan');
    });
    await audit(ctx, 'master.year_deleted', 'academic_year', id);
    return 'Tahun ajaran dihapus';
  });
}

// ---------------- Mata pelajaran ----------------
/** Satu nama, atau banyak dipisah koma / baris baru ("Matematika, IPA, IPS"). */
const splitNames = (v: string) => [...new Set(v.split(/[\n,;]/).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean))];

export async function createSubject(fd: FormData) {
  await runAction(fd, `${BASE}/mapel`, async () => {
    const ctx = await perm();
    const names = splitNames(str(fd, 'name'));
    need(names.length > 0, 'Isi nama mapel');
    need(names.length <= 50, 'Maksimal 50 mapel sekaligus');
    need(names.every((n) => n.length >= 2 && n.length <= 80), 'Nama mapel 2–80 karakter');
    const added = await withTenant(ctx.schoolId, async (q) => (await q.query<{ name: string }>(
      `INSERT INTO subjects (school_id, name) SELECT $1, n FROM unnest($2::text[]) AS n
       ON CONFLICT (school_id, name) DO NOTHING RETURNING name`, [ctx.schoolId, names])).rows.map((r) => r.name));
    need(added.length > 0, names.length === 1 ? 'Mapel itu sudah ada' : 'Semua mapel itu sudah ada');
    await audit(ctx, 'master.subject_created', 'subject', undefined, { names: added });
    const skip = names.length - added.length;
    return `${added.length === 1 ? `Mapel ${added[0]}` : `${added.length} mapel`} ditambahkan${skip ? `, ${skip} sudah ada` : ''}`;
  });
}

export async function deleteSubject(fd: FormData) {
  await runAction(fd, `${BASE}/mapel`, async () => {
    const ctx = await perm();
    const id = uuid(fd, 'subjectId');
    await withTenant(ctx.schoolId, async (q) => {
      const a = await q.query('SELECT 1 FROM assessments WHERE subject_id = $1 LIMIT 1', [id]);
      need(a.rowCount === 0, 'Mapel ini sudah punya penilaian, tidak bisa dihapus.');
      const t = await q.query('SELECT 1 FROM teaching_assignments WHERE subject_id = $1 LIMIT 1', [id]);
      need(t.rowCount === 0, 'Mapel ini masih ditugaskan ke guru. Hapus penugasannya dulu.');
      const b = await q.query('SELECT 1 FROM bank_questions WHERE subject_id = $1 LIMIT 1', [id]);
      need(b.rowCount === 0, 'Mapel ini masih punya soal di bank soal, tidak bisa dihapus.');
      const r = await q.query('DELETE FROM subjects WHERE id = $1', [id]);
      need(r.rowCount, 'Mapel tidak ditemukan');
    });
    await audit(ctx, 'master.subject_deleted', 'subject', id);
    return 'Mapel dihapus';
  });
}

// ---------------- Ekstrakurikuler ----------------
export async function createEkskul(fd: FormData) {
  await runAction(fd, `${BASE}/ekskul`, async () => {
    const ctx = await perm();
    const names = splitNames(str(fd, 'name'));
    need(names.length > 0, 'Isi nama ekstrakurikuler');
    need(names.length <= 50, 'Maksimal 50 ekstrakurikuler sekaligus');
    need(names.every((n) => n.length >= 2 && n.length <= 80), 'Nama ekstrakurikuler 2–80 karakter');
    const added = await withTenant(ctx.schoolId, async (q) => (await q.query<{ name: string }>(
      `INSERT INTO extracurriculars (school_id, name) SELECT $1, n FROM unnest($2::text[]) AS n
       ON CONFLICT (school_id, name) DO NOTHING RETURNING name`, [ctx.schoolId, names])).rows.map((r) => r.name));
    need(added.length > 0, names.length === 1 ? 'Ekstrakurikuler itu sudah ada' : 'Semua ekstrakurikuler itu sudah ada');
    await audit(ctx, 'master.ekskul_created', 'extracurricular', undefined, { names: added });
    const skip = names.length - added.length;
    return `${added.length === 1 ? added[0] : `${added.length} ekstrakurikuler`} ditambahkan${skip ? `, ${skip} sudah ada` : ''}`;
  });
}

export async function deleteEkskul(fd: FormData) {
  await runAction(fd, `${BASE}/ekskul`, async () => {
    const ctx = await perm();
    const id = uuid(fd, 'ekskulId');
    await withTenant(ctx.schoolId, async (q) => {
      const m = await q.query('SELECT 1 FROM extracurricular_members WHERE extracurricular_id = $1 LIMIT 1', [id]);
      need(m.rowCount === 0, 'Ekstrakurikuler ini sudah punya anggota, tidak bisa dihapus.');
      const c = await q.query('SELECT 1 FROM extracurricular_coaches WHERE extracurricular_id = $1 LIMIT 1', [id]);
      need(c.rowCount === 0, 'Ekstrakurikuler ini masih punya pembina. Hapus pembinanya dulu di Pengguna & peran.');
      const r = await q.query('DELETE FROM extracurriculars WHERE id = $1', [id]);
      need(r.rowCount, 'Ekstrakurikuler tidak ditemukan');
    });
    await audit(ctx, 'master.ekskul_deleted', 'extracurricular', id);
    return 'Ekstrakurikuler dihapus';
  });
}

// ---------------- Kelas ----------------
export async function createClass(fd: FormData) {
  await runAction(fd, `${BASE}/kelas`, async () => {
    const ctx = await perm();
    const yearId = uuid(fd, 'yearId');
    const names = splitNames(str(fd, 'name'));
    const level = Number(str(fd, 'gradeLevel'));
    need(names.length > 0, 'Isi nama kelas');
    need(names.length <= 30, 'Maksimal 30 kelas sekaligus');
    need(names.every((n) => n.length <= 40), 'Nama kelas maksimal 40 karakter');
    need(Number.isInteger(level) && level >= 1 && level <= 12, 'Tingkat harus 1–12');
    const added = await withTenant(ctx.schoolId, async (q) => {
      need((await q.query('SELECT 1 FROM academic_years WHERE id = $1', [yearId])).rowCount, 'Tahun ajaran tidak ditemukan');
      return (await q.query<{ name: string }>(
        `INSERT INTO classes (school_id, academic_year_id, name, grade_level)
         SELECT $1, $2, n, $4 FROM unnest($3::text[]) AS n
         ON CONFLICT (academic_year_id, name) DO NOTHING RETURNING name`, [ctx.schoolId, yearId, names, level])).rows.map((r) => r.name);
    });
    need(added.length > 0, names.length === 1 ? 'Nama kelas itu sudah dipakai di tahun ajaran ini' : 'Semua nama kelas itu sudah dipakai');
    await audit(ctx, 'master.class_created', 'class', undefined, { names: added, level });
    const skip = names.length - added.length;
    return `${added.length === 1 ? `Kelas ${added[0]}` : `${added.length} kelas`} ditambahkan${skip ? `, ${skip} sudah ada` : ''}`;
  });
}

export async function deleteClass(fd: FormData) {
  await runAction(fd, `${BASE}/kelas`, async () => {
    const ctx = await perm();
    const id = uuid(fd, 'classId');
    await withTenant(ctx.schoolId, async (q) => {
      const m = await q.query('SELECT 1 FROM class_members WHERE class_id = $1 LIMIT 1', [id]);
      need(m.rowCount === 0, 'Kelas ini masih punya siswa. Keluarkan siswanya dulu.');
      const a = await q.query('SELECT 1 FROM assessments WHERE class_id = $1 LIMIT 1', [id]);
      need(a.rowCount === 0, 'Kelas ini sudah punya penilaian, tidak bisa dihapus.');
      const r = await q.query('DELETE FROM classes WHERE id = $1', [id]);
      need(r.rowCount, 'Kelas tidak ditemukan');
    });
    await audit(ctx, 'master.class_deleted', 'class', id);
    return 'Kelas dihapus';
  });
}

/** Memasukkan satu atau banyak siswa (checkbox studentId) ke kelas; yang sudah berkelas di tahun itu dilewati. */
export async function addMember(fd: FormData) {
  const rawClass = str(fd, 'classId');
  await runAction(fd, isUuid(rawClass) ? `${BASE}/kelas/${rawClass}` : `${BASE}/kelas`, async () => {
    const ctx = await perm();
    const classId = uuid(fd, 'classId');
    const ids = [...new Set(fd.getAll('studentId').map(String))];
    need(ids.length > 0, 'Centang minimal satu siswa');
    need(ids.length <= 200 && ids.every(isUuid), 'Data tidak valid');
    const placed = await withTenant(ctx.schoolId, async (q) => {
      need((await q.query('SELECT 1 FROM classes WHERE id = $1', [classId])).rowCount, 'Kelas tidak ditemukan');
      return (await q.query(
        `INSERT INTO class_members (class_id, student_id)
         SELECT $1, s.id FROM students s
          WHERE s.id = ANY($2::uuid[])
            AND NOT EXISTS (SELECT 1 FROM class_members m JOIN classes c ON c.id = m.class_id
                             WHERE m.student_id = s.id
                               AND c.academic_year_id = (SELECT academic_year_id FROM classes WHERE id = $1))
         ON CONFLICT DO NOTHING`, [classId, ids])).rowCount ?? 0;
    });
    need(placed > 0, 'Siswa yang dipilih sudah punya kelas di tahun ajaran ini');
    await audit(ctx, 'master.member_added', 'class', classId, { count: placed });
    const skip = ids.length - placed;
    return `${placed} siswa dimasukkan ke kelas${skip ? `, ${skip} dilewati karena sudah punya kelas` : ''}`;
  });
}

export async function removeMember(fd: FormData) {
  const rawClass = str(fd, 'classId');
  await runAction(fd, isUuid(rawClass) ? `${BASE}/kelas/${rawClass}` : `${BASE}/kelas`, async () => {
    const ctx = await perm();
    const classId = uuid(fd, 'classId');
    const studentId = uuid(fd, 'studentId');
    await withTenant(ctx.schoolId, async (q) => {
      const g = await q.query(
        `SELECT 1 FROM grades g JOIN assessments a ON a.id = g.assessment_id
          WHERE a.class_id = $1 AND g.student_id = $2 LIMIT 1`, [classId, studentId]);
      need(g.rowCount === 0, 'Siswa ini sudah punya nilai di kelas ini, tidak bisa dikeluarkan.');
      const r = await q.query(
        'DELETE FROM class_members WHERE class_id = $1 AND student_id = $2 AND class_id IN (SELECT id FROM classes)', [classId, studentId]);
      need(r.rowCount, 'Siswa bukan anggota kelas ini');
    });
    await audit(ctx, 'master.member_removed', 'class', classId, { studentId });
    return 'Siswa dikeluarkan dari kelas';
  });
}

// ---------------- Siswa ----------------
const NISN = /^\d{5,20}$/;

export async function createStudent(fd: FormData) {
  await runAction(fd, `${BASE}/siswa`, async () => {
    const ctx = await perm();
    const name = str(fd, 'fullName').replace(/\s+/g, ' ');
    const nisn = str(fd, 'nisn');
    const classId = str(fd, 'classId');
    need(name.length >= 2 && name.length <= 120, 'Nama 2–120 karakter');
    need(!nisn || NISN.test(nisn), 'NISN harus berupa angka (5–20 digit)');
    need(!classId || isUuid(classId), 'Kelas tidak valid');
    const id = await withTenant(ctx.schoolId, async (q) => {
      let sid: string;
      try {
        sid = (await q.query<{ id: string }>(
          'INSERT INTO students (school_id, full_name, nisn) VALUES ($1, $2, $3) RETURNING id',
          [ctx.schoolId, name, nisn || null])).rows[0].id;
      } catch (e) { return onUnique(e, 'NISN itu sudah terdaftar'); }
      if (classId) await placeStudent(q, classId, sid);
      return sid;
    });
    await audit(ctx, 'master.student_created', 'student', id, { name });
    return `Siswa ${name} ditambahkan`;
  });
}

/**
 * Inti impor (Excel & tempel). Semua baris divalidasi dulu; satu saja salah -> tidak ada yang disimpan.
 * NISN yang sudah terdaftar tidak dibuat ulang (tetap bisa dimasukkan ke kelas). Kelas dicocokkan dengan
 * nama kelas di tahun ajaran aktif; kolom kelas kosong memakai `fallbackClassId` (boleh kosong).
 */
async function importRows(ctx: AuthzContext, rows: StudentRow[], fallbackClassId: string): Promise<string> {
  need(rows.length > 0, 'Tidak ada baris siswa yang bisa dibaca');
  need(rows.length <= MAX_IMPORT_ROWS, `Maksimal ${MAX_IMPORT_ROWS} siswa per impor`);
  need(!fallbackClassId || isUuid(fallbackClassId), 'Kelas tidak valid');

  const bad: string[] = [];
  const clean = rows.map((r) => ({ ...r, name: r.name.replace(/\s+/g, ' ') }));
  for (const r of clean) {
    if (r.name.length < 2 || r.name.length > 120) bad.push(`baris ${r.line} (nama)`);
    else if (r.nisn && !NISN.test(r.nisn)) bad.push(`baris ${r.line} (NISN)`);
  }
  const fail = (what: string[], hint: string) =>
    new UserError(`${hint}: ${what.slice(0, 5).join(', ')}${what.length > 5 ? ` (+${what.length - 5} lagi)` : ''}. Tidak ada data yang disimpan.`);
  if (bad.length) throw fail(bad, 'Data salah di');

  const res = await withTenant(ctx.schoolId, async (q) => {
    const classes = new Map((await q.query<{ id: string; name: string }>(
      `SELECT c.id, c.name FROM classes c JOIN academic_years y ON y.id = c.academic_year_id WHERE y.is_active`))
      .rows.map((c) => [c.name.toLowerCase(), c.id]));
    if (fallbackClassId) need([...classes.values()].includes(fallbackClassId), 'Kelas tidak ditemukan di tahun ajaran aktif');
    const unknown = clean.filter((r) => r.kelas && !classes.has(r.kelas.toLowerCase()));
    if (unknown.length) throw fail(unknown.map((r) => `baris ${r.line} ("${r.kelas}")`), 'Kelas tidak ada di tahun ajaran aktif');

    // Id dibuat di CTE agar tiap baris bisa dipetakan ke siswanya (baru atau lama via NISN).
    const map = (await q.query<{ i: string; id: string | null; added: boolean }>(
      `WITH src AS (
         SELECT gen_random_uuid() AS id, t.n, NULLIF(t.x, '') AS x, t.i
           FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(n, x, i)),
       ins AS (
         INSERT INTO students (id, school_id, full_name, nisn) SELECT id, $1, n, x FROM src
         ON CONFLICT (school_id, nisn) DO NOTHING RETURNING id)
       SELECT src.i::text AS i, COALESCE(ins.id, old.id) AS id, ins.id IS NOT NULL AS added
         FROM src LEFT JOIN ins ON ins.id = src.id
         LEFT JOIN students old ON old.school_id = $1 AND old.nisn = src.x`,
      [ctx.schoolId, clean.map((r) => r.name), clean.map((r) => r.nisn)])).rows;

    const pairs = map.flatMap((m) => {
      const r = clean[Number(m.i) - 1];
      const cls = r.kelas ? classes.get(r.kelas.toLowerCase())! : fallbackClassId;
      return m.id && cls ? [[cls, m.id] as const] : [];
    });
    const placed = pairs.length ? (await q.query(
      `INSERT INTO class_members (class_id, student_id)
       SELECT DISTINCT ON (t.s) t.c, t.s FROM unnest($1::uuid[], $2::uuid[]) AS t(c, s)
        WHERE NOT EXISTS (SELECT 1 FROM class_members m JOIN classes c1 ON c1.id = m.class_id
                            JOIN classes c2 ON c2.id = t.c
                           WHERE m.student_id = t.s AND c1.academic_year_id = c2.academic_year_id)
        ORDER BY t.s
       ON CONFLICT DO NOTHING`, [pairs.map((p) => p[0]), pairs.map((p) => p[1])])).rowCount ?? 0 : 0;
    return { added: map.filter((m) => m.added).length, total: clean.length, wanted: pairs.length, placed };
  });

  await audit(ctx, 'master.students_imported', 'student', undefined, { added: res.added, total: res.total, placed: res.placed });
  const old = res.total - res.added;
  return `${res.added} siswa baru ditambahkan${old ? `, ${old} sudah terdaftar (NISN sama)` : ''}`
    + (res.wanted ? `; ${res.placed} dimasukkan ke kelas${res.wanted - res.placed ? `, ${res.wanted - res.placed} sudah punya kelas` : ''}` : '');
}

/** Unggah Excel (.xlsx) dari template. */
export async function importStudentsExcel(fd: FormData) {
  await runAction(fd, `${BASE}/siswa`, async () => {
    const ctx = await perm();
    const file = fd.get('file');
    need(file instanceof File && file.size > 0, 'Pilih file Excel dulu');
    const f = file as File;
    need(/\.xlsx$/i.test(f.name), 'File harus berformat .xlsx. Buka file di Excel lalu "Simpan sebagai" Excel Workbook (.xlsx).');
    need(f.size <= 900 * 1024, 'Ukuran file maksimal 900 KB');
    let rows: StudentRow[];
    try { rows = await readStudentSheet(await f.arrayBuffer()); }
    catch { throw new UserError('File tidak bisa dibaca. Gunakan template Excel dari halaman ini.'); }
    return importRows(ctx, rows, str(fd, 'classId'));
  });
}

/** Tempel dari spreadsheet: "Nama", "Nama, NISN", atau "Nama, NISN, Kelas" per baris (koma, titik koma, atau tab). */
export async function importStudents(fd: FormData) {
  await runAction(fd, `${BASE}/siswa`, async () => {
    const ctx = await perm();
    const rows: StudentRow[] = [];
    String(fd.get('csv') ?? '').split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const [name = '', nisn = '', kelas = ''] = line.split(/[;,\t]/).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (rows.length === 0 && /^nama/i.test(name)) return; // baris judul
      rows.push({ line: i + 1, name, nisn, kelas });
    });
    return importRows(ctx, rows, str(fd, 'classId'));
  });
}

export async function deleteStudent(fd: FormData) {
  await runAction(fd, `${BASE}/siswa`, async () => {
    const ctx = await perm();
    const id = uuid(fd, 'studentId');
    await withTenant(ctx.schoolId, async (q) => {
      const g = await q.query('SELECT 1 FROM grades WHERE student_id = $1 LIMIT 1', [id]);
      need(g.rowCount === 0, 'Siswa ini sudah punya nilai, tidak bisa dihapus.');
      const r = await q.query('DELETE FROM students WHERE id = $1', [id]);
      need(r.rowCount, 'Siswa tidak ditemukan');
    });
    await audit(ctx, 'master.student_deleted', 'student', id);
    return 'Siswa dihapus';
  });
}

// ---------------- Kenaikan kelas ----------------
/** Pindahkan anggota kelas tahun asal ke kelas tahun tujuan. Siswa yang sudah punya kelas di tujuan dilewati, jadi aman diulang. */
export async function promoteClasses(fd: FormData) {
  await runAction(fd, `${BASE}/kenaikan`, async () => {
    const ctx = await perm();
    const fromId = uuid(fd, 'from');
    const toId = uuid(fd, 'to');
    need(fromId !== toId, 'Tahun asal dan tujuan harus berbeda');
    const srcIds = [...new Set(fd.getAll('src').map(String))];
    const stay = [...new Set(fd.getAll('stay').map(String))];
    need(srcIds.length <= 300 && srcIds.every(isUuid) && stay.length <= 5000 && stay.every(isUuid), 'Data tidak valid');
    const r = await withTenant(ctx.schoolId, async (q) => {
      const years = (await q.query<{ label: string }>('SELECT label FROM academic_years WHERE id = ANY($1::uuid[])', [[fromId, toId]])).rows;
      need(years.length === 2, 'Tahun ajaran tidak ditemukan');
      const step = years[0].label === years[1].label ? 0 : 1; // tahun yang sama = pindah semester
      const classes = (await q.query<{ id: string; name: string; grade_level: number }>(
        'SELECT id, name, grade_level FROM classes WHERE academic_year_id = $1 AND id = ANY($2::uuid[]) ORDER BY grade_level, name',
        [fromId, srcIds])).rows;
      const targets = (await q.query<{ id: string; name: string }>('SELECT id, name FROM classes WHERE academic_year_id = $1', [toId])).rows;
      const src: string[] = [], dst: string[] = [];
      let created = 0;
      for (const c of classes) {
        const v = str(fd, `dst_${c.id}`);
        if (!v) continue; // lulus / tidak dipindah
        let to = targets.find((t) => t.id === v)?.id;
        if (v === 'new') {
          const name = nextClassName(c.name, c.grade_level, step);
          need(name, `Nama kelas tujuan untuk ${c.name} tidak bisa ditebak. Buat kelasnya dulu di halaman Kelas.`);
          to = targets.find((t) => t.name.toLowerCase() === name!.toLowerCase())?.id;
          if (!to) {
            to = (await q.query<{ id: string }>(
              `INSERT INTO classes (school_id, academic_year_id, name, grade_level) VALUES ($1, $2, $3, $4) RETURNING id`,
              [ctx.schoolId, toId, name, c.grade_level + step])).rows[0].id;
            targets.push({ id: to, name: name! });
            created++;
          }
        }
        need(to, `Kelas tujuan untuk ${c.name} tidak valid. Muat ulang halaman.`);
        src.push(c.id);
        dst.push(to!);
      }
      need(src.length > 0, 'Pilih kelas tujuan untuk minimal satu kelas');
      const moved = (await q.query(
        `INSERT INTO class_members (class_id, student_id)
         SELECT DISTINCT ON (m.student_id) t.dst, m.student_id
           FROM unnest($1::uuid[], $2::uuid[]) AS t(src, dst)
           JOIN class_members m ON m.class_id = t.src
          WHERE m.student_id <> ALL($3::uuid[])
            AND NOT EXISTS (SELECT 1 FROM class_members x JOIN classes c ON c.id = x.class_id
                             WHERE x.student_id = m.student_id AND c.academic_year_id = $4)
          ORDER BY m.student_id
         ON CONFLICT DO NOTHING`, [src, dst, stay, toId])).rowCount ?? 0;
      return { moved, created, classes: src.length };
    });
    await audit(ctx, 'master.classes_promoted', 'academic_year', toId, { from: fromId, ...r, stay: stay.length });
    return `${r.moved} siswa dari ${r.classes} kelas dipindahkan${r.created ? `, ${r.created} kelas baru dibuat` : ''}` +
      `${stay.length ? `, ${stay.length} siswa tinggal kelas belum ditempatkan` : ''}`;
  });
}
