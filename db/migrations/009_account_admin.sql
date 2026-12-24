-- 009: kelola akun. Versi sesi disalin ke token login; menaikkannya membuat semua token lama akun itu tidak berlaku
-- (dipakai saat kata sandi diganti/direset, MFA direset, atau akun dinonaktifkan).
BEGIN;

ALTER TABLE users ADD COLUMN session_version integer NOT NULL DEFAULT 1;

COMMIT;
