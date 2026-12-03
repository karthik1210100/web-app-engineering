import { expect, test } from "bun:test";
import { readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/infrastructure/sqlite/db";

// Several copies of the server (reusePort, a restart, a deploy) can start on the same database file at once.
// Each sets WAL mode and runs the migrations. If busy_timeout is set after journal_mode, or the migration
// transaction doesn't take the write lock before it checks what is pending, one of them fails at startup.
const migrations = readdirSync(new URL("../migrations", import.meta.url).pathname).filter((f) => f.endsWith(".sql"));

test("16 processes start on one new database file at the same moment; every one opens it and migrates (S-18)", async () => {
  for (let round = 0; round < 3; round++) {
    const file = join(tmpdir(), `startup-race-${crypto.randomUUID()}.sqlite`);
    try {
      const startAt = Date.now() + 500;
      const workers = Array.from({ length: 16 }, () =>
        Bun.spawn(["bun", new URL("./support/open-worker.ts", import.meta.url).pathname, file, String(startAt)], { stdout: "pipe" }));
      const results = await Promise.all(workers.map(async (w) => (await new Response(w.stdout).text()).trim()));

      expect(results.filter((r) => r !== "ok")).toEqual([]);
      const db = openDatabase(file);
      expect(db.query("SELECT COUNT(*) AS n FROM schema_migrations").get()).toEqual({ n: migrations.length });
      db.close();
    } finally {
      for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
    }
  }
}, 30_000);
