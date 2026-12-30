import { neon } from "@neondatabase/serverless";
import { queryKeys, turnKeys } from "../public/context.js";

// Keep the full live reply and only shorten the optional, bounded Neon copy.
export function storedReply(text) {
  const chars = Array.from(text);
  return chars.length <= 450
    ? text
    : chars.slice(0, 300).join("") + " … " + chars.slice(-147).join("");
}
export function makeMemory(url = process.env.DATABASE_URL) {
  const db = url && neon(url);
  return {
    enabled: Boolean(db),
    async read(scope, text = "", previous) {
      if (!db) return [];
      const keys = queryKeys(text, previous);
      const first = /\b(awal|pertama|mulanya)\b|最初|初めて/i.test(text);
      // The entire seven-day archive is searchable. Only selected excerpts
      // and current dialogue cross the database connection.
      return db`WITH latest AS (
        SELECT id FROM koharu.memory WHERE scope=${scope}
        AND created_at > now() - interval '7 days' ORDER BY id DESC LIMIT 32
      ), matches AS (
        SELECT id FROM koharu.memory WHERE scope=${scope}
        AND created_at > now() - interval '7 days' AND keywords && ${keys}::text[]
        ORDER BY (kind='update') DESC,id DESC LIMIT 48
      ), ongoing AS (
        SELECT id FROM koharu.memory WHERE scope=${scope}
        AND created_at > now() - interval '7 days' AND kind IN ('open','update')
        ORDER BY id DESC LIMIT 10
      ), beginning AS (
        SELECT id FROM koharu.memory WHERE scope=${scope} AND ${first}::boolean
        AND created_at > now() - interval '7 days' ORDER BY id ASC LIMIT 2
      )
      SELECT said,reply,kind,keywords AS topics FROM koharu.memory WHERE scope=${scope}
      AND id IN (SELECT id FROM latest UNION SELECT id FROM matches
      UNION SELECT id FROM ongoing UNION SELECT id FROM beginning) ORDER BY id ASC`;
    },
    async save(scope, turn) {
      if (!db) return;
      const { said, kind } = turn;
      const reply = storedReply(turn.reply);
      const keys = turnKeys(turn);
      await db.transaction([
        db`INSERT INTO koharu.memory(scope,said,reply,keywords,kind)
        VALUES (${scope},${said},${reply},${keys}::text[],${kind})`,
        db`DELETE FROM koharu.memory WHERE created_at <= now() - interval '7 days'`,
      ]);
    },
    async clear(scope) {
      if (db) await db`DELETE FROM koharu.memory WHERE scope=${scope}`;
    },
  };
}

// Active session takes precedence when a database row is also in RAM.
export function mergeHistory(saved, session) {
  const local = new Set(
    session.map((t) => JSON.stringify([t.said, storedReply(t.reply)])),
  );
  return [
    ...saved.filter((t) => !local.has(JSON.stringify([t.said, storedReply(t.reply)]))),
    ...session,
  ];
}
