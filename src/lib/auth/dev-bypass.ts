import 'server-only';

/**
 * Bypass login KHUSUS PENGEMBANGAN, untuk melihat tampilan setelah login.
 * Aktif hanya bila NODE_ENV != production DAN DEV_AUTH_BYPASS=1. Di produksi selalu mati.
 */
export function devBypassEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.DEV_AUTH_BYPASS === '1';
}

export const DEV_COOKIE = 'dev_as';

export const DEMO_ACCOUNTS = [
  { email: 'operator@demo.id', label: 'Operator Sekolah' },
  { email: 'waka@demo.id', label: 'Waka Kurikulum' },
  { email: 'kepsek@demo.id', label: 'Kepala Madrasah' },
  { email: 'guru@demo.id', label: 'Guru Mapel (Matematika)' },
  { email: 'wali@demo.id', label: 'Wali Kelas VIII B + Guru IPA' },
  { email: 'bk@demo.id', label: 'Guru BK' },
  { email: 'pembina@demo.id', label: 'Pembina Ekskul' },
  { email: 'siswa@demo.id', label: 'Siswa (Citra, VIII B)' },
  { email: 'ortu@demo.id', label: 'Orang Tua' },
] as const;

export const isDemoEmail = (e: string | undefined): e is string =>
  !!e && DEMO_ACCOUNTS.some((a) => a.email === e);
