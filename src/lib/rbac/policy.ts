import type { NavItem } from './routes';
import type { AuthzContext, Permission, ResourceRef, Scope } from './types';

/**
 * Fungsi murni (tanpa I/O) -> mudah diuji.
 * Aturan:
 *  1. Sekolah pada resource harus sama dengan sekolah di konteks (isolasi tenant).
 *  2. Bila user memegang role yang requiresMfa dan MFA belum diverifikasi, SEMUA akses ditolak
 *     sampai MFA selesai (sengaja ketat: tidak ada "setengah login" untuk akun berhak tinggi).
 *  3. Hak = gabungan semua grant; cukup SATU scope yang lolos.
 *  4. Tanpa resource -> hanya cek "punya permission ini sama sekali" (untuk menu/tombol).
 */
export function can(
  ctx: AuthzContext,
  permission: Permission,
  resource?: ResourceRef,
): boolean {
  if (resource && resource.schoolId !== ctx.schoolId) return false;
  if (mfaRequired(ctx)) return false;

  const grants = ctx.grants.filter((g) => g.permission === permission);
  if (grants.length === 0) return false;
  if (!resource) return true;

  return grants.some((g) => scopeAllows(ctx, g.scope, resource));
}

function scopeAllows(ctx: AuthzContext, scope: Scope, r: ResourceRef): boolean {
  const a = ctx.assignments;
  switch (scope) {
    case 'all':
      return true;

    case 'assigned_teaching':
      // butuh kelas DAN mapel; tanpa mapel ditolak agar tidak bocor lintas mapel
      return !!r.classId && !!r.subjectId && a.teaching.includes(`${r.classId}:${r.subjectId}`);

    case 'assigned_homeroom':
      return !!r.classId && a.homeroomClassIds.includes(r.classId);

    case 'assigned_extracurricular':
      return !!r.extracurricularId && a.extracurricularIds.includes(r.extracurricularId);

    case 'own':
      return !!r.studentId && r.studentId === a.ownStudentId;

    case 'child':
      return !!r.studentId && a.childStudentIds.includes(r.studentId);
  }
}

/**
 * Pembatas query: untuk daftar (mis. "kelas yang boleh saya lihat") kembalikan
 * filter yang dipakai di WHERE, bukan mengecek satu per satu.
 */
export type ListFilter =
  | { kind: 'all' }
  | { kind: 'none' }
  | {
      kind: 'restricted';
      teaching: string[];        // "classId:subjectId"
      classIds: string[];        // kelas perwalian
      extracurricularIds: string[];
      studentIds: string[];      // diri sendiri + anak
    };

export function listFilter(ctx: AuthzContext, permission: Permission): ListFilter {
  if (mfaRequired(ctx)) return { kind: 'none' };
  const grants = ctx.grants.filter((g) => g.permission === permission);
  if (grants.length === 0) return { kind: 'none' };
  if (grants.some((g) => g.scope === 'all')) return { kind: 'all' };

  const has = (s: Scope) => grants.some((g) => g.scope === s);
  const a = ctx.assignments;
  return {
    kind: 'restricted',
    teaching: has('assigned_teaching') ? a.teaching : [],
    classIds: has('assigned_homeroom') ? a.homeroomClassIds : [],
    extracurricularIds: has('assigned_extracurricular') ? a.extracurricularIds : [],
    studentIds: [
      ...(has('own') && a.ownStudentId ? [a.ownStudentId] : []),
      ...(has('child') ? a.childStudentIds : []),
    ],
  };
}

/** Menu sesuai hak. Siswa dan orang tua membaca nilainya lewat rapor: daftar kelas-mapel selalu kosong bagi mereka. */
export function navFor(ctx: AuthzContext, items: NavItem[]): NavItem[] {
  const staff = ctx.grants.some((g) => g.permission === 'grade:read' && g.scope !== 'own' && g.scope !== 'child');
  return items
    .filter((n) => (!n.permission || can(ctx, n.permission)) && (n.permission !== 'grade:read' || staff))
    .map((n) => (n.permission === 'grade:read' && !can(ctx, 'grade:write') ? { ...n, label: 'Nilai siswa' } : n));
}

/** Role mana yang mewajibkan MFA tetapi belum terpenuhi (untuk memaksa halaman MFA). */
export function mfaRequired(ctx: AuthzContext): boolean {
  return !ctx.mfaVerified && ctx.roles.some((r) => r.requiresMfa);
}
