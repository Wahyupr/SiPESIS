import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, listFilter, navFor } from './policy.ts';
import type { AuthzContext, Grant } from './types.ts';

const S = 'school-1';

function ctx(grants: Grant[], over: Partial<AuthzContext> = {}): AuthzContext {
  return {
    userId: 'u1', schoolId: S, isPlatformAdmin: false, mfaVerified: true, authzVersion: 1,
    grants, roles: [],
    assignments: {
      teaching: ['VIIIB:MTK'], homeroomClassIds: ['VIIIB'], extracurricularIds: ['pramuka'],
      childStudentIds: ['anak-1'], ownStudentId: 'siswa-1',
    },
    ...over,
  };
}

test('guru mapel: hanya kelas+mapel yang diampu', () => {
  const c = ctx([{ permission: 'grade:write', scope: 'assigned_teaching' }]);
  assert.equal(can(c, 'grade:write', { schoolId: S, classId: 'VIIIB', subjectId: 'MTK' }), true);
  assert.equal(can(c, 'grade:write', { schoolId: S, classId: 'VIIIB', subjectId: 'IPA' }), false); // mapel lain
  assert.equal(can(c, 'grade:write', { schoolId: S, classId: 'VIIIC', subjectId: 'MTK' }), false); // kelas lain
  assert.equal(can(c, 'grade:write', { schoolId: S, classId: 'VIIIB' }), false);                    // tanpa mapel
});

test('wali kelas: baca semua mapel di kelas perwalian saja', () => {
  const c = ctx([{ permission: 'grade:read', scope: 'assigned_homeroom' }]);
  assert.equal(can(c, 'grade:read', { schoolId: S, classId: 'VIIIB', subjectId: 'IPA' }), true);
  assert.equal(can(c, 'grade:read', { schoolId: S, classId: 'IXA' }), false);
  assert.equal(can(c, 'grade:write', { schoolId: S, classId: 'VIIIB', subjectId: 'IPA' }), false);
});

test('orang tua hanya anaknya; siswa hanya dirinya', () => {
  const ortu = ctx([{ permission: 'report:read', scope: 'child' }]);
  assert.equal(can(ortu, 'report:read', { schoolId: S, studentId: 'anak-1' }), true);
  assert.equal(can(ortu, 'report:read', { schoolId: S, studentId: 'anak-2' }), false);
  const siswa = ctx([{ permission: 'report:read', scope: 'own' }]);
  assert.equal(can(siswa, 'report:read', { schoolId: S, studentId: 'siswa-1' }), true);
  assert.equal(can(siswa, 'report:read', { schoolId: S, studentId: 'siswa-2' }), false);
});

test('multi-role: cukup satu scope yang lolos', () => {
  const c = ctx([
    { permission: 'grade:read', scope: 'assigned_teaching' },
    { permission: 'grade:read', scope: 'assigned_homeroom' },
  ]);
  assert.equal(can(c, 'grade:read', { schoolId: S, classId: 'VIIIB', subjectId: 'IPA' }), true); // via wali kelas
});

test('lintas sekolah selalu ditolak, bahkan scope all', () => {
  const c = ctx([{ permission: 'grade:read', scope: 'all' }]);
  assert.equal(can(c, 'grade:read', { schoolId: 'school-2' }), false);
});

test('role wajib MFA: semua akses ditolak sebelum MFA', () => {
  const c = ctx([{ permission: 'grade:read', scope: 'all' }], {
    mfaVerified: false, roles: [{ key: 'operator', requiresMfa: true }],
  });
  assert.equal(can(c, 'grade:read', { schoolId: S }), false);
  assert.deepEqual(listFilter(c, 'grade:read'), { kind: 'none' });
});

test('tanpa hak -> ditolak; listFilter membatasi', () => {
  assert.equal(can(ctx([]), 'grade:read'), false);
  const c = ctx([{ permission: 'grade:read', scope: 'assigned_teaching' }]);
  assert.deepEqual(listFilter(c, 'grade:read'), {
    kind: 'restricted', teaching: ['VIIIB:MTK'], classIds: [], extracurricularIds: [], studentIds: [],
  });
  assert.deepEqual(listFilter(ctx([{ permission: 'grade:read', scope: 'all' }]), 'grade:read'), { kind: 'all' });
});

test('menu nilai: guru mengisi, operator meninjau, siswa tidak melihatnya', () => {
  const nav = [{ href: '/penilaian', label: 'Input nilai', icon: 'edit', permission: 'grade:read', group: 'Penilaian' }] as const;
  const labels = (g: Grant[]) => navFor(ctx(g), [...nav]).map((n) => n.label);
  assert.deepEqual(labels([{ permission: 'grade:read', scope: 'assigned_teaching' }, { permission: 'grade:write', scope: 'assigned_teaching' }]), ['Input nilai']);
  assert.deepEqual(labels([{ permission: 'grade:read', scope: 'all' }]), ['Nilai siswa']);
  assert.deepEqual(labels([{ permission: 'grade:read', scope: 'own' }]), []);
  assert.deepEqual(labels([]), []);
});
