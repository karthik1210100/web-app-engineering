# Analysis: scenarios, threats, failure modes

Phase 2 of `web-app-engineering`. The goal is a table in which every way the feature can be used, misused or broken has a decided behaviour and a test. Most production bugs are a scenario nobody wrote down.

Contents: 1. The matrix · 2. Scenario catalogue · 3. Threat model · 4. Failure modes · 5. Thinking tools

## 1. The matrix

One table per feature. Number the rows so tests and the report can cite them.

| # | Scenario | Actor / input | Expected behaviour | Enforced in | Test |
|---|---|---|---|---|---|
| S-01 | Create a link | signed-in user, valid https URL | `201`, link listed first | `CreateLink` use case | `links.http.test.ts › creates a link (S-01)` |
| S-02 | Create a link with `javascript:alert(1)` | signed-in user | `422` on `url` | `HttpUrl` schema | `… rejects non-http schemes (S-02)` |
| S-03 | Delete another user's link | user B, A's link id | `404`; A's link untouched | repository `WHERE id AND owner_id` | `… cannot delete others' links (S-03)` |

A row is finished when all six cells are filled. "Enforced in" names the one place that owns the rule. If two places own it, they will drift apart.

## 2. Scenario catalogue

Walk every category for every entry point. Skip a category only when it truly can't apply, and say so in one line.

**Happy paths.** Each actor's main journey, start to finish, including the first time (no data yet) and the hundredth.

**Input.** Each field, one at a time:
- missing, `null`, empty string, only whitespace, the wrong type (`"12"` for 12, an array for an object);
- too long (set a max for every string), Unicode, emoji, right-to-left text, leading/trailing spaces, different case (emails);
- numbers: 0, negative, fractional where an integer is expected, very large, `NaN`;
- dates: past or future when only one is allowed, time-zone offsets, DST changes, Feb 29, end of month;
- money: integer minor units only, rounding, currency mismatch;
- URLs: `javascript:` and `data:` schemes, internal addresses (`localhost`, `169.254.169.254`, `10.x`) if the server fetches them;
- files: oversize, a type that lies about itself, an image carrying metadata;
- the request itself: malformed JSON, an oversized body, unknown extra fields, duplicate query parameters.

**Identity and permission.**
- anonymous, an expired session, a valid session for a deleted or suspended user;
- the right user, *another* user (IDOR: change the id in the URL or body), another tenant, an admin;
- a role change while a session is open.

**State and concurrency.**
- double submit, two tabs, two devices;
- a race on a unique value (two people claim the same username);
- a lost update (two edits of one record: use a `version` column or `updated_at` check);
- a retry after a timeout: was the first attempt applied? (idempotency key);
- out-of-order events, a stale cache after a write.

**Volume.**
- empty list, one item, exactly the page size, page size + 1, 10 000 items;
- a huge payload in, a huge payload out, a slow client.

**Dependencies.**
- database slow, locked or down;
- external API timeout, `5xx`, `429`, malformed response, success arriving after the timeout;
- partial failure halfway through a multi-step operation (transaction, or record intent first and complete it later);
- clock skew between machines.

**Browser and UI.**
- loading, empty, error, success, and partial states for every screen;
- offline or slow network, refresh in the middle of a form, the back button, a deep link straight to an inner page;
- keyboard only, a screen reader, a 360 px wide screen, 200% zoom, long translated text, reduced motion.

**Lifecycle.**
- first run with an empty database, upgrading existing data through a migration;
- deletion: soft or hard, what cascades, what must be kept for audit, what a user can export;
- expiry: sessions, reset tokens, invitations, short links.

**Abuse.**
- brute force (login, codes), account enumeration (different messages for "no such user" and "wrong password");
- spam and scraping (rate limits per IP and per account), resource exhaustion (giant regex input, deep JSON, unbounded `limit=`);
- business-logic abuse: a client-sent price, a negative quantity, applying one coupon twice.

**Operations.**
- a deploy in the middle of a request, a rollback to the previous release with the new schema in place;
- a missing or wrong config value at startup (fail fast with a clear message);
- enough logging to answer "what happened to request X?" at 3 a.m., with no secrets in it.

## 3. Threat model

For each entry point, ask the six STRIDE questions and map each answer to a control from `security.md`:

| Question | Typical control |
|---|---|
| **Spoofing**: can someone act as someone else? | sessions, password hashing, login rate limits (A07) |
| **Tampering**: can someone change data they shouldn't? | validation, authorization in the query, CSRF defence (A01, A05) |
| **Repudiation**: could we prove who did what? | audit log of security-relevant actions (A09) |
| **Information disclosure**: can someone read what they shouldn't? | owner-scoped queries, generic errors, no secrets in logs or bundles (A01, A02, A04) |
| **Denial of service**: can someone exhaust us? | body size limits, pagination caps, rate limits, timeouts (A06, A10) |
| **Elevation of privilege**: can a user become an admin? | server-side role checks, deny by default (A01) |

## 4. Failure modes

One row per dependency:

| Dependency | Timeout | Retry | Fallback | User sees |
|---|---|---|---|---|
| SQLite | `busy_timeout = 5000` | no (fix the contention) | none | "Something went wrong, please try again" + request id |
| Email API | 5 s | 3× with jittered backoff, from a job | queue and send later | "We'll email you shortly" |
| Place lookup | 3 s | no (user is waiting) | show the result without enrichment | the result, marked "details unavailable" |

Retry only operations that are safe to repeat (reads, or writes with an idempotency key). Retrying a charge without one is how customers get billed twice.

## 5. Thinking tools

- **Pre-mortem.** Assume it failed in production; list the reasons. Each one becomes a matrix row or a monitoring alert.
- **Invert.** "How would I break this?" Answer as the attacker, the impatient user, and the overloaded server.
- **Five whys.** For a bug, ask why until you reach a cause you can fix with a test, not a symptom you can only patch.
- **Trade-off table.** Options × (benefit, cost, risk, cost to reverse). Choose the cheapest option that meets the budgets; prefer the reversible one when it's close.
- **Smallest proof.** When unsure whether something works (a library, an index, a browser behaviour), write a ten-line experiment before building on the assumption.
