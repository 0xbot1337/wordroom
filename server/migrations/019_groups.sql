-- Groups of teachers. Any account may open a group; a student joins with the code and may leave at any moment.
CREATE TABLE groups (
  id bigserial PRIMARY KEY,
  owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX groups_owner ON groups(owner_id);
CREATE TABLE group_members (
  group_id bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user ON group_members(user_id);
CREATE TABLE group_tasks (
  id bigserial PRIMARY KEY,
  group_id bigint NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title text NOT NULL,
  path text NOT NULL DEFAULT '',       -- a page of the site, '/themes/shopping'; empty for words of the teacher only
  due_on date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX group_tasks_group ON group_tasks(group_id, created_at DESC);
CREATE TABLE group_done (
  task_id bigint NOT NULL REFERENCES group_tasks(id) ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);
