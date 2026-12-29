// Build-time smoke test. Never print the DSN, server error or conversation data.
import { neon } from "@neondatabase/serverless";
if (process.env.DATABASE_URL) {
  try {
    const db = neon(process.env.DATABASE_URL);
    const [row] = await db`
      SELECT (SELECT count(*)=2 FROM information_schema.columns WHERE table_schema='koharu' AND table_name='memory' AND column_name IN ('keywords','kind')) as can_recall,
             has_table_privilege(current_user, 'koharu.memory', 'SELECT') as can_read,
             has_table_privilege(current_user, 'koharu.memory', 'INSERT') as can_insert,
             has_table_privilege(current_user, 'koharu.memory', 'DELETE') as can_delete,
             has_sequence_privilege(current_user, 'koharu.memory_id_seq', 'USAGE') as can_increment
    `;
    if (
      !row?.can_recall ||
      !row.can_read ||
      !row.can_insert ||
      !row.can_delete ||
      !row.can_increment
    )
      throw Error();
    console.log("Koharu database check passed");
  } catch {
    console.error("Koharu database unavailable. Check DATABASE_URL, schema and role.");
    process.exitCode = 1;
  }
} else {
  console.log("No database configured, using session memory.");
}
