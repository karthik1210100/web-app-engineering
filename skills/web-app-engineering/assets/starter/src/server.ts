// Composition root: the one file that knows every concrete class. Run: bun src/server.ts
import { makeAuth } from "./application/auth";
import { makeLinks } from "./application/links";
import { loadConfig } from "./config";
import { bunPasswordHasher, hashToken, newShortCode, newToken } from "./infrastructure/crypto/secrets";
import { migrate, openDatabase } from "./infrastructure/sqlite/db";
import { SqliteLinkRepository, SqliteSessionRepository, SqliteUserRepository } from "./infrastructure/sqlite/repositories";
import { createApi } from "./http/app";
import { memoryRateLimiter } from "./http/rate-limit";
import { errorResponse } from "./http/respond";
import { staticSite } from "./http/static-site";

const config = loadConfig();
const db = openDatabase(config.databasePath);
migrate(db, new URL("../migrations", import.meta.url).pathname);

const now = () => Date.now();
const newId = () => Bun.randomUUIDv7();
const api = createApi({
  auth: makeAuth({ users: new SqliteUserRepository(db), sessions: new SqliteSessionRepository(db),
    hasher: bunPasswordHasher, newId, newToken, hashToken, now }),
  links: makeLinks({ links: new SqliteLinkRepository(db), newId, newCode: newShortCode, now, maxLinksPerUser: config.maxLinksPerUser }),
  loginLimiter: memoryRateLimiter({ limit: 10, windowMs: 15 * 60_000 }),
  publicOrigin: config.publicOrigin,
  production: config.production,
  now,
});

// Development: Bun bundles the page on the fly, with hot reload. Production: the
// prebuilt files, served with a CSP and cache headers.
const site = config.production ? staticSite(config.staticDir) : (await import("../web/index.html")).default;

const server = Bun.serve({
  port: config.port,
  development: !config.production && { hmr: true, console: true },
  maxRequestBodySize: 64 * 1024, // larger bodies get a 413 before any handler runs
  routes: { ...api, "/api/*": () => errorResponse(404, [{ detail: "Not found" }]), "/*": site },
  error(error) {
    console.error(error);
    return errorResponse(500, [{ detail: "Something went wrong" }]);
  },
});
console.log(`Listening on ${server.url}`);
