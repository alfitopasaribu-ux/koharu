CREATE SCHEMA IF NOT EXISTS koharu;
CREATE TABLE IF NOT EXISTS koharu.memory (
  scope text NOT NULL CHECK (length(scope) BETWEEN 1 AND 100),
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  said text NOT NULL CHECK (length(said) BETWEEN 1 AND 600),
  reply text NOT NULL CHECK (length(reply) BETWEEN 1 AND 450),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS koharu_recent ON koharu.memory(scope,id DESC);
CREATE INDEX IF NOT EXISTS koharu_expiry ON koharu.memory(created_at);
REVOKE ALL ON SCHEMA koharu FROM PUBLIC;

-- Upgrade existing installations in place. Existing messages stay readable.
ALTER TABLE koharu.memory ADD COLUMN IF NOT EXISTS keywords text[] NOT NULL DEFAULT '{}';
ALTER TABLE koharu.memory ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'chat';
ALTER TABLE koharu.memory DROP CONSTRAINT IF EXISTS memory_reply_check;
ALTER TABLE koharu.memory ADD CONSTRAINT memory_reply_check CHECK (length(reply) BETWEEN 1 AND 450);
CREATE INDEX IF NOT EXISTS koharu_keywords ON koharu.memory USING gin (keywords);
