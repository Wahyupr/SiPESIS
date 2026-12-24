// Kalimat aktivitas untuk dasbor (tanpa I/O): "<nama> <kalimat>".

export const ACTION_LABEL: Record<string, string> = {
  'auth.login': 'masuk ke aplikasi',
  'auth.mfa_verified': 'lolos verifikasi dua langkah',
  'auth.password_changed': 'mengganti kata sandinya sendiri',
  'authz.denied': 'mencoba membuka halaman tanpa izin',
  'bank_soal.ai_generated': 'membuat soal dengan AI',
  'ekskul.graded': 'mengisi nilai ekskul',
  'ekskul.member_removed': 'mengeluarkan anggota ekskul',
  'ekskul.members_added': 'menambah anggota ekskul',
  'grade.assessment_created': 'menambah penilaian',
  'grade.assessment_deleted': 'menghapus penilaian',
  'grade.assessment_updated': 'mengubah penilaian',
  'grade.finalized': 'memfinalkan nilai',
  'grade.remedial_saved': 'mengisi nilai remedial',
  'grade.saved': 'menyimpan nilai',
  'grade.unlock': 'membuka kunci nilai',
  'master.class_created': 'menambah kelas',
  'master.class_deleted': 'menghapus kelas',
  'master.class_updated': 'mengubah data kelas',
  'master.classes_promoted': 'memproses kenaikan kelas',
  'master.ekskul_created': 'menambah ekskul',
  'master.ekskul_deleted': 'menghapus ekskul',
  'master.member_added': 'memasukkan siswa ke kelas',
  'master.member_removed': 'mengeluarkan siswa dari kelas',
  'master.student_created': 'menambah siswa',
  'master.student_deleted': 'menghapus siswa',
  'master.student_updated': 'mengubah data siswa',
  'master.students_imported': 'mengimpor data siswa',
  'master.subject_created': 'menambah mapel',
  'master.subject_deleted': 'menghapus mapel',
  'master.subject_updated': 'mengubah nama mapel',
  'master.year_activated': 'mengaktifkan tahun ajaran',
  'master.year_created': 'menambah tahun ajaran',
  'master.year_deleted': 'menghapus tahun ajaran',
  'rbac.coach_assigned': 'menugaskan pembina ekskul',
  'rbac.coach_removed': 'mencabut pembina ekskul',
  'rbac.homeroom_set': 'menetapkan wali kelas',
  'rbac.role_granted': 'memberi peran pengguna',
  'rbac.role_revoked': 'mencabut peran pengguna',
  'rbac.teaching_assigned': 'menugaskan guru mengajar',
  'rbac.teaching_removed': 'mencabut penugasan guru',
  'rbac.user_created': 'membuat akun pengguna',
  'report.approved': 'menyetujui rapor',
  'report.extras_saved': 'mengisi kehadiran dan catatan rapor',
  'report.published': 'menerbitkan rapor',
  'report.returned': 'mengembalikan rapor',
  'report.submitted': 'mengajukan rapor',
  'student.account_linked': 'menghubungkan akun siswa atau orang tua',
  'student.account_unlinked': 'melepas akun dari siswa',
  'student.consent_recorded': 'mencatat persetujuan orang tua',
  'user.activated': 'mengaktifkan akun pengguna',
  'user.deactivated': 'menonaktifkan akun pengguna',
  'user.mfa_reset': 'mereset MFA pengguna',
  'user.password_reset': 'mereset kata sandi pengguna',
};

const rtf = new Intl.RelativeTimeFormat('id-ID', { numeric: 'auto' });

/** "5 menit yang lalu", "kemarin", "2 bulan yang lalu". */
export function ago(at: Date, now = new Date()): string {
  const min = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (min < 1) return 'baru saja';
  if (min < 60) return rtf.format(-min, 'minute');
  if (min < 1440) return rtf.format(-Math.floor(min / 60), 'hour');
  const day = Math.floor(min / 1440);
  return day < 30 ? rtf.format(-day, 'day') : rtf.format(-Math.floor(day / 30), 'month');
}

/** Persen bulat ke bawah: 100% hanya bila benar-benar selesai. */
export const percent = (part: number, total: number) => (total > 0 ? Math.floor((part / total) * 100) : 0);
