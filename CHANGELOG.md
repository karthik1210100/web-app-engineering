# Changelog

## 1.1.0 — 2026-12-03

Sharper on reviews, more of Phase 5 done by scripts instead of by hand, and a starter that survives several copies starting at once.

### Added
- **`scripts/httpcheck.ts`**: one command checks what a browser and an attacker see:
  - CSP, framing, nosniff, referrer policy and HSTS;
  - cookie flags, cross-site writes, CORS for a foreign origin;
  - error bodies for a 404 and malformed JSON, and the request-size limit.

  With `--cookie-request`, it signs in first and every write check runs signed in. A cross-site refusal counts only when the site's own request gets through, so a 403 that just means "signed out" can't pass. It exits 1 on a failure. CI runs it against the starter's production build.
- **`--start` for `loadcheck.ts` and `httpcheck.ts`**: starts the server, waits until it answers, runs the check, then stops the whole process group and waits until every process in it is gone, even on Ctrl-C or when the terminal closes (`scripts/serve.ts`). A server that ignores SIGTERM is killed after 3 seconds. The `--duration` clock starts once the server answers. No stray server is left holding the port, and if another server already answers on that port, the check refuses to run instead of measuring the wrong app.
- **Three new scanner rules** in `preflight.ts`, each with fixtures it must flag and safe look-alikes it must not:
  - open redirects to a request-supplied target;
  - secrets compared with `===`;
  - fields copied from a raw request body (mass assignment).
- **Review mode** in SKILL.md, for "is it production-ready?":
  - no code changes;
  - probe scripts to confirm findings;
  - a report with a verdict, findings by severity, what was done well, and what wasn't checked.
- **Three new eval cases** (six in all):
  - `review-before-launch`: a gift-card API with ten planted issues and two decoys;
  - `fix-janky-product-page`: client N+1, a request waterfall, stale search results, layout shift, missing UI states, keyboard access, bundle bloat;
  - `scale-to-three-processes`: process-local sessions, rate limits, counters, jobs and caches, plus SQLite without WAL or busy_timeout.
- **A per-user link limit in the starter**: a single conditional `INSERT` in an `IMMEDIATE` transaction, proven by a race test with eight worker processes. The test fails when the guard is removed.
- **`references/architecture.md` § 7**: what process memory turns into a bug before a second process, and where each piece moves.
- **`references/performance.md` § 5**: request waterfalls, per-item requests and stale responses.
- **`tests/trigger-eval.json`**: 20 requests the skill should and shouldn't load for. Five descriptions were tried against them; none did better than the current one, so it is unchanged. Every description loaded the skill in only about one run in ten of the requests that should load it, and never for the others.
- **Plugin manifests** (`.claude-plugin/plugin.json`, `marketplace.json`), so it installs with `/plugin install`.

### Changed
- **The reading list per task size.** SKILL.md's depth table says which reference sections each task needs, and Phases 2 and 3 point to it, so a medium task need not load all five references (about 16k tokens). In the v1.1 benchmark the runs still read every file in full, because those phases said "Read `references/…`" without a qualifier; that wording is fixed, but no run has measured the fix yet.
- **A proportional performance gate.** A load test runs when speed is the request or a hot path is new or changed, seeded at the budgeted volume rather than ten times it.
- **Starter**: 25 tests (was 20), and `MAX_LINKS_PER_USER` in config.
- **Five eval expectations** reworded where an iteration-2 grader showed them to be ambiguous or too loose: a review finding's file and line must match the code, a race test must fail when its guard is removed, refusing a tampered price counts as safe, an atomic per-item claim counts as running a job once, and an explained interface change to an original test is allowed.

### Fixed
- **The starter failed when several copies started at once** on one new database file: in a test of 16 processes, 14 failed with "database is locked" or "table already exists". Three changes in `db.ts`, each found by a benchmark run and proven by `test/startup.race.test.ts`:
  - `busy_timeout` is now set before `journal_mode`;
  - the switch to WAL is retried on `SQLITE_BUSY`, which SQLite returns at once rather than wait;
  - all pending migrations run in one `IMMEDIATE` transaction, which reads what has been applied after taking the write lock.

  `references/architecture.md` §§ 4 and 7 teach the same.
- **The React test helper gave a DOM only to the first component test file.** `bun test` evaluates a module once per process, so the next file failed with `document is not defined`. The starter had only one component test, so nothing caught it. `web/test-dom.ts` now exports `withDom()`, which each file calls, and `setupUser()`, because user-event's direct calls kept the previous file's closed document. New `AuthForm` tests cover the second file. `references/testing.md` § 5 is updated.
- `preflight.ts` no longer flags `Math.random()` used for retry jitter or delays as a weak secret.
- `preflight.ts` false alarms found in the new cases:
  - the closing line of a multi-line query was read as opening a new template;
  - a `fetch` whose `signal` sits on a later line of the options object;
  - SQL built from a constant lookup table (`${SORT[key]}`);
  - an error's message sent from a handler whose parameter is typed as the app's own error (`err: HttpError`).

## 1.0.0 — 2026-12-02

First release: the six-phase workflow, five references, the starter app, `preflight.ts` and `loadcheck.ts`, three eval cases and CI.
