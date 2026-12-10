import type { Permission } from './types';

/** Satu sumber kebenaran menu. Halaman tetap wajib memanggil guardPage sendiri. */
export interface NavItem {
  href: string;
  label: string;
  permission?: Permission; // tanpa permission = semua user login
  group: 'Penilaian' | 'Kelas' | 'Administrasi';
}

export const NAV: NavItem[] = [
  { href: '/', label: 'Beranda', group: 'Penilaian' },
  { href: '/penilaian', label: 'Input nilai', permission: 'grade:read', group: 'Penilaian' },
  { href: '/rapor', label: 'Rapor', permission: 'report:read', group: 'Penilaian' },
  { href: '/kuis', label: 'Kuis kelas', permission: 'quiz:manage', group: 'Kelas' },
  { href: '/bank-soal', label: 'Bank soal', permission: 'quiz:manage', group: 'Kelas' },
  { href: '/ekskul', label: 'Ekstrakurikuler', permission: 'extracurricular:write', group: 'Kelas' },
  { href: '/admin/data', label: 'Data master', permission: 'master_data:manage', group: 'Administrasi' },
  { href: '/admin/pengguna', label: 'Pengguna & peran', permission: 'role:manage', group: 'Administrasi' },
  { href: '/admin/audit', label: 'Audit trail', permission: 'audit:read', group: 'Administrasi' },
];
