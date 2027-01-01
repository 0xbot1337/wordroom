-- Moderation of exam tasks. The tasks themselves are static files; here live the editor's decisions laid over them.
-- Every decision is a new row: the latest one that is not undone is in force, the others are the history.
CREATE TABLE exam_edits (
  id bigserial PRIMARY KEY,
  exam text NOT NULL,
  grp text NOT NULL,                       -- topic «a5» or test «test-3»
  item text NOT NULL,
  action text NOT NULL CHECK (action IN ('edit','exclude','restore','approve','recheck')),
  patch jsonb,                             -- new values of the changed fields
  base jsonb,                              -- their values before the change, for the comparison with a later release
  version text NOT NULL DEFAULT '',        -- fingerprint of the published task the editor saw
  reason text NOT NULL DEFAULT '',
  author_id bigint REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz
);
CREATE INDEX exam_edits_item ON exam_edits(exam, grp, item, id DESC);

-- «Сообщить об ошибке» under a task: what it is about, in fields of their own.
ALTER TABLE material_reports ADD COLUMN category text, ADD COLUMN exam text, ADD COLUMN grp text, ADD COLUMN item text, ADD COLUMN version text;
CREATE INDEX material_reports_exam ON material_reports(exam, grp, item) WHERE exam IS NOT NULL;

-- Real results entered with consent, only to check the forecast. Deleted with the account or on request.
CREATE TABLE exam_results (
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam text NOT NULL,
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  lo smallint NOT NULL, mid smallint NOT NULL, hi smallint NOT NULL,
  variants smallint NOT NULL DEFAULT 0,
  year smallint NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, exam)
);
