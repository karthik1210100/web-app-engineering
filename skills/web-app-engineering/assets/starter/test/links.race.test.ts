import { expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, openDatabase } from "../src/infrastructure/sqlite/db";

// The link limit holds across processes, not only inside one: bun:sqlite calls are synchronous, so an
// in-process race can't catch a read-check-write bug. Remove the WHERE guard in SqliteLinkRepository.insert
// and this test fails with 8 links for 3 slots.
test("8 processes add a link for one user with 3 slots left; exactly 3 succeed (S-15)", async () => {
  const file = join(tmpdir(), `links-race-${crypto.randomUUID()}.sqlite`);
  try {
    const db = openDatabase(file);
    migrate(db, new URL("../migrations", import.meta.url).pathname);
    db.query("INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'race@x.io', 'x', 0)").run();
    db.close();

    const startAt = Date.now() + 400;
    const workers = Array.from({ length: 8 }, () =>
      Bun.spawn(["bun", new URL("./support/add-link-worker.ts", import.meta.url).pathname, file, "u1", "3", String(startAt)], { stdout: "pipe" }));
    const results = await Promise.all(workers.map(async (w) => (await new Response(w.stdout).text()).trim()));

    expect(results.filter((r) => r === "created")).toHaveLength(3);
    expect(results.filter((r) => r !== "created" && r !== "limit")).toEqual([]); // no SQLITE_BUSY, no crash
    const check = openDatabase(file);
    expect(check.query("SELECT COUNT(*) AS n FROM links WHERE owner_id = 'u1'").get()).toEqual({ n: 3 });
    check.close();
  } finally {
    for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
  }
}, 20_000);
