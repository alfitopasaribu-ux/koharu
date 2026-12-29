import { neon } from "@neondatabase/serverless";

export function makeMemory(url = process.env.DATABASE_URL) {
  const db = url && neon(url);
  return {
    enabled: Boolean(db),
    async read(scope) {
      if (!db) return [];
      const turns =
        await db`SELECT said,reply FROM koharu.memory WHERE scope=${scope}
        AND created_at > now() - interval '7 days' ORDER BY id DESC LIMIT 6`;
      return turns.reverse();
    },
    async save(scope, said, reply) {
      if (!db) return;
      await db.transaction([
        db`INSERT INTO koharu.memory(scope,said,reply) VALUES (${scope},${said},${reply})`,
        db`DELETE FROM koharu.memory WHERE scope=${scope} AND id NOT IN
          (SELECT id FROM koharu.memory WHERE scope=${scope} ORDER BY id DESC LIMIT 6)`,
        db`DELETE FROM koharu.memory WHERE created_at <= now() - interval '7 days'`,
      ]);
    },
    async clear(scope) {
      if (db) await db`DELETE FROM koharu.memory WHERE scope=${scope}`;
    },
  };
}
