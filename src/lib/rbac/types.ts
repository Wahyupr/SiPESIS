export const PERMISSIONS = [
  'master_data:manage', 'user:manage', 'role:manage',
  'assessment_plan:read', 'assessment_plan:write', 'assessment_policy:manage',
  'grade:read', 'grade:write', 'grade:finalize', 'grade:unlock',
  'remedial:manage', 'attendance:write', 'homeroom_note:write',
  'extracurricular:write', 'kokurikuler:write', 'behavior_note:write',
  'report:read', 'report:submit', 'report:approve', 'report:export',
  'dashboard:progress', 'analytics:read', 'notification:send', 'audit:read',
  'quiz:manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export type Scope =
  | 'all'
  | 'assigned_teaching'
  | 'assigned_homeroom'
  | 'assigned_extracurricular'
  | 'own'
  | 'child';

export interface Grant {
  permission: Permission;
  scope: Scope;
}

/** Penugasan yang dimuat dari DB untuk user + sekolah aktif. */
export interface Assignments {
  teaching: string[];        // "classId:subjectId"
  homeroomClassIds: string[];
  extracurricularIds: string[];
  childStudentIds: string[]; // dari guardianships
  ownStudentId: string | null;
}

/** Konteks otorisasi seorang user di satu sekolah. Disimpan di Redis. */
export interface AuthzContext {
  userId: string;
  schoolId: string;
  isPlatformAdmin: boolean;
  mfaVerified: boolean;
  authzVersion: number;
  grants: Grant[];
  roles: { key: string; requiresMfa: boolean }[];
  assignments: Assignments;
}

/** Data yang sedang diakses. Isi hanya field yang relevan. */
export interface ResourceRef {
  schoolId: string;
  classId?: string;
  subjectId?: string;
  studentId?: string;
  extracurricularId?: string;
}
