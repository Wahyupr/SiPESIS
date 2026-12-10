-- 001_rbac.sql
-- RBAC multi-sekolah untuk Sistem Penilaian Siswa (SMP/MTs & SMA/MA).
-- Model: user --(user_roles)--> role --(role_permissions + scope)--> permission.
-- Scope membatasi DATA yang boleh disentuh (semua / kelas-mapel yang diampu / kelas perwalian / diri sendiri / anak).
-- Penugasan (teaching_assignments, homeroom_assignments, ...) adalah sumber kebenaran scope "assigned_*".

BEGIN;

-- Tanpa ekstensi: gen_random_uuid() bawaan Postgres 13+; email memakai text + CHECK huruf kecil.

-- ---------------------------------------------------------------
-- 1. Tenant & data akademik minimal (dirujuk oleh scope)
-- ---------------------------------------------------------------
CREATE TABLE schools (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  npsn        text UNIQUE,                       -- sekolah (Dapodik)
  nsm         text UNIQUE,                       -- madrasah (EMIS)
  level       text NOT NULL CHECK (level IN ('SMP','MTS','SMA','MA')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE academic_years (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  label       text NOT NULL,                     -- '2026/2027'
  semester    smallint NOT NULL CHECK (semester IN (1,2)),
  is_active   boolean NOT NULL DEFAULT false,
  UNIQUE (school_id, label, semester)
);
CREATE UNIQUE INDEX one_active_year_per_school ON academic_years (school_id) WHERE is_active;

CREATE TABLE classes (                           -- rombel
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year_id uuid NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  name        text NOT NULL,                     -- 'VIII B'
  grade_level smallint NOT NULL,
  UNIQUE (academic_year_id, name)
);

CREATE TABLE subjects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name        text NOT NULL,
  UNIQUE (school_id, name)
);

-- ---------------------------------------------------------------
-- 2. Identitas
-- ---------------------------------------------------------------
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text UNIQUE CHECK (email = lower(email)),   -- aplikasi selalu menyimpan huruf kecil
  phone         text UNIQUE,                     -- login orang tua via WhatsApp OTP
  password_hash text,                            -- null bila hanya OTP / SSO
  full_name     text NOT NULL,
  is_platform_admin boolean NOT NULL DEFAULT false,  -- lintas sekolah (operator platform)
  is_active     boolean NOT NULL DEFAULT true,
  mfa_enabled   boolean NOT NULL DEFAULT false,
  authz_version integer NOT NULL DEFAULT 1,      -- dinaikkan tiap perubahan hak akses -> invalidasi cache Redis
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE students (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id     uuid UNIQUE REFERENCES users(id) ON DELETE SET NULL,   -- akun siswa (opsional)
  nisn        text,
  full_name   text NOT NULL,
  UNIQUE (school_id, nisn)
);

CREATE TABLE class_members (
  class_id    uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id  uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY (class_id, student_id)
);

-- orang tua/wali <-> siswa
CREATE TABLE guardianships (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id  uuid NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  relation    text NOT NULL DEFAULT 'ORANG_TUA',
  consented_at timestamptz,                      -- persetujuan UU PDP
  PRIMARY KEY (user_id, student_id)
);

-- ---------------------------------------------------------------
-- 3. Role, permission, scope
-- ---------------------------------------------------------------
CREATE TABLE roles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid REFERENCES schools(id) ON DELETE CASCADE,   -- NULL = role sistem (bawaan)
  key         text NOT NULL,                     -- 'guru_mapel'
  name        text NOT NULL,
  description text,
  is_system   boolean NOT NULL DEFAULT false,    -- role bawaan tidak boleh dihapus
  requires_mfa boolean NOT NULL DEFAULT false,
  UNIQUE NULLS NOT DISTINCT (school_id, key)
);

CREATE TABLE permissions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key         text NOT NULL UNIQUE,              -- 'grade:write'
  resource    text NOT NULL,
  action      text NOT NULL,
  description text
);

CREATE TYPE permission_scope AS ENUM (
  'all',                    -- seluruh data sekolah
  'assigned_teaching',      -- hanya kelas+mapel yang diampu (teaching_assignments)
  'assigned_homeroom',      -- hanya kelas perwalian (homeroom_assignments)
  'assigned_extracurricular',
  'own',                    -- data diri sendiri (siswa)
  'child'                   -- data anak (orang tua, via guardianships)
);

CREATE TABLE role_permissions (
  role_id       uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  scope         permission_scope NOT NULL,
  PRIMARY KEY (role_id, permission_id, scope)
);

-- satu user bisa punya banyak role di satu sekolah (mis. guru + wali kelas + operator)
CREATE TABLE user_roles (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  role_id     uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  granted_by  uuid REFERENCES users(id),
  granted_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz,                       -- mis. guru pengganti sementara
  PRIMARY KEY (user_id, school_id, role_id)
);
CREATE INDEX user_roles_school_idx ON user_roles (school_id, user_id);

-- ---------------------------------------------------------------
-- 4. Penugasan (sumber kebenaran scope assigned_*)
-- ---------------------------------------------------------------
CREATE TABLE teaching_assignments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id    uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id  uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  UNIQUE (class_id, subject_id)                  -- satu guru per mapel per kelas
);
CREATE INDEX teaching_assignments_user_idx ON teaching_assignments (user_id);

CREATE TABLE homeroom_assignments (
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id    uuid PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,  -- satu wali per kelas
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX homeroom_assignments_user_idx ON homeroom_assignments (user_id);

CREATE TABLE extracurriculars (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name        text NOT NULL,
  UNIQUE (school_id, name)
);
CREATE TABLE extracurricular_coaches (
  extracurricular_id uuid NOT NULL REFERENCES extracurriculars(id) ON DELETE CASCADE,
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (extracurricular_id, user_id)
);

-- ---------------------------------------------------------------
-- 5. Audit akses & perubahan hak
-- ---------------------------------------------------------------
CREATE TABLE audit_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  school_id   uuid REFERENCES schools(id) ON DELETE SET NULL,
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,                     -- 'rbac.role_granted', 'authz.denied', 'grade.unlock'
  entity      text,
  entity_id   text,
  detail      jsonb NOT NULL DEFAULT '{}',
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_school_time_idx ON audit_logs (school_id, created_at DESC);

-- ---------------------------------------------------------------
-- 6. Fungsi: daftar hak efektif seorang user di satu sekolah
--    (dipakai loader aplikasi & pengecekan di sisi DB)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION effective_permissions(p_user uuid, p_school uuid)
RETURNS TABLE (permission_key text, scope permission_scope)
LANGUAGE sql STABLE AS $$
  SELECT DISTINCT p.key, rp.scope
  FROM user_roles ur
  JOIN users u            ON u.id = ur.user_id AND u.is_active
  JOIN roles r            ON r.id = ur.role_id
  JOIN role_permissions rp ON rp.role_id = r.id
  JOIN permissions p      ON p.id = rp.permission_id
  WHERE ur.user_id = p_user
    AND ur.school_id = p_school
    AND (ur.expires_at IS NULL OR ur.expires_at > now())
    AND (r.school_id IS NULL OR r.school_id = p_school);
$$;

-- naikkan authz_version otomatis agar cache Redis basi tidak dipakai
CREATE OR REPLACE FUNCTION bump_authz_version() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE uid uuid;
BEGIN
  uid := COALESCE(NEW.user_id, OLD.user_id);
  UPDATE users SET authz_version = authz_version + 1 WHERE id = uid;
  RETURN NULL;
END $$;

CREATE TRIGGER user_roles_bump AFTER INSERT OR UPDATE OR DELETE ON user_roles
  FOR EACH ROW EXECUTE FUNCTION bump_authz_version();
CREATE TRIGGER teaching_assignments_bump AFTER INSERT OR UPDATE OR DELETE ON teaching_assignments
  FOR EACH ROW EXECUTE FUNCTION bump_authz_version();
CREATE TRIGGER homeroom_assignments_bump AFTER INSERT OR UPDATE OR DELETE ON homeroom_assignments
  FOR EACH ROW EXECUTE FUNCTION bump_authz_version();
CREATE TRIGGER extracurricular_coaches_bump AFTER INSERT OR UPDATE OR DELETE ON extracurricular_coaches
  FOR EACH ROW EXECUTE FUNCTION bump_authz_version();
CREATE TRIGGER guardianships_bump AFTER INSERT OR UPDATE OR DELETE ON guardianships
  FOR EACH ROW EXECUTE FUNCTION bump_authz_version();

-- perubahan role_permissions memengaruhi banyak user -> naikkan semua pemegang role tsb
CREATE OR REPLACE FUNCTION bump_authz_for_role() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE rid uuid;
BEGIN
  rid := COALESCE(NEW.role_id, OLD.role_id);
  UPDATE users SET authz_version = authz_version + 1
   WHERE id IN (SELECT user_id FROM user_roles WHERE role_id = rid);
  RETURN NULL;
END $$;

CREATE TRIGGER role_permissions_bump AFTER INSERT OR UPDATE OR DELETE ON role_permissions
  FOR EACH ROW EXECUTE FUNCTION bump_authz_for_role();

-- ---------------------------------------------------------------
-- 7. Row Level Security: isolasi antar sekolah (lapis pertahanan kedua)
--    Aplikasi menjalankan: SET LOCAL app.school_id = '<uuid>' di tiap transaksi.
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION current_school() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.school_id', true), '')::uuid $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_years','classes','subjects','students','user_roles',
                           'teaching_assignments','homeroom_assignments','extracurriculars','audit_logs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY tenant_isolation ON %I
                      USING (school_id = current_school())
                      WITH CHECK (school_id = current_school())$f$, t);
  END LOOP;
END $$;

-- role: baris sistem (school_id NULL) terlihat semua sekolah, role kustom hanya sekolahnya
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
CREATE POLICY roles_read ON roles FOR SELECT
  USING (school_id IS NULL OR school_id = current_school());
CREATE POLICY roles_write ON roles FOR ALL
  USING (school_id = current_school() AND NOT is_system)
  WITH CHECK (school_id = current_school() AND NOT is_system);

COMMIT;
