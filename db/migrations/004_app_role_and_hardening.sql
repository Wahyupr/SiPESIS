-- 004_app_role_and_hardening.sql
-- Pengerasan untuk Supabase (aman juga di Postgres biasa):
--  1. Role aplikasi `app_user` TANPA BYPASSRLS. Role `postgres` bawaan Supabase punya BYPASSRLS,
--     sehingga bila aplikasi memakainya, isolasi antar sekolah (RLS) diam-diam tidak berlaku.
--  2. Mencabut semua hak `anon`/`authenticated`: Supabase membuka schema public lewat REST API,
--     dan tanpa ini tabel `users` (password_hash, mfa_secret) bisa dibaca dengan anon key.
--  3. RLS aktif di semua tabel (bukan hanya yang bertenant) agar tidak ada tabel terbuka.
-- Kata sandi app_user TIDAK ada di repo: atur sendiri, mis. di SQL Editor Supabase:
--     ALTER ROLE app_user WITH PASSWORD '<kata-sandi-kuat>';

BEGIN;

-- ---------- 1. Role aplikasi ----------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

-- Supabase: izinkan role pemilik (postgres) men-SET ROLE ke app_user untuk pengujian & administrasi
DO $$
BEGIN
  EXECUTE format('GRANT app_user TO %I', current_user);
EXCEPTION WHEN OTHERS THEN NULL;   -- superuser / sudah anggota: tidak perlu
END $$;

GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_user;

-- Migrasi & seed berjalan sebagai pemilik, bukan app_user: app_user tidak boleh mengubah skema.
REVOKE CREATE ON SCHEMA public FROM app_user;

-- Definisi hak bersifat baca-saja bagi aplikasi (diubah lewat migrasi/seed). Bila aplikasi
-- pernah ditembus, penyerang tidak bisa menambahkan permission ke role lewat tabel ini.
REVOKE INSERT, UPDATE, DELETE ON permissions, role_permissions FROM app_user;

-- ---------- 2. Cabut akses REST API (anon / authenticated) ----------
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES    FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;

-- Fungsi: hanya app_user (EXECUTE bawaan PUBLIC dicabut; fungsi SECURITY DEFINER wajib dikunci)
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT  EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT  EXECUTE ON FUNCTIONS TO app_user;

-- search_path tetap (advisor "function_search_path_mutable" + cegah pembajakan lewat schema lain)
ALTER FUNCTION current_school()                SET search_path = public, pg_temp;
ALTER FUNCTION effective_permissions(uuid, uuid) SET search_path = public, pg_temp;
ALTER FUNCTION bump_authz_version()            SET search_path = public, pg_temp;
ALTER FUNCTION bump_authz_for_role()           SET search_path = public, pg_temp;

-- ---------- 3. RLS di tabel yang belum ber-tenant ----------
-- Tidak ada policy untuk anon/authenticated => ditolak total. app_user diizinkan penuh;
-- pembatasan per sekolah untuk tabel ini dilakukan di aplikasi (guard) dan lewat join ke tabel ber-RLS.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['schools','users','class_members','guardianships','extracurricular_coaches']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS app_user_all ON %I', t);
    EXECUTE format('CREATE POLICY app_user_all ON %I TO app_user USING (true) WITH CHECK (true)', t);
  END LOOP;
  -- definisi hak: baca saja
  FOREACH t IN ARRAY ARRAY['permissions','role_permissions']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS app_user_read ON %I', t);
    EXECUTE format('CREATE POLICY app_user_read ON %I FOR SELECT TO app_user USING (true)', t);
  END LOOP;
END $$;

-- Tabel bertenant (policy tenant_isolation dari 001 berlaku untuk semua role): batasi ke app_user
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_years','classes','subjects','students','user_roles',
                           'teaching_assignments','homeroom_assignments','extracurriculars','audit_logs']
  LOOP
    EXECUTE format('ALTER POLICY tenant_isolation ON %I TO app_user', t);
  END LOOP;
END $$;
ALTER POLICY roles_read  ON roles TO app_user;
ALTER POLICY roles_write ON roles TO app_user;

COMMIT;
