-- 007: Bank soal sekolah. Soal pilihan ganda atau esai per mapel + tingkat kelas, ditulis guru atau dibuat AI.
-- Hanya kumpulan soal: tidak masuk nilai. Semua guru (quiz:manage) di sekolah bisa melihat; hanya pembuat yang menghapus.
BEGIN;

CREATE TYPE question_type AS ENUM ('pilihan_ganda', 'esai');

CREATE TABLE bank_questions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  subject_id    uuid NOT NULL,
  grade_level   smallint NOT NULL CHECK (grade_level BETWEEN 1 AND 12),
  type          question_type NOT NULL,
  body          text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  options       text[],                              -- pilihan ganda: 2–5 pilihan
  correct_index smallint,                            -- pilihan ganda: indeks jawaban benar (0 = A)
  answer        text CHECK (char_length(answer) <= 4000),  -- esai: kunci/pedoman penskoran; pilihan ganda: pembahasan
  topic         text CHECK (char_length(topic) <= 120),
  source        text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai')),
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  -- Tanpa CASCADE: mapel yang punya soal tidak bisa terhapus diam-diam beserta soalnya.
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects(id, school_id),
  CHECK (CASE type
    WHEN 'pilihan_ganda' THEN coalesce(array_length(options, 1) BETWEEN 2 AND 5
                                       AND correct_index >= 0 AND correct_index < array_length(options, 1), false)
    ELSE options IS NULL AND correct_index IS NULL END)
);
CREATE INDEX bank_questions_filter_idx ON bank_questions (school_id, subject_id, grade_level, created_at DESC);

-- RLS per sekolah + hak (Supabase memberi default privilege ke anon/authenticated: cabut)
ALTER TABLE bank_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_questions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON bank_questions TO app_user
  USING (school_id = current_school()) WITH CHECK (school_id = current_school());
GRANT SELECT, INSERT, UPDATE, DELETE ON bank_questions TO app_user;
REVOKE ALL ON bank_questions FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON bank_questions FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON bank_questions FROM authenticated; END IF;
END $$;

COMMIT;
