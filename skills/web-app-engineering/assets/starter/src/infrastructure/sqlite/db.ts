import { Database } from "bun:sqlite";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function openDatabase(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  db.run("PRAGMA busy_timeout = 5000");  // first, so every statement after it waits for a lock instead of failing
  useWal(db);                            // readers don't block the writer
  db.run("PRAGMA foreign_keys = ON");    // off by default in SQLite
  db.run("PRAGMA synchronous = NORMAL"); // safe with WAL, far fewer fsyncs
  return db;
}

// Switching to WAL needs an exclusive lock. When several processes open a new file at once, SQLite answers
// SQLITE_BUSY straight away rather than wait (waiting could deadlock), so busy_timeout doesn't cover it.
// The mode is stored in the file: once any process has switched it, the switch is a no-op for the others.
function useWal(db: Database) {
  for (let attempt = 1; ; attempt++) {
    try {
      db.run("PRAGMA journal_mode = WAL");
      return;
    } catch (err) {
      if ((err as { code?: string }).code !== "SQLITE_BUSY" || attempt === 100) throw err;
      Bun.sleepSync(5 + Math.random() * 20); // jitter, so the processes don't collide again in step
    }
  }
}

/** Applies migrations/NNN_name.sql files in order, each once, all pending ones in one transaction. */
export function migrate(db: Database, dir: string): string[] {
  db.run("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  // IMMEDIATE takes the write lock before reading what has been applied. Copies of the server that start
  // together then queue here, and each later one finds the work done instead of applying the same file again.
  return db.transaction(() => {
    const applied = new Set(db.query<{ name: string }, []>("SELECT name FROM schema_migrations").all().map((r) => r.name));
    const pending = files.filter((f) => !applied.has(f));
    for (const name of pending) {
      db.run(readFileSync(join(dir, name), "utf8"));
      db.query("INSERT INTO schema_migrations (name, applied_at) VALUES ($name, $at)").run({ name, at: Date.now() }); // preflight-ignore: one row per migration file, once, at startup
    }
    return pending;
  }).immediate();
}
