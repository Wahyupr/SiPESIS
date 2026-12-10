-- 002_rbac_seed.sql
-- Role sistem + permission + pemetaan scope. Idempotent (aman dijalankan ulang).

BEGIN;

-- ---------- Permission ----------
INSERT INTO permissions (key, resource, action, description) VALUES
  ('master_data:manage',      'master_data',     'manage',   'Kelola tahun ajaran, rombel, mapel, siswa, impor Dapodik/EMIS'),
  ('user:manage',             'user',            'manage',   'Kelola akun pengguna sekolah'),
  ('role:manage',             'role',            'manage',   'Beri/cabut role dan atur penugasan'),
  ('assessment_plan:read',    'assessment_plan', 'read',     'Lihat TP, bobot, KKTP'),
  ('assessment_plan:write',   'assessment_plan', 'write',    'Ubah TP dan rencana asesmen mapel'),
  ('assessment_policy:manage','assessment_policy','manage',  'Atur bobot, KKTP, aturan remedial tingkat sekolah'),
  ('grade:read',              'grade',           'read',     'Lihat nilai'),
  ('grade:write',             'grade',           'write',    'Input/ubah nilai (sebelum final)'),
  ('grade:finalize',          'grade',           'finalize', 'Finalkan nilai mapel'),
  ('grade:unlock',            'grade',           'unlock',   'Buka kunci nilai yang sudah final'),
  ('remedial:manage',         'remedial',        'manage',   'Kelola remedial dan pengayaan'),
  ('attendance:write',        'attendance',      'write',    'Input kehadiran'),
  ('homeroom_note:write',     'homeroom_note',   'write',    'Catatan wali kelas'),
  ('extracurricular:write',   'extracurricular', 'write',    'Nilai/predikat ekstrakurikuler'),
  ('kokurikuler:write',       'kokurikuler',     'write',    'Penilaian kokurikuler'),
  ('behavior_note:write',     'behavior_note',   'write',    'Catatan perilaku/BK'),
  ('report:read',             'report',          'read',     'Lihat rapor'),
  ('report:submit',           'report',          'submit',   'Ajukan rapor ke kepala sekolah'),
  ('report:approve',          'report',          'approve',  'Setujui/tolak rapor'),
  ('report:export',           'report',          'export',   'Cetak PDF dan ekspor e-Rapor/RDM'),
  ('dashboard:progress',      'dashboard',       'progress', 'Dashboard progres input nilai'),
  ('analytics:read',          'analytics',       'read',     'Analitik capaian belajar'),
  ('notification:send',       'notification',    'send',     'Kirim pengingat ke guru / notifikasi orang tua'),
  ('audit:read',              'audit',           'read',     'Lihat audit trail'),
  ('quiz:manage',             'quiz',            'manage',   'Buat kuis, pandu kuis langsung di kelas, dan kelola bank soal')
ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description;

-- ---------- Role sistem ----------
INSERT INTO roles (school_id, key, name, description, is_system, requires_mfa) VALUES
  (NULL, 'operator',         'Operator Sekolah',     'Master data, akun, sinkronisasi, ekspor',          true, true),
  (NULL, 'waka_kurikulum',   'Waka Kurikulum',       'Kebijakan penilaian dan pemantauan progres',       true, true),
  (NULL, 'kepala_sekolah',   'Kepala Sekolah/Madrasah','Persetujuan rapor dan pemantauan',               true, true),
  (NULL, 'guru_mapel',       'Guru Mapel',           'Penilaian mapel yang diampu',                      true, false),
  (NULL, 'wali_kelas',       'Wali Kelas',           'Rekap dan rapor kelas perwalian',                  true, false),
  (NULL, 'guru_bk',          'Guru BK',              'Catatan perilaku dan karakter',                    true, false),
  (NULL, 'pembina_ekskul',   'Pembina Ekstrakurikuler','Penilaian ekskul binaan',                        true, false),
  (NULL, 'siswa',            'Siswa',                'Melihat data diri',                                true, false),
  (NULL, 'orang_tua',        'Orang Tua/Wali',       'Memantau perkembangan anak',                       true, false)
ON CONFLICT (school_id, key) DO NOTHING;

-- ---------- Pemetaan role -> permission : scope ----------
-- (role, permission, scope)
CREATE TEMP TABLE _map (role_key text, perm text, scope permission_scope) ON COMMIT DROP;
INSERT INTO _map VALUES
  -- Operator
  ('operator','master_data:manage','all'), ('operator','user:manage','all'), ('operator','role:manage','all'),
  ('operator','assessment_plan:read','all'), ('operator','grade:read','all'),
  ('operator','report:read','all'), ('operator','report:export','all'), ('operator','audit:read','all'),
  -- Waka kurikulum
  ('waka_kurikulum','assessment_plan:read','all'), ('waka_kurikulum','assessment_plan:write','all'),
  ('waka_kurikulum','assessment_policy:manage','all'),
  ('waka_kurikulum','grade:read','all'), ('waka_kurikulum','grade:unlock','all'),
  ('waka_kurikulum','report:read','all'), ('waka_kurikulum','dashboard:progress','all'),
  ('waka_kurikulum','analytics:read','all'), ('waka_kurikulum','notification:send','all'),
  ('waka_kurikulum','audit:read','all'),
  -- Kepala sekolah
  ('kepala_sekolah','grade:read','all'), ('kepala_sekolah','report:read','all'),
  ('kepala_sekolah','report:approve','all'), ('kepala_sekolah','report:export','all'),
  ('kepala_sekolah','dashboard:progress','all'), ('kepala_sekolah','analytics:read','all'),
  ('kepala_sekolah','audit:read','all'),
  -- Guru mapel (hanya kelas+mapel yang diampu)
  ('guru_mapel','assessment_plan:read','assigned_teaching'), ('guru_mapel','assessment_plan:write','assigned_teaching'),
  ('guru_mapel','grade:read','assigned_teaching'), ('guru_mapel','grade:write','assigned_teaching'),
  ('guru_mapel','grade:finalize','assigned_teaching'), ('guru_mapel','remedial:manage','assigned_teaching'),
  ('guru_mapel','analytics:read','assigned_teaching'), ('guru_mapel','quiz:manage','all'),
  -- Wali kelas (hanya kelas perwalian; baca semua mapel di kelas itu)
  ('wali_kelas','grade:read','assigned_homeroom'), ('wali_kelas','attendance:write','assigned_homeroom'),
  ('wali_kelas','homeroom_note:write','assigned_homeroom'), ('wali_kelas','kokurikuler:write','assigned_homeroom'),
  ('wali_kelas','report:read','assigned_homeroom'), ('wali_kelas','report:submit','assigned_homeroom'),
  ('wali_kelas','report:export','assigned_homeroom'), ('wali_kelas','dashboard:progress','assigned_homeroom'),
  ('wali_kelas','notification:send','assigned_homeroom'), ('wali_kelas','quiz:manage','all'),
  -- Guru BK
  ('guru_bk','behavior_note:write','all'), ('guru_bk','analytics:read','all'), ('guru_bk','quiz:manage','all'),
  -- Pembina ekskul
  ('pembina_ekskul','extracurricular:write','assigned_extracurricular'), ('pembina_ekskul','quiz:manage','all'),
  -- Siswa
  ('siswa','grade:read','own'), ('siswa','report:read','own'),
  -- Orang tua
  ('orang_tua','grade:read','child'), ('orang_tua','report:read','child');

INSERT INTO role_permissions (role_id, permission_id, scope)
SELECT r.id, p.id, m.scope
FROM _map m
JOIN roles r ON r.school_id IS NULL AND r.key = m.role_key
JOIN permissions p ON p.key = m.perm
ON CONFLICT DO NOTHING;

COMMIT;
