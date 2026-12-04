# Bun + React starter

A small, complete app to start from: email/password accounts, one example
feature (short links with click counts), and the boundaries, security controls
and tests that `web-app-engineering` describes. Replace the example feature with
your first real slice; keep the rest.

```bash
bun install
bun run dev          # http://localhost:3000, hot reload
bun test             # 25 tests: HTTP, use case, React, two cross-process races
bun run check        # typecheck + tests in random order + production build
```

Production:

```bash
bun run build                                         # frontend → dist/public
PUBLIC_ORIGIN=https://app.example.com bun run start   # serves the API and dist/public with a CSP
```

## Layout

| Path | Owns |
|---|---|
| `src/config.ts` | the only reader of `process.env` |
| `src/shared/contracts.ts` | zod schemas for every request and response, shared with the browser |
| `src/application/` | use cases (`auth.ts`, `links.ts`), ports, `AppError` |
| `src/infrastructure/` | SQLite repositories and migrations runner; password hashing and tokens |
| `src/http/` | routes, error mapping, CSRF check, security headers, rate limiter, static site |
| `src/server.ts` | composition root |
| `web/api/` | the only `fetch` in the browser, plus one file per resource |
| `web/components/` | React views |
| `test/` | HTTP tests on an in-memory database; `support/` has the app harness and a query counter |
| `migrations/` | numbered SQL, applied once each at startup |

## Replacing the example feature

1. Add `migrations/002_<name>.sql` with constraints and indexes.
2. Add schemas to `src/shared/contracts.ts`.
3. Add a port to `src/application/ports.ts`, a use case `src/application/<name>.ts`, and a repository.
4. Add routes in `src/http/app.ts` (wrap each handler in `handle(...)`), and wire it in `src/server.ts` and `test/support/app.ts`.
5. Add `web/api/<name>.ts` and the components.
6. Write the HTTP tests for each scenario first; delete the `links` files, routes and tests last.

## Security controls, and where they live

| Control | File |
|---|---|
| argon2id passwords, 256-bit session tokens stored as SHA-256 | `src/infrastructure/crypto/secrets.ts` |
| same error and timing for unknown email and wrong password | `src/application/auth.ts` |
| login rate limit per IP and per account | `src/http/app.ts`, `src/http/rate-limit.ts` |
| HttpOnly, SameSite=Lax, Secure (production) session cookie | `src/http/app.ts` |
| CSRF: `Sec-Fetch-Site` / `Origin` check, JSON-only bodies | `src/http/security.ts`, `src/http/respond.ts` |
| ownership in every query; 404 for other users' records | `src/infrastructure/sqlite/repositories.ts` |
| a per-user link limit (`MAX_LINKS_PER_USER`), checked and written in one statement | `src/infrastructure/sqlite/repositories.ts`, `test/links.race.test.ts` |
| validation with length limits; http(s)-only URLs | `src/shared/contracts.ts` |
| generic 500 with a reference id; no stack traces | `src/http/respond.ts` |
| 64 KB body limit, security headers, CSP on the page | `src/server.ts`, `src/http/security.ts`, `src/http/static-site.ts` |

## Scaling notes

The login rate limiter counts in process memory, so it is correct for one
instance. Everything else already holds across processes: the link limit is a
single conditional `INSERT`, and `test/links.race.test.ts` proves it with eight
worker processes on one database file. Before running several, move it to Redis behind the same
`RateLimiter` interface, and move SQLite to Postgres (`Bun.sql`) behind the
repository ports. Sessions are already in the database.
