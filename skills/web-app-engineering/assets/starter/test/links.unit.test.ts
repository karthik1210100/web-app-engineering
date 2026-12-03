import { expect, test } from "bun:test";
import { makeLinks } from "../src/application/links";
import type { Link, LinkRepository } from "../src/application/ports";
import { migrate, openDatabase } from "../src/infrastructure/sqlite/db";

test("retries with a new code when the first one is taken (S-04)", async () => {
  const codes = ["taken", "fresh"];
  const saved: Link[] = [];
  const repo: LinkRepository = {
    insert: async (_owner, link) => { if (link.code === "taken") return "code_taken"; saved.push(link); return "created"; },
    listForOwner: async () => [], deleteOwned: async () => false, resolve: async () => null,
  };
  const links = makeLinks({ links: repo, newId: () => crypto.randomUUID(), newCode: () => codes.shift()!, now: () => 0, maxLinksPerUser: 10 });
  expect((await links.create("u1", { url: "https://example.com" })).code).toBe("fresh");
  expect(saved).toHaveLength(1);
});

test("the owner's list query is an index seek, not a table scan (P-01)", () => {
  const db = openDatabase(":memory:");
  migrate(db, new URL("../migrations", import.meta.url).pathname);
  const plan = db.query(`EXPLAIN QUERY PLAN SELECT id FROM links WHERE owner_id = $o AND (created_at, id) < ($at, $id)
                         ORDER BY created_at DESC, id DESC LIMIT 21`).all({ o: "u", at: 1, id: "x" }) as { detail: string }[];
  const detail = plan.map((r) => r.detail).join(" | ");
  expect(detail).toContain("USING COVERING INDEX links_owner_created");
  expect(detail).not.toContain("TEMP B-TREE"); // no sort step
});
