-- 012: KKTP per kolom penilaian (kosong = tidak dipakai) dan nilai remedial per siswa.
-- grades.value tetap nilai awal; yang dipakai di nilai akhir dan rapor = GREATEST(value, remedial). Data lama tidak berubah.
BEGIN;

ALTER TABLE assessments ADD COLUMN kktp numeric(5,2) CHECK (kktp > 0 AND kktp <= 100);
ALTER TABLE grades ADD COLUMN remedial numeric(5,2) CHECK (remedial BETWEEN 0 AND 100);

COMMIT;
