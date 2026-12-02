# Security: OWASP Top 10:2025 for Bun + React

Phases 2 and 5 of `web-app-engineering`. In Phase 2, run each entry point through these ten lenses and turn every risk that applies into a scenario row with a test. In Phase 5, report each line of the checklist at the end as **pass**, **fixed**, or **n.a.** with a reason. File paths refer to `assets/starter/`, where each control runs under test.

Contents: A01–A10 · CSRF · SSRF · Secrets · Checklist

## A01 Broken Access Control

The most common serious flaw, and the one a unit test of the happy path never finds.

- **Deny by default.** Every private route calls `requireUser(req)` first; a route that forgets it should fail a test, so write the anonymous-request test for each one.
- **Authorize in the query**, not after it:
  ```ts
  db.query("DELETE FROM links WHERE id = $id AND owner_id = $owner").run({ id, owner: userId }).changes === 1
  ```
  Fetch-then-check (`if (link.ownerId !== userId)`) works until someone adds a code path that forgets the check.
- **Answer 404, not 403, for other people's records**, so ids can't be probed for existence.
- **Never trust ids, roles or prices from the client.** Derive the owner from the session, roles from the database, prices from the catalogue.
- **Roles:** check them server-side in the use case (`if (user.role !== "owner") throw new AppError("forbidden", …)`). Hiding a button is UX, not security.
- **CORS:** a same-origin app (the API and the page on one origin) sends **no** CORS headers. Never pair `Access-Control-Allow-Origin: *` with cookies; if another origin truly needs access, echo it from an allowlist.
- **Test:** user B lists, reads, updates and deletes user A's record; each is refused, and A's record is unchanged.

## A02 Security Misconfiguration

- **Headers on API responses** (`src/http/security.ts`): `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cache-Control: no-store` for private data, and `Strict-Transport-Security` in production.
- **Headers on the HTML page.** A Bun HTML-import route (`"/*": index`) can't carry custom headers. In production, either serve the prebuilt frontend through `staticSite()` (`src/http/static-site.ts`, which adds a CSP with `frame-ancestors 'none'`), or set the headers at the TLS proxy. In development, Bun injects an inline script for hot reload, so apply the strict CSP in production only.
- **Errors reveal nothing:** a generic body with a reference id; the stack goes to the log. Set `Bun.serve({ error })` to the same generic body.
- **`development: false` in production** (the starter derives it from `NODE_ENV`); sourcemaps stay off in production builds unless you upload them privately to an error tracker.
- **Frontend env:** only `PUBLIC_*` variables may reach the bundle (`[serve.static] env = "PUBLIC_*"` in `bunfig.toml`). `env = "inline"` ships every variable, secrets included.
- **No default accounts or debug routes.** Grep for `/debug`, `/admin` without a role check, and seeded passwords before shipping.

## A03 Software Supply Chain Failures

- Commit `bun.lock`; CI runs `bun install --frozen-lockfile`, so a build can't silently pick up a new version.
- `bun audit` in CI; fix or document every high and critical advisory.
- Bun blocks dependency lifecycle scripts unless the package is in `trustedDependencies`. `bun pm untrusted` lists what was blocked; trust a package (`bun pm trust <pkg>`) only after reading its script.
- Before adding a dependency, ask whether 30 lines of your own code would do. Check its maintenance, downloads and install scripts, and prefer packages with no dependencies of their own.
- Third-party scripts in the page: self-host them, or pin them with Subresource Integrity (`integrity="sha384-…"`).

## A04 Cryptographic Failures

- **Passwords:** `Bun.password.hash(pw, { algorithm: "argon2id" })` and `Bun.password.verify(pw, hash)`. Never SHA-anything for passwords.
- **Tokens** (sessions, password reset, invitations): `crypto.getRandomValues(new Uint8Array(32))`, base64url-encoded. `Math.random()` is predictable; never use it for anything an attacker would like to guess.
- **Store tokens hashed:** SHA-256 (`new Bun.CryptoHasher("sha256")`) is right for high-entropy tokens, so a leaked database holds no live sessions.
- **Compare secrets in constant time:** `crypto.timingSafeEqual` from `node:crypto`, on equal-length buffers.
- **TLS everywhere** in production, with HSTS. Cookies get `Secure` in production.
- **Personal data:** collect only what a feature needs; know which columns hold it, so you can export or delete a user's data on request.

## A05 Injection

- **SQL:** parameters only. `bun:sqlite` with named parameters (`$owner`); `Bun.sql` tagged templates (`` sql`… WHERE id = ${id}` ``). For a dynamic `ORDER BY` or column, map user input through an allowlist:
  ```ts
  const SORT = { newest: "created_at DESC", clicks: "clicks DESC" } as const;
  const orderBy = SORT[q.sort as keyof typeof SORT] ?? SORT.newest; // user input never reaches the SQL text
  ```
  Treat every `sql.unsafe(…)`, template literal inside `db.query(…)`, and `+` beside SQL as a finding until proven safe.
- **XSS:** JSX escapes text. `dangerouslySetInnerHTML` only with DOMPurify-sanitized input. User-supplied URLs pass a server-side `http:`/`https:` check (React 19 blocks `javascript:` but not `data:`). The CSP is the second layer.
- **Shell:** Bun's `$` escapes interpolated values (`` $`convert ${file} out.png` ``). Never build a string for `sh -c`, and never pass user input as a command name.
- **Paths:** serve files from an allowlist built at startup (as `staticSite()` does), never `join(dir, userInput)`.
- **Headers and logs:** strip CR/LF from anything user-supplied that goes into a header; log user input as a JSON field, not by string concatenation.

## A06 Insecure Design

Design flaws can't be patched with a filter; they come out of Phase 2.

- **Abuse cases are scenario rows:** what happens when someone books every spot, creates 10 000 links a minute, or applies one coupon twice?
- **Limits on everything:** request body size (`maxRequestBodySize`), string lengths in schemas, page sizes, items per account, requests per minute.
- **Business invariants live in the database** (constraints, single-statement updates), so concurrency can't break them.
- **Idempotency for writes clients retry:** an `Idempotency-Key` header stored with a unique index; a repeat returns the first response.

## A07 Authentication Failures

- **Passwords:** at least 10 characters, at most 128; no composition rules (NIST SP 800-63B). Optionally reject known-breached passwords.
- **One message for "no such user" and "wrong password"**, and the same response time: verify against a dummy hash when the user doesn't exist (`src/application/auth.ts`).
- **Rate-limit login per IP and per account** (`429` with `Retry-After`). In memory for one process; with several instances, count in Redis (`INCR key`, then `EXPIRE key <window>` when the count is 1).
- **Session cookie:** `HttpOnly; Secure; SameSite=Lax; Path=/` with an expiry. With Bun: `req.cookies.set("sid", token, { httpOnly: true, secure, sameSite: "lax", path: "/", expires })`.
- **A new session on every login**, so a session fixed before login is worthless. Delete it server-side on logout. Delete all of a user's sessions when their password changes.
- **Sessions in the database** (hashed token, expiry, user id) can be revoked instantly. A JWT can't be revoked before it expires; choose it only for a stated reason.
- **Password reset:** a single-use random token, hashed at rest, valid for minutes, and the same response whether the email exists or not.

## A08 Software or Data Integrity Failures

- **Webhooks:** verify the provider's signature on the raw body before parsing, with a timestamp window against replays; deduplicate by event id.
- **Untrusted JSON:** parse it with a zod object schema, which drops unknown keys. Never deep-merge user input into objects (`__proto__`, `constructor`).
- **Client-computed values** (totals, prices, permissions) are recomputed on the server.
- **Deploys:** CI builds from the lockfile; no `curl | sh` of unpinned scripts in build steps.

## A09 Security Logging and Alerting Failures

- **Structured JSON logs** with the request id on every line (`X-Request-Id` is returned to the client, so a user's error report leads straight to the log).
- **Log security events:** login success and failure, rate-limit hits, permission denials, password changes, admin actions. Include who, what, when and the request id.
- **Never log** passwords, tokens, session ids, full card numbers or whole request bodies.
- **Alert on rates, not single events:** a spike in `401`, `403`, `429` or `5xx`.

## A10 Mishandling of Exceptional Conditions

- **Fail closed:** if the permission check throws, the answer is "no". A missing config value stops startup (`loadConfig()`), not the first request that needs it.
- **Catch at the boundary, once:** one wrapper maps errors to responses. Inner code throws typed errors and doesn't swallow them.
- **Await every promise**, or deliberately hand it to a job runner. A floating promise's error goes nowhere.
- **Timeouts on every outbound call:** `fetch(url, { signal: AbortSignal.timeout(3000) })`. Retry only idempotent calls, with jittered backoff and a cap.
- **Transactions roll back on error**, so a half-applied change can't persist.
- **Test the unhappy paths:** a dependency that throws, times out, or returns garbage. The response is a clean `5xx` with a reference, and the data stays consistent.

## CSRF

With cookie sessions, a malicious site can make the victim's browser send requests with the victim's cookie. Layered defence, as in `src/http/security.ts`:

1. `SameSite=Lax` cookies: not sent on cross-site `POST`s.
2. Refuse state-changing requests whose `Sec-Fetch-Site` isn't `same-origin` (or `none`), or, when that header is missing, whose `Origin` isn't the app's own origin.
3. Accept only `application/json` bodies; a plain HTML form can't send them cross-site.

For classic HTML form posts (no JSON), add a token: `Bun.CSRF.generate(secret, { expiresIn })` and `Bun.CSRF.verify(token, { secret })`. Pass the secret from config, because the default is random per process and breaks across restarts and instances.

## SSRF

This applies when the server fetches a URL that a user supplied (link previews, webhooks they register, imports from a URL):

- allowlist the hosts if the feature allows it;
- otherwise resolve the host and refuse loopback, private, link-local and metadata addresses (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`), with `redirect: "manual"` so each redirect is checked again;
- a timeout and a response size cap on every such fetch;
- the strongest option: an egress proxy that enforces the rules for every outbound request.

A hostname regex isn't enough; DNS can point any name at an internal address.

## Secrets

- In environment variables, read only by `src/config.ts`; never in the repository, the bundle or a log.
- `.env*` in `.gitignore`. Commit a `.env.example` with names and no values.
- Rotate any secret that has ever been committed. Deleting the commit doesn't un-leak it.

## Checklist (Phase 5)

Report each line as **pass**, **fixed** or **n.a. (reason)**:

- [ ] A01: every private route refuses anonymous requests; cross-user read, update and delete tests exist; ownership is in the query.
- [ ] A02: API and page security headers present; no stack traces or internal messages in any response; no secrets in the bundle.
- [ ] A03: lockfile committed; `bun audit` clean or each advisory documented; no unreviewed trusted lifecycle scripts.
- [ ] A04: argon2id passwords; tokens from `crypto.getRandomValues`, hashed at rest; HTTPS and `Secure` cookies in production.
- [ ] A05: no SQL text built from input (`bun <skill>/scripts/preflight.ts` is clean); no unsanitized HTML; URL schemes allowlisted.
- [ ] A06: limits on body size, string length, page size and request rate; invariants enforced in the database.
- [ ] A07: same error and timing for unknown users; login rate limit; HttpOnly SameSite cookie; new session on login; logout revokes.
- [ ] A08: webhook signatures verified; untrusted JSON parsed by a schema; server recomputes client values.
- [ ] A09: security events logged with request ids; no secrets in logs.
- [ ] A10: timeouts on outbound calls; failures return a clean `5xx` and leave data consistent; startup fails fast on bad config.
