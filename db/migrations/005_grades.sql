-- 005: penilaian (assessments, grades), kunci nilai (grade_finalizations), rapor (reports)
-- Semua tabel bertenant: RLS tenant_isolation + FK komposit (id, school_id) agar baris tidak bisa
-- menunjuk data sekolah lain walau aplikasi keliru.
BEGIN;

-- Target FK komposit
ALTER TABLE classes  ADD CONSTRAINT classes_id_school_uk  UNIQUE (id, school_id);
ALTER TABLE subjects ADD CONSTRAINT subjects_id_school_uk UNIQUE (id, school_id);
ALTER TABLE students ADD CONSTRAINT students_id_school_uk UNIQUE (id, school_id);

CREATE TYPE assessment_kind AS ENUM ('formatif', 'sumatif', 'pts', 'pas');
CREATE TYPE report_status   AS ENUM ('draft', 'submitted', 'approved', 'published');

-- Rencana penilaian: satu kolom nilai untuk satu kelas + mapel
CREATE TABLE assessments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id    uuid NOT NULL,
  subject_id  uuid NOT NULL,
  name        text NOT NULL,
  kind        assessment_kind NOT NULL,
  weight      numeric(5,2) NOT NULL DEFAULT 1 CHECK (weight > 0),
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, school_id),
  FOREIGN KEY (class_id,   school_id) REFERENCES classes(id,  school_id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects(id, school_id) ON DELETE CASCADE
);
CREATE INDEX assessments_class_subject_idx ON assessments (class_id, subject_id);

CREATE TABLE grades (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  assessment_id uuid NOT NULL,
  student_id    uuid NOT NULL,
  value         numeric(5,2) NOT NULL CHECK (value BETWEEN 0 AND 100),
  updated_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assessment_id, student_id),
  FOREIGN KEY (assessment_id, school_id) REFERENCES assessments(id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id,    school_id) REFERENCES students(id,    school_id) ON DELETE CASCADE
);
CREATE INDEX grades_student_idx ON grades (student_id);

-- Siswa harus anggota kelas dari penilaian tersebut; updated_at selalu diisi basis data.
CREATE OR REPLACE FUNCTION grades_check() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM assessments a
    JOIN class_members m ON m.class_id = a.class_id
    WHERE a.id = NEW.assessment_id AND m.student_id = NEW.student_id
  ) THEN
    RAISE EXCEPTION 'Siswa bukan anggota kelas penilaian ini' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER grades_check_trg BEFORE INSERT OR UPDATE ON grades
  FOR EACH ROW EXECUTE FUNCTION grades_check();

-- Kunci nilai: ada baris = final. Membuka kunci = hapus baris (aplikasi mencatat audit + alasan).
CREATE TABLE grade_finalizations (
  school_id    uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id     uuid NOT NULL,
  subject_id   uuid NOT NULL,
  finalized_by uuid REFERENCES users(id) ON DELETE SET NULL,
  finalized_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, subject_id),
  FOREIGN KEY (class_id,   school_id) REFERENCES classes(id,  school_id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects(id, school_id) ON DELETE CASCADE
);

-- Rapor per siswa: draf -> diajukan wali kelas -> disetujui kepsek -> terbit
CREATE TABLE reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id    uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id     uuid NOT NULL,
  student_id   uuid NOT NULL,
  status       report_status NOT NULL DEFAULT 'draft',
  submitted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  submitted_at timestamptz,
  approved_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at  timestamptz,
  published_at timestamptz,
  UNIQUE (class_id, student_id),
  FOREIGN KEY (class_id,   school_id) REFERENCES classes(id,  school_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id, school_id) REFERENCES students(id, school_id) ON DELETE CASCADE
);

-- RLS + hak (Supabase memberi default privilege ke anon/authenticated pada tabel baru: cabut)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['assessments','grades','grade_finalizations','reports']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY tenant_isolation ON %I TO app_user
                      USING (school_id = current_school())
                      WITH CHECK (school_id = current_school())$f$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO app_user', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON %I FROM authenticated', t);
    END IF;
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION grades_check() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE EXECUTE ON FUNCTION grades_check() FROM authenticated;
  END IF;
  REVOKE EXECUTE ON FUNCTION grades_check() FROM PUBLIC;
END $$;

COMMIT;
