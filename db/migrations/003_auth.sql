-- 003_auth.sql
-- Pendukung login/MFA dan pencarian sekolah milik user SEBELUM sekolah aktif dipilih.
-- user_roles memakai RLS per sekolah, sehingga lookup lintas sekolah butuh fungsi SECURITY DEFINER.

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret text;   -- terenkripsi (AES-GCM) di aplikasi

CREATE OR REPLACE FUNCTION my_schools(p_user uuid)
RETURNS TABLE (school_id uuid, school_name text, requires_mfa boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.name, bool_or(r.requires_mfa)
  FROM user_roles ur
  JOIN roles r   ON r.id = ur.role_id
  JOIN schools s ON s.id = ur.school_id
  WHERE ur.user_id = p_user
    AND (ur.expires_at IS NULL OR ur.expires_at > now())
  GROUP BY s.id, s.name
  ORDER BY s.name;
$$;

COMMIT;
