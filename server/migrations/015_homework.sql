-- Homework the tutor sets: a grammar workbook, a speaking topic, an exam topic or test, or a task in the tutor's words.
CREATE TABLE homework (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('grammar','speaking','topic','test','task')),
  ref text NOT NULL DEFAULT '',        -- lesson id, '<exam>/<topic>' or '<exam>/<test>'; empty for a task
  title text NOT NULL,
  note text NOT NULL DEFAULT '',
  need smallint NOT NULL DEFAULT 1,    -- exercises of a workbook or sets of an exam topic to do
  due_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz                  -- found in the synced results, or marked by the student (task)
);
CREATE INDEX homework_user ON homework(user_id, created_at DESC);
