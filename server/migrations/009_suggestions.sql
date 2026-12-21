CREATE TABLE word_suggestions (
  id bigserial PRIMARY KEY,
  spelling text NOT NULL,
  normalized text NOT NULL UNIQUE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','review','published','rejected','duplicate')),
  proposal bigint UNIQUE REFERENCES material_proposals(id),
  word_id text UNIQUE REFERENCES words(id)
);
CREATE TABLE word_requests (
  suggestion bigint NOT NULL REFERENCES word_suggestions(id) ON DELETE CASCADE,
  requester bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(suggestion,requester)
);
CREATE INDEX word_requests_user ON word_requests(requester);
CREATE INDEX word_suggestions_state ON word_suggestions(state,id);
