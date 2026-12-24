-- The tutor's work with students: assigned words, words used in lessons, counters for the student list.
CREATE TABLE teacher_words (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_key text NOT NULL,              -- '<collection>:<id>', the sync key without 'p:'
  en text NOT NULL,
  ru text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'new' CHECK (state IN ('new','added','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  UNIQUE(user_id,word_key)
);
CREATE TABLE lesson_words (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word_key text NOT NULL,
  used_on date NOT NULL,
  PRIMARY KEY(user_id,word_key,used_on)
);
-- Word counters per student. Recounted on request when the student's newest kv rev differs from `rev`,
-- so opening the list reads the words only of students who studied since the last visit.
CREATE TABLE student_stats (
  user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rev bigint NOT NULL,
  known integer NOT NULL,
  learning integer NOT NULL,
  seen jsonb NOT NULL DEFAULT '[]'     -- [[first-seen day, number of words], ...] of the last weeks
);
