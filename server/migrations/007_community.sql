CREATE TABLE word_tips (
 id bigserial PRIMARY KEY,
 owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 word_key text NOT NULL,
 field text NOT NULL CHECK(field IN ('association','memory','personalExample','source')),
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 1000),
 hidden boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,word_key,field)
);
CREATE INDEX word_tips_lookup ON word_tips(word_key,field) WHERE NOT hidden;
CREATE TABLE tip_votes (
 tip_id bigint NOT NULL REFERENCES word_tips(id) ON DELETE CASCADE,
 voter_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 PRIMARY KEY(tip_id,voter_id)
);
CREATE INDEX tip_voters ON tip_votes(voter_id);
CREATE TABLE word_folders (
 id bigserial PRIMARY KEY,
 owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 80),
 course text NOT NULL CHECK(course IN ('en','de')),
 items text[] NOT NULL DEFAULT '{}' CHECK(cardinality(items)<=300),
 published boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX word_folders_owner ON word_folders(owner_id,course);
CREATE INDEX word_folders_public ON word_folders(course,updated_at DESC) WHERE published;
