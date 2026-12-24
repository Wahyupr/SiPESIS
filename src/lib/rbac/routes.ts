import type { IconName } from '@/components/icon';
import type { Permission } from './types';

/** Satu sumber kebenaran menu. Halaman tetap wajib memanggil guardPage sendiri. */
export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  permission?: Permission; // tanpa permission = semua user login
  group: 'Penilaian' | 'Kelas' | 'Administrasi';
}

export const NAV: NavItem[] = [
  { href: '/', icon: 'home', label: 'Beranda', group: 'Penilaian' },
  { href: '/penilaian', icon: 'edit', label: 'Input nilai', permission: 'grade:read', group: 'Penilaian' },
  { href: '/rapor', icon: 'report', label: 'Rapor', permission: 'report:read', group: 'Penilaian' },
  { href: '/kuis', icon: 'quiz', label: 'Kuis kelas', permission: 'quiz:manage', group: 'Kelas' },
  { href: '/bank-soal', icon: 'book', label: 'Bank soal', permission: 'quiz:manage', group: 'Kelas' },
  { href: '/ekskul', icon: 'star', label: 'Ekstrakurikuler', permission: 'extracurricular:write', group: 'Kelas' },
  { href: '/admin/data', icon: 'data', label: 'Data master', permission: 'master_data:manage', group: 'Administrasi' },
  { href: '/admin/pengguna', icon: 'users', label: 'Pengguna & peran', permission: 'role:manage', group: 'Administrasi' },
  { href: '/admin/audit', icon: 'history', label: 'Audit trail', permission: 'audit:read', group: 'Administrasi' },
];
