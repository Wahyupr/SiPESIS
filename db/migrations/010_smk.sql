-- 010: jenjang SMK (kelas X–XII seperti SMA/MA). Sekolah yang sudah ada tidak berubah.
BEGIN;

ALTER TABLE schools
  DROP CONSTRAINT schools_level_check,
  ADD CONSTRAINT schools_level_check CHECK (level IN ('SMP','MTS','SMA','MA','SMK'));

COMMIT;
