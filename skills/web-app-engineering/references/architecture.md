# Architecture: Bun + React

Phase 3 of `web-app-engineering`, and Phase 0 for a new app. Every pattern here runs in `assets/starter/`, a working app (auth, one example feature, 25 tests). Copy it rather than retyping these snippets.

Contents: 1. Layout · 2. The dependency rule · 3. Contracts and errors · 4. Data · 5. HTTP · 6. Frontend · 7. Scaling path (and what to move before a second process) · 8. Decision records

## 1. Layout

```
migrations/            001_init.sql, 002_….sql: append-only, applied in order
src/
  config.ts            the only reader of process.env; fails fast on a missing value
  shared/contracts.ts  zod schemas for every request and response, shared with the browser
  domain/              pure rules and types; no I/O (add it when rules outgrow the use cases)
  application/         use cases + ports (interfaces) + AppError
  infrastructure/      adapters that implement ports: sqlite/, crypto/, email/, …
  http/                routes, request parsing, error mapping, security headers
  server.ts            composition root: builds adapters, injects them, starts Bun.serve
web/
  index.html, main.tsx, App.tsx
  api/                 client.ts (the only fetch) + one file per resource
  components/          views; state lives in the nearest component that needs it
test/                  HTTP tests against the real app on an in-memory database
```

A new app: `cp -r <skill>/assets/starter my-app && cd my-app && bun install && bun test`, then replace the example `links` feature with the real first slice. In an existing app, keep its layout and move toward this one only where a change already touches the code.

## 2. The dependency rule

```
domain ← application ← infrastructure, http ← server.ts
```

Arrows point at what a module may import. Use cases import ports, never `bun:sqlite` or `Bun.serve`. Then:

- a use case is tested with a ten-line fake, with no database or server;
- SQLite becomes Postgres by writing one adapter, and no use case changes;
- a reader can find any rule by asking which layer owns it.

Check it with a grep, and add the grep to CI once the app has users:

```bash
grep -rnE "from \"bun:sqlite\"|Bun\.serve|process\.env" src/application src/domain   # expect nothing
grep -rn "process.env" src | grep -v "src/config.ts"                                # expect nothing
grep -rnE "fetch\(" web --include=*.tsx                                             # expect nothing: use web/api
```

Prefer factory functions over classes for use cases: `makeLinks(deps)` returns an object of functions, its dependencies are visible in one parameter, and there's no `this` to lose.

## 3. Contracts and errors

**One schema per request and response, in `src/shared/contracts.ts`.** The server parses requests with it and the browser parses responses with it, so the two sides can't disagree without a failing parse.

```ts
export const CreateLinkInput = z.object({
  url: z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).max(2048),
});
export type CreateLinkInput = z.infer<typeof CreateLinkInput>;
```

Rules for schemas: a `max` on every string and array; `z.coerce` only for query strings; `.trim()` and `.toLowerCase()` on identifiers like email; no `.passthrough()` on input.

**One error shape for every failure**, with the status code doing the classification:

```json
{ "errors": [{ "field": "url", "detail": "Enter a full http:// or https:// address" }] }
```

| Status | When |
|---|---|
| 400 | body isn't JSON |
| 401 | no valid session |
| 403 | signed in, but not allowed (or a cross-site request) |
| 404 | doesn't exist, **or belongs to someone else** |
| 409 | conflicts with existing state (taken email, full class, stale version) |
| 413 / 415 | body too large / wrong content type |
| 422 | well-formed but invalid fields |
| 429 | rate limited, with `Retry-After` |
| 500 | anything unexpected: a generic message plus a reference id; the detail goes to the log |

Use cases throw `AppError(kind, message, { field })`. One function in `src/http/respond.ts` maps kinds to statuses, so no use case knows about HTTP.

## 4. Data

**SQLite (`bun:sqlite`)** is the right default for one server: no network hop, and thousands of writes per second with WAL. Open it with:

```ts
const db = new Database(path, { create: true, strict: true }); // strict: $named params without the prefix in objects
db.run("PRAGMA busy_timeout = 5000");   // first: every statement after it waits for a lock instead of failing
db.run("PRAGMA journal_mode = WAL");    // readers don't block the writer (retried on SQLITE_BUSY: see § 7)
db.run("PRAGMA foreign_keys = ON");     // off by default in SQLite
db.run("PRAGMA synchronous = NORMAL");  // safe with WAL
```

**Let the database enforce invariants.** Application checks race and drift; constraints don't.

- `NOT NULL`, `UNIQUE`, `CHECK (length(url) <= 2048)`, `REFERENCES … ON DELETE CASCADE` (or `RESTRICT` where deleting the parent must fail).
- **Insert first, catch the unique violation** (`err.code === "SQLITE_CONSTRAINT_UNIQUE"`), then translate it to `AppError("conflict")`. A `SELECT` before the `INSERT` lets two requests both pass the check.
- **Capacity and counters change in one statement**: `UPDATE classes SET booked = booked + 1 WHERE id = $id AND booked < capacity`, then check `changes === 1`. Never read, compare in JavaScript, and write back.
- **Multi-row invariants go in a transaction**: `db.transaction(fn)()` commits on return and rolls back on a throw.

**Index every hot `WHERE` and `ORDER BY`**, columns in the order the query uses them, equality columns first:

```sql
CREATE INDEX links_owner_created ON links (owner_id, created_at DESC, id DESC);
```

Then prove it: `EXPLAIN QUERY PLAN <query>` should say `SEARCH … USING INDEX` (or `COVERING INDEX`), not `SCAN`, and no `USE TEMP B-TREE FOR ORDER BY`. The starter keeps this check as a test (`test/links.unit.test.ts`), so a schema change that breaks it fails CI.

**Bound every list with keyset pagination.** `OFFSET` reads and discards every skipped row, so page 1000 is slow; a keyset seek costs the same on every page:

```sql
SELECT id, code, url, clicks, created_at FROM links
WHERE owner_id = $owner AND (created_at, id) < ($at, $id)
ORDER BY created_at DESC, id DESC LIMIT $limit   -- ask for limit + 1 to learn whether a next page exists
```

The cursor is the last row's `(created_at, id)`, base64url-encoded; validate it when decoding.

**Ids:** `Bun.randomUUIDv7()` is time-ordered (good index locality) and unguessable enough for public URLs. Never expose an auto-increment id as the only thing protecting a record.

**Time:** store UTC epoch milliseconds (or `timestamptz` in Postgres); convert to a time zone only for display, or for rules like "today" that need one, and then name the zone explicitly. Store an IANA zone name (`Asia/Kolkata`), never an offset, for anything recurring.

A zone name from a browser or a request needs checking: `Intl.DateTimeFormat` also accepts offsets (`+05:30`) and any capitalization, and `Intl.supportedValuesOf("timeZone")` rejects older aliases browsers still send (`Asia/Calcutta`). Check the shape, then let `Intl` canonicalize it:

```ts
export function parseTimeZone(input: string): string | null {
  if (input.length > 64 || !/^(UTC|[A-Za-z]+(\/[A-Za-z0-9_+-]+)+)$/.test(input)) return null; // a name, not an offset
  try { return new Intl.DateTimeFormat("en-US", { timeZone: input }).resolvedOptions().timeZone; } catch { return null; }
}
```

**Money:** integer minor units plus a currency code; never floats.

**Migrations:** numbered SQL files, each applied once inside a transaction (`src/infrastructure/sqlite/db.ts`). Never edit a migration that has run anywhere; add a new one. For a column that must become `NOT NULL`, ship in steps: add it nullable, backfill, then add the constraint.

**Postgres (`Bun.sql`)** when you need several app servers, heavy concurrent writes, or managed backups. The tagged template parameterizes every value:

```ts
import { SQL } from "bun";
const sql = new SQL(config.databaseUrl, { max: 10, idleTimeout: 30, connectionTimeout: 5 });
const links = await sql`SELECT id, url FROM links WHERE owner_id = ${ownerId} ORDER BY created_at DESC LIMIT ${limit}`;
await sql.begin(async (tx) => { /* every query on tx is in one transaction */ });
```

`sql.unsafe(text)` exists for dynamic SQL; treat every use of it as a security review item. Write the Postgres adapter against the same port as the SQLite one, and run the same repository tests against both.

## 5. HTTP

`Bun.serve({ routes })` routes by path and method, with `req.params` and `req.cookies` typed. The starter puts every API route through one wrapper (`src/http/app.ts`) that:

1. refuses cross-site state-changing requests (CSRF; see `security.md`);
2. runs the handler, mapping any throw to the error shape;
3. adds the security headers and an `X-Request-Id`.

Also in `Bun.serve`:

- `maxRequestBodySize`: Bun answers `413` before your handler runs. The starter sets 64 KB; raise it per route only where uploads need it.
- `error(err)`: the last resort. Return the generic `500` body, never `err.message`.
- `"/api/*"` → a JSON `404`, so an unknown API path doesn't get the HTML app.
- **Development** serves the page from an HTML import (`import index from "../web/index.html"`) with hot reload. **Production** serves the prebuilt frontend through `staticSite()`, because an HTML-import route can't carry a CSP header.

## 6. Frontend

- **`web/api/client.ts` is the only `fetch`.** It parses every response with its contract schema and turns every failure into an `ApiError` with `status` and `fieldErrors()`. An `AbortError` passes through untouched, because a cancelled request isn't a failure to show.
- **One file per resource** (`web/api/links.ts`) exports typed functions. Components import these, never the client.
- **Model every screen's states explicitly:** `loading | error | empty | ready` as a discriminated union, so an impossible combination (loading *and* error) can't be represented.
- **Effects that fetch get an `AbortController`** and abort in the cleanup function; otherwise a slow response for an old view overwrites the current one.
- **Forms:** a `<label>` for every input; `aria-invalid` and an error with `role="alert"`; disable submit while pending, so a double click sends one request; keep what the user typed when the server rejects it.
- **Rendering user content:** JSX escapes text. `dangerouslySetInnerHTML` needs sanitized input (DOMPurify) and a comment explaining why. For user-supplied links, allow only `http:` and `https:` on the server. React 19 blocks `javascript:` URLs in `href`, but it renders `data:` URLs unchanged, so the server check is the one that counts.
- **When the app grows:** TanStack Query for server state (caching, dedupe, retries) and a router with lazy routes. Both are dependencies, so add them when the second screen needs them, not on day one.

## 7. Scaling path

Scale comes from removing bottlenecks you have measured, in this order:

| Signal | Change |
|---|---|
| A query's p95 is over budget | `EXPLAIN QUERY PLAN`, then add or fix the index, cut the N+1, select fewer columns |
| A list grows without bound | keyset pagination with a `max` on the limit |
| One request does slow work (email, image, AI call) | record it as a job row and process it outside the request; reply `202` |
| CPU is saturated on one core | `Bun.serve({ reusePort: true })` across processes (Linux), or several instances behind a load balancer |
| Several instances | move sessions and rate-limit counters out of process memory (sessions are already in the database; counters go to Redis with `INCR` + `EXPIRE`), and SQLite to Postgres |
| Hot reads that change rarely | cache with a short TTL and an explicit invalidation on write; measure the hit rate |

**Before a second process.** `reusePort`, a cluster or a load balancer turns every piece of process memory into a bug. Find each one and move it:

| In memory today | Breaks as | Move it to |
|---|---|---|
| sessions | users signed out when a request lands on another process | the database (the starter already does this) |
| rate-limit counters | the limit multiplied by the process count | a table with an atomic upsert, or Redis `INCR` + `EXPIRE` |
| counters and sequence numbers | duplicate order or invoice numbers | the database: `AUTOINCREMENT` or a sequence, with a `UNIQUE` constraint |
| timers and scheduled jobs | every process runs the job: emails sent N times | one runner: a lease row (`UPDATE jobs SET owner = $me, until = $t WHERE name = $n AND until < $now`), or a separate worker process |
| caches of data that can change | stale settings or prices in the other processes | read through to the database, or a short TTL or version check |
| WebSocket or SSE fan-out, in-process queues | messages reach only the clients of one process | a broker (Redis pub/sub) or a job table |
| files on local disk | missing on the other machines | object storage (S3-compatible) or a shared volume |

SQLite with several writer processes needs `PRAGMA journal_mode = WAL` and `PRAGMA busy_timeout = 5000`, or concurrent writes fail with `SQLITE_BUSY`. Startup is where it breaks first, because every process opens the file and migrates at the same moment. In a test of 16 processes starting on one new file, 14 failed until three things were fixed (all in the starter's `src/infrastructure/sqlite/db.ts`):

- **`busy_timeout` before anything else.** Set after `journal_mode`, a process that opens the file while another holds a lock fails at once with "database is locked".
- **Retry the switch to WAL on `SQLITE_BUSY`.** It needs an exclusive lock, and SQLite answers busy straight away rather than wait when two connections could deadlock on it, so `busy_timeout` doesn't cover it. WAL is stored in the file: once one process has switched it, the switch is a no-op for the rest.
- **Migrate in one `IMMEDIATE` transaction** that reads what has been applied after taking the write lock. Otherwise each process sees the same migration pending and the second fails with "table already exists".

Prove the move with a test that starts two or more real processes against one database file: the starter's `test/startup.race.test.ts` for startup, and `references/testing.md` § 7 for a write that must hold its invariant.

The seams that make each step cheap are already in the layout: ports for storage, a `RateLimiter` interface, config in one file, a stateless HTTP layer. Build those now; build the bigger implementations when a budget says so.

## 8. Decision records

For each hard-to-reverse choice (session mechanism, database, tenancy model, ID format), write in the design note:

```markdown
### D-3: Sessions in the database, not JWTs
- Options: database sessions · signed JWT in a cookie · third-party auth
- Chosen: database sessions, token hashed with SHA-256, 14-day expiry
- Because: logout and revocation are instant; one indexed lookup per request is cheap at our scale
- Revisit when: a non-browser client needs auth, or the lookup shows up in p95
```
