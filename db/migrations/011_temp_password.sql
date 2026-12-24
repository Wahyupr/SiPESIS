-- 011: kata sandi dari operator (akun baru atau reset) hanya sementara: pemiliknya wajib menggantinya sebelum membuka halaman lain.
-- Akun yang sudah ada tidak berubah.
BEGIN;

ALTER TABLE users ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;

COMMIT;
