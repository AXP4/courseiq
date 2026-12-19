-- All v4 tables. See docs/03-data-model.md.

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  display_name  text,
  role          text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  is_disabled   boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE login_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email      text NOT NULL,
  code_hash  text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts   int NOT NULL DEFAULT 0,
  used_at    timestamptz,
  request_ip text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_codes_email ON login_codes (email, created_at DESC);
CREATE INDEX login_codes_ip ON login_codes (request_ip, created_at);

CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash   char(64) NOT NULL UNIQUE,
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE semesters (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  season               text NOT NULL CHECK (season IN ('Winter', 'Spring', 'Summer', 'Fall')),
  year                 int NOT NULL,
  first_day_of_classes date NOT NULL,
  last_day_of_classes  date NOT NULL,
  start_of_exams       date,
  end_of_exams         date,
  term_break_start     date,
  term_break_end       date,
  updated_by           uuid REFERENCES users ON DELETE SET NULL,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (season, year)
);

CREATE TABLE outline_parses (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_sha256       char(64) NOT NULL,
  model             text NOT NULL,
  prompt_version    text NOT NULL,
  result            jsonb NOT NULL,
  input_tokens      int NOT NULL,
  output_tokens     int NOT NULL,
  cache_read_tokens int NOT NULL DEFAULT 0,
  cost_usd          numeric(10,5) NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (file_sha256, model, prompt_version)
);

CREATE TABLE courses (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  semester_id       uuid NOT NULL REFERENCES semesters,
  parse_id          uuid REFERENCES outline_parses ON DELETE SET NULL,
  data              jsonb NOT NULL,
  selected_sections jsonb,
  color             jsonb,
  scores            jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX courses_user_semester ON courses (user_id, semester_id);

CREATE TABLE parse_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid REFERENCES users ON DELETE SET NULL,
  file_sha256   char(64),
  size_bytes    int,
  page_count    int,
  outcome       text NOT NULL CHECK (outcome IN ('cache_hit', 'parsed', 'rejected_file', 'rejected_quota', 'rejected_spend_cap', 'failed')),
  error_code    text,
  input_tokens  int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  cost_usd      numeric(10,5) NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX parse_requests_user ON parse_requests (user_id, created_at);
CREATE INDEX parse_requests_created ON parse_requests (created_at);
