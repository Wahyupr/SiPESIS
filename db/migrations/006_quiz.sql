-- 006: Kuis langsung (live quiz) untuk satu kelas. Seru-seruan: TIDAK masuk nilai.
-- Pemain (siswa) tidak login: masuk dengan PIN + nama panggilan. Karena itu ada dua fungsi
-- SECURITY DEFINER sempit untuk menemukan sekolah dari PIN / dari id pemain; selebihnya tetap RLS per sekolah.
BEGIN;

CREATE TYPE quiz_status AS ENUM ('lobby', 'question', 'reveal', 'ended');

CREATE TABLE quizzes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id  uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  owner_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  title      text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, school_id)
);
CREATE INDEX quizzes_owner_idx ON quizzes (owner_id);

CREATE TABLE quiz_questions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  quiz_id       uuid NOT NULL,
  position      int  NOT NULL CHECK (position > 0),
  body          text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  options       text[] NOT NULL CHECK (array_length(options, 1) BETWEEN 2 AND 4),
  correct_index smallint NOT NULL,
  time_limit    smallint NOT NULL DEFAULT 20 CHECK (time_limit BETWEEN 5 AND 120),
  UNIQUE (quiz_id, position),
  UNIQUE (id, school_id),
  CHECK (correct_index >= 0 AND correct_index < array_length(options, 1)),
  FOREIGN KEY (quiz_id, school_id) REFERENCES quizzes(id, school_id) ON DELETE CASCADE
);

CREATE TABLE quiz_sessions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id           uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  quiz_id             uuid NOT NULL,
  host_id             uuid REFERENCES users(id) ON DELETE SET NULL,
  pin                 text NOT NULL CHECK (pin ~ '^[0-9]{6}$'),
  status              quiz_status NOT NULL DEFAULT 'lobby',
  current_position    int,
  question_started_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  ended_at            timestamptz,
  UNIQUE (id, school_id),
  FOREIGN KEY (quiz_id, school_id) REFERENCES quizzes(id, school_id) ON DELETE CASCADE
);
-- PIN unik hanya di antara sesi yang masih berjalan (PIN lama boleh dipakai ulang)
CREATE UNIQUE INDEX quiz_sessions_active_pin ON quiz_sessions (pin) WHERE status <> 'ended';
CREATE INDEX quiz_sessions_quiz_idx ON quiz_sessions (quiz_id);

CREATE TABLE quiz_players (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id  uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  session_id uuid NOT NULL,
  nickname   text NOT NULL CHECK (char_length(nickname) BETWEEN 2 AND 20),
  token_hash text NOT NULL,                    -- sha256 token di cookie pemain; token asli tidak disimpan
  score      int  NOT NULL DEFAULT 0,
  joined_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, school_id),
  FOREIGN KEY (session_id, school_id) REFERENCES quiz_sessions(id, school_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX quiz_players_nick ON quiz_players (session_id, lower(nickname));

CREATE TABLE quiz_answers (
  school_id   uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  session_id  uuid NOT NULL,
  player_id   uuid NOT NULL,
  question_id uuid NOT NULL,
  choice      smallint NOT NULL CHECK (choice BETWEEN 0 AND 3),
  points      int NOT NULL DEFAULT 0 CHECK (points >= 0),
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, question_id),         -- satu jawaban per pemain per soal
  FOREIGN KEY (session_id,  school_id) REFERENCES quiz_sessions(id,  school_id) ON DELETE CASCADE,
  FOREIGN KEY (player_id,   school_id) REFERENCES quiz_players(id,   school_id) ON DELETE CASCADE,
  FOREIGN KEY (question_id, school_id) REFERENCES quiz_questions(id, school_id) ON DELETE CASCADE
);
CREATE INDEX quiz_answers_session_q_idx ON quiz_answers (session_id, question_id);

-- Pencarian sekolah untuk pemain tanpa login. Hanya mengembalikan id; tanpa data lain.
CREATE OR REPLACE FUNCTION quiz_find_session(p_pin text) RETURNS TABLE (session_id uuid, school_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT id, school_id FROM quiz_sessions WHERE pin = p_pin AND status <> 'ended' $$;

CREATE OR REPLACE FUNCTION quiz_player_ctx(p_player uuid) RETURNS TABLE (session_id uuid, school_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT session_id, school_id FROM quiz_players WHERE id = p_player $$;

-- RLS per sekolah + hak (Supabase memberi default privilege ke anon/authenticated: cabut)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['quizzes','quiz_questions','quiz_sessions','quiz_players','quiz_answers']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY tenant_isolation ON %I TO app_user
                      USING (school_id = current_school())
                      WITH CHECK (school_id = current_school())$f$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO app_user', t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon', t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated', t); END IF;
  END LOOP;

  REVOKE EXECUTE ON FUNCTION quiz_find_session(text), quiz_player_ctx(uuid) FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION quiz_find_session(text), quiz_player_ctx(uuid) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE EXECUTE ON FUNCTION quiz_find_session(text), quiz_player_ctx(uuid) FROM authenticated;
  END IF;
  GRANT EXECUTE ON FUNCTION quiz_find_session(text), quiz_player_ctx(uuid) TO app_user;
END $$;

COMMIT;
