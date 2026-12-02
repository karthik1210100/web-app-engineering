import { Database } from "bun:sqlite";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function openDatabase(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");   // readers don't block the writer
  db.run("PRAGMA foreign_keys = ON");    // off by default in SQLite
  db.run("PRAGMA busy_timeout = 5000");  // wait for a lock instead of failing at once
  db.run("PRAGMA synchronous = NORMAL"); // safe with WAL, far fewer fsyncs
  return db;
}

/** Applies migrations/NNN_name.sql files in order, each once, each in a transaction. */
export function migrate(db: Database, dir: string): string[] {
  db.run("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  const applied = new Set(db.query<{ name: string }, []>("SELECT name FROM schema_migrations").all().map((r) => r.name));
  const pending = readdirSync(dir).filter((f) => f.endsWith(".sql") && !applied.has(f)).sort();
  for (const name of pending) {
    db.transaction(() => {
      db.run(readFileSync(join(dir, name), "utf8"));
      db.query("INSERT INTO schema_migrations (name, applied_at) VALUES ($name, $at)").run({ name, at: Date.now() });
    })();
  }
  return pending;
}
