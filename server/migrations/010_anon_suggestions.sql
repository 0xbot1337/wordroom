ALTER TABLE word_suggestions ADD COLUMN anonymous_count bigint NOT NULL DEFAULT 0 CHECK (anonymous_count >= 0);
