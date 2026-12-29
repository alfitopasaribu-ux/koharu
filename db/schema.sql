CREATE SCHEMA IF NOT EXISTS koharu;
CREATE TABLE IF NOT EXISTS koharu.memory (
  scope text NOT NULL CHECK (length(scope) BETWEEN 1 AND 100),
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  said text NOT NULL CHECK (length(said) BETWEEN 1 AND 600),
  reply text NOT NULL CHECK (length(reply) BETWEEN 1 AND 180),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS koharu_recent ON koharu.memory(scope,id DESC);
CREATE INDEX IF NOT EXISTS koharu_expiry ON koharu.memory(created_at);
REVOKE ALL ON SCHEMA koharu FROM PUBLIC;
