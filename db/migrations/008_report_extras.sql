-- 008: pelengkap rapor.
--  * Ketidakhadiran (rekap hari per semester) dan catatan wali kelas: kolom di reports, diisi wali kelas selama rapor masih draf.
--  * Anggota + nilai ekstrakurikuler per tahun ajaran (semester), diisi pembina ekskul.
BEGIN;

ALTER TABLE reports
  ADD COLUMN sick   smallint NOT NULL DEFAULT 0 CHECK (sick   BETWEEN 0 AND 200),
  ADD COLUMN permit smallint NOT NULL DEFAULT 0 CHECK (permit BETWEEN 0 AND 200),
  ADD COLUMN absent smallint NOT NULL DEFAULT 0 CHECK (absent BETWEEN 0 AND 200),
  ADD COLUMN note   text CHECK (char_length(note) <= 1000);

-- Target FK komposit (baris tidak bisa menunjuk data sekolah lain)
ALTER TABLE extracurriculars ADD CONSTRAINT extracurriculars_id_school_uk UNIQUE (id, school_id);
ALTER TABLE academic_years   ADD CONSTRAINT academic_years_id_school_uk   UNIQUE (id, school_id);

CREATE TABLE extracurricular_members (
  school_id          uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  extracurricular_id uuid NOT NULL,
  academic_year_id   uuid NOT NULL,
  student_id         uuid NOT NULL,
  predicate          text CHECK (predicate IN ('sangat_baik', 'baik', 'cukup', 'kurang')),
  note               text CHECK (char_length(note) <= 300),
  updated_by         uuid REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (extracurricular_id, academic_year_id, student_id),
  -- Tanpa CASCADE: ekskul yang punya anggota tidak bisa terhapus diam-diam beserta nilainya.
  FOREIGN KEY (extracurricular_id, school_id) REFERENCES extracurriculars(id, school_id),
  FOREIGN KEY (academic_year_id, school_id)   REFERENCES academic_years(id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id, school_id)         REFERENCES students(id, school_id) ON DELETE CASCADE
);
CREATE INDEX extracurricular_members_student_idx ON extracurricular_members (student_id, academic_year_id);

ALTER TABLE extracurricular_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE extracurricular_members FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON extracurricular_members TO app_user
  USING (school_id = current_school()) WITH CHECK (school_id = current_school());
GRANT SELECT, INSERT, UPDATE, DELETE ON extracurricular_members TO app_user;
REVOKE ALL ON extracurricular_members FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON extracurricular_members FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON extracurricular_members FROM authenticated; END IF;
END $$;

COMMIT;
