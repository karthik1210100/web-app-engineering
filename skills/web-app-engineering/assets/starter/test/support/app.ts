// Boots the real app on an in-memory database and a random port.
import { makeAuth } from "../../src/application/auth";
import { makeLinks } from "../../src/application/links";
import type { LinkRepository } from "../../src/application/ports";
import { createApi } from "../../src/http/app";
import { memoryRateLimiter } from "../../src/http/rate-limit";
import { bunPasswordHasher, hashToken, newShortCode, newToken } from "../../src/infrastructure/crypto/secrets";
import { migrate, openDatabase } from "../../src/infrastructure/sqlite/db";
import { SqliteLinkRepository, SqliteSessionRepository, SqliteUserRepository } from "../../src/infrastructure/sqlite/repositories";
import { countQueries } from "./query-count";

export function startTestApp(overrides: { links?: (real: LinkRepository) => LinkRepository; now?: () => number; maxLinksPerUser?: number } = {}) {
  const db = openDatabase(":memory:");
  migrate(db, new URL("../../migrations", import.meta.url).pathname);
  const queries = countQueries(db);
  const now = overrides.now ?? (() => Date.now());
  const newId = () => Bun.randomUUIDv7();
  const realLinks = new SqliteLinkRepository(db);
  const api = createApi({
    auth: makeAuth({ users: new SqliteUserRepository(db), sessions: new SqliteSessionRepository(db),
      hasher: bunPasswordHasher, newId, newToken, hashToken, now }),
    links: makeLinks({ links: overrides.links ? overrides.links(realLinks) : realLinks, newId, newCode: newShortCode, now,
      maxLinksPerUser: overrides.maxLinksPerUser ?? 1000 }),
    loginLimiter: memoryRateLimiter({ limit: 10, windowMs: 15 * 60_000 }),
    publicOrigin: "http://app.test",
    production: false,
    now,
  });
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", maxRequestBodySize: 64 * 1024, routes: api });
  const base = server.url.href.replace(/\/$/, "");

  /** A tiny cookie-keeping client, one per simulated user. */
  function client() {
    let cookie = "";
    return async (path: string, init: RequestInit & { json?: unknown } = {}) => {
      const headers = new Headers(init.headers);
      if (cookie) headers.set("cookie", cookie);
      if (init.json !== undefined) headers.set("content-type", "application/json");
      const res = await fetch(base + path, { ...init, headers, redirect: "manual",
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body ?? null });
      const set = res.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0]!;
      return res;
    };
  }

  return { db, base, client, queries, stop: () => { server.stop(true); db.close(); } };
}
