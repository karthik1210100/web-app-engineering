---
name: web-app-engineering
description: Plan, build, extend, review or harden a Bun + React web app the way a senior engineer would. Frame the problem, map every scenario and threat before coding, design clean boundaries, build in tested vertical slices, and prove security, performance and scalability before calling it done. Use this whenever the user asks to build, scaffold, add a feature to, refactor, review, secure, speed up or scale a web app, API or full-stack project on Bun (Bun.serve, bun:sqlite, Bun.sql, bun test) with a React frontend, even if they only say "make me an app", "add X to my app", "is this production-ready?", "why is it slow?" or "make it secure".
metadata:
  version: 1.1.0
---

# Web App Engineering (Bun + React)

An app that survives real users is the product of decisions made **before** the code: who uses it, what can go wrong, what it has to withstand. This skill makes those decisions explicit, then builds in small slices that a test proves one at a time. Six phases: **Frame → Analyze → Design → Build → Verify → Report**, after reading any code that already exists.

## Match the depth to the task

| Task | Example | Write down before coding | Read |
|---|---|---|---|
| Small | a bug, one endpoint, one component | a 5–10 row scenario list in your reply | the reference sections your change touches |
| Medium | a feature across API and UI | `assets/design-note.md` sections 1–5, kept short | `analysis.md` § 2, plus the sections of the other references your change touches |
| Large | a new app or subsystem, going multi-process | the full design note, plus a decision record for each hard-to-reverse choice | each reference as its phase comes |
| Review | "is it production-ready?", "review this" | nothing: the review report is the output | `analysis.md`, `security.md`, then the sections of the others the code needs |

Read the sections you need rather than every file: context spent on guidance that doesn't apply is context the task doesn't get. `grep -n '^## ' <skill>/references/*.md` lists every section with its line number, so you can read just that range. Every size still runs Phase 5 (a review runs the checks that need no code change). The depth changes the paperwork, never the proof.

## Phase 0: Read before you write

In an existing codebase, find its conventions and follow them. A second pattern beside the first is a maintenance bill.

```bash
cat package.json bunfig.toml tsconfig.json 2>/dev/null | head -80
ls src web public frontend test migrations 2>/dev/null
grep -rln "Bun.serve" --include=*.ts . | grep -v node_modules   # the composition root
bun test 2>&1 | tail -5                                          # the baseline
```

Write the baseline down: "no regressions" means the same tests still pass afterwards.

**For a new app**, start from the starter rather than a blank folder: `cp -r <skill>/assets/starter <app> && cd <app> && bun install && bun run check`. It is a working Bun + React app (accounts, one example feature, 25 tests including two cross-process race tests, CSP, CSRF check, rate limit) whose patterns `references/` explains. Keep its foundations and replace the example `links` feature with your first slice; its README lists the steps. `<skill>` is this skill's folder.

**Done when:** you can name the composition root, the data layer, the test command and the baseline result.

**For a review** (the user asked what is wrong, not for changes), keep the code as it is: no edits, no fixes. Run Phase 0, then Phase 2 against the code as written, and prove what you can: a probe script in a scratch folder (two concurrent requests, a crafted id, a 2 MB body) turns a suspicion into a finding. A pattern that looks risky but is safe in context is not a finding: judge what the code can actually do (where the value comes from, what it is used for), not what it resembles, and say why it is safe if a reader might worry. The scanner's hits are questions, not verdicts. Then write the review report in Phase 6.

## Phase 1: Frame

- **Outcomes.** What a user can do once this ships, as verbs with a number where one matters ("a visitor opens a short link and lands on the target in under 100 ms").
- **Actors.** Anonymous visitor, signed-in user, *another* user, admin, background job, third-party callback, and an **attacker**.
- **Budgets.** Write numbers, and mark guesses as assumptions:
  - scale: users, rows after a year, peak requests per second;
  - speed: API p95 ≤ 200 ms for reads and ≤ 500 ms for writes; LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 on a mid-range phone;
  - sensitivity: public data, accounts, personal data, or money.
- **Questions.** Ask only the ones whose answer changes the data model, the security model or the scope. For the rest, choose a sensible default and record it as an assumption.

**Done when:** outcomes, actors, budgets and assumptions are written down.

## Phase 2: Analyze scenarios, threats and failure modes

Finding a bug in a table costs minutes; finding it in production costs users. Read the parts of `references/analysis.md` your task size calls for (the table above), then:

1. **Scenario matrix.** Walk every category in the catalogue for each entry point (route, form, job, callback). One row per scenario: the expected behaviour, where it is enforced, and the test that proves it.
2. **Threat model.** Run each entry point through the OWASP Top 10:2025 lenses in `references/security.md`. Every risk that applies gets a control and a test.
3. **Failure modes.** For every dependency (database, external API, email, the browser's network) decide the timeout, the retry policy, the fallback, and the message the user sees.
4. **Pre-mortem.** "Three months from now this failed in production. What happened?" Each answer becomes a row.

**Done when:** every row has an expected behaviour, an enforcement point and a named test. No "TBD".

## Phase 3: Design

Read the sections of `references/architecture.md` your design touches (the table at the end), then decide and write down:

- **Boundaries.** `domain ← application (use cases + ports) ← infrastructure / http ← server.ts`; in the browser, `api client → hooks → components`.
- **Contracts.** Zod schemas in `src/shared/contracts.ts`, used by server validation and the client alike. One error shape, `{ errors: [{ field?, detail }] }`, with the right status code. In an existing app, extend the validation and error helpers it already has; a second validation style beside the first costs more than either one alone.
- **Data.** Constraints the database enforces (`NOT NULL`, `UNIQUE`, foreign keys, `CHECK`); an index for every `WHERE` and `ORDER BY` a hot query uses; a bound on every list; a transaction around every multi-row invariant.
- **Scale path.** What changes at 10× (a stateless process, sessions in the database, Postgres through `Bun.sql` behind the same repository port, rate limits in Redis). Build the seam now; build the bigger implementation when a measured budget is about to break.
- **Trade-offs.** For each hard-to-reverse choice: the options, why this one, and what would make you revisit it.

**Done when:** another engineer could build any slice from the design without asking you a question.

## Phase 4: Build in vertical slices

A slice is one group of matrix rows delivered end to end: migration → repository → use case → route → API client → UI → tests. Finish one before starting the next. Half-built layers for every feature are how projects stall.

For each slice:

1. Write the tests for its rows and watch them fail (**red**) for the reason you expect.
2. Write the least code that turns them green.
3. Refactor while green: domain names, one job per function, delete what isn't needed.

These rules hold in every slice. They are what reviews catch most:

- **Validate at the edge** with zod; inside, trust the typed values.
- **Authorize in the query**: `WHERE id = $id AND owner_id = $userId`, and answer `404` for other people's records.
- **Parameterize every SQL statement.** User input never becomes part of an SQL string.
- **One reader of the environment, one caller of the network.** Only `src/config.ts` reads `process.env`; only `web/api/client.ts` calls `fetch`.
- **Invariants live in the database**: `UNIQUE` and `CHECK` constraints, and single-statement conditional updates (`… SET booked = booked + 1 WHERE id = $id AND booked < capacity`). Reading, checking in JavaScript, then writing loses the race the first busy day.
- **Every outbound call has a timeout** (`AbortSignal.timeout(ms)`); retry only idempotent operations.
- **Translate errors at the boundary.** Users get a message they can act on, logs get the detail, and responses never carry a stack trace.

**Done when:** the slice's tests are green, the typecheck is clean, and earlier slices' tests still pass.

## Phase 5: Verify

Run every gate and keep the evidence (the command and its result) for the report. A gate you couldn't run is reported as not run, with the reason; it is never reported as passed.

| Gate | How |
|---|---|
| Tests | Plain `bun test` after a fresh `bun install`: all green, including the Phase 0 baseline. If some tests need a DOM or other setup, wire it in so the plain command works, because that is the command people and CI run. For React tests, that means a helper each test file imports first and calls, like the starter's `withDom()`, never a global happy-dom preload, which breaks the server tests (`references/testing.md` § 5). Then `bun test --randomize` once, to catch tests that pass only in file order. For each guard whose test passed on its first run, break the guard on purpose and confirm the test fails; a test you watched fail for the right reason has already proved itself |
| Types | `bunx tsc --noEmit`, or the project's typecheck script |
| Build | `bun build ./web/index.html --production --public-path=/ --outdir=dist/public` succeeds (`--public-path=/` keeps deep links working); first-route JS within budget |
| Preflight | `bun <skill>/scripts/preflight.ts src web`: fix every hit, or say why it is safe |
| HTTP | `bun <skill>/scripts/httpcheck.ts <url> --start "<command that starts the app>" --write <a POST route> --cookie-request "POST <sign-in route>" --cookie-body '<json>'`: page headers, cookie flags, cross-site writes, CORS, error bodies and the body limit in one run, instead of hand-written `curl` checks. A `WARN` means the route answered before the check could show; point it at a route that accepts the request |
| Security | each line of the checklist in `references/security.md`: pass, fixed, or n.a. with a reason |
| Performance | each list query's `EXPLAIN QUERY PLAN` shows an index and no temp sort, and queries per request don't grow with rows (a query-count test). Add a load test when speed is the request, or a hot path is new or changed (a list, a search, a page every visitor loads): seed the volume from your Phase 1 budget, not ten times it, then `bun <skill>/scripts/loadcheck.ts <url> --start "<command>" --budget-p95 <ms>`, which starts the server, measures and stops it. Otherwise say the load test wasn't needed and why |
| Real use | start the production build and walk the main journeys like a user: once keyboard-only, once at phone width (if the window can't be resized, say so). Read the console; errors from `chrome-extension://` belong to the browser's extensions, not the app. Without a browser, drive the same journeys over HTTP with `curl` |

**Done when:** every gate has evidence, and every failure is either fixed or listed as a known gap with its risk.

## Phase 6: Report

End with this structure:

```markdown
## What was built
## How to run it
## Scenario coverage      (matrix rows → test names; rows not covered, and why)
## Security               (each OWASP line: pass / fixed / n.a.)
## Performance            (measured numbers against the budgets)
## Decisions and trade-offs
## Known gaps and next steps
```

**For a review**, use this structure instead:

```markdown
## Verdict                (ready / ready after the critical items / not ready, in one paragraph)
## Findings               (most severe first: severity · where (file:line) · what can happen · the fix · how you confirmed it)
## What is already done well
## What I didn't check, and why
```

Severity: **Critical** means exploitable now against money, accounts or data; **High** is serious with one precondition; **Medium** is a real weakness or a scaling limit; **Low** is hygiene. A finding you couldn't confirm is labelled *suspected*.

Every number and claim in the report comes from a command you ran in this session, worded as exactly as what it measured. Say "worker processes", not "server processes", if that is what the test starts. If you say the tests were red first, name the ones that weren't. When a check was skipped, the report says so.

## Stop and ask

Check with the user before you:

- choose or change how people sign in (sessions or tokens, SSO, magic links) for an app with real users;
- store personal data or money, or delete or rewrite existing data;
- add a paid service, a heavy dependency, or infrastructure they must run (Redis, Postgres, a queue);
- settle a conflict between requirements that changes what users can do.

## Common mistakes this skill prevents

- Coding the happy path and learning about the edge cases from bug reports.
- Authorization in the UI only, so anyone who edits an id in a request reads someone else's data.
- Treating "scalable" as "microservices". Scale comes from stateless processes, indexed queries, bounded lists and clean seams.
- Optimizing by guesswork: memoizing components while an N+1 query costs 300 ms per page.
- A green test suite that never saw red, testing mocks instead of behaviour.
- Secrets shipped in the frontend bundle through a hard-coded key or `[serve.static] env = "inline"`.
- Calling it done without running the app.

## Reference files

| File | Read it |
|---|---|
| `references/analysis.md` | Phase 2 and reviews: the scenario catalogue (§ 2) is the part every medium task needs |
| `references/architecture.md` | Phase 3: layout and the dependency rule for a new app (§ 1–2), contracts (§ 3), data (§ 4), frontend (§ 6), more than one process (§ 7) |
| `references/security.md` | Phases 2 and 5 and reviews: the OWASP item for each risk you found, and the checklist at the end for Phase 5 |
| `references/performance.md` | when there is a budget to meet: database (§ 3), server (§ 4), frontend requests, bundle and Web Vitals (§ 5) |
| `references/testing.md` | Phase 4: HTTP tests (§ 3), React tests (§ 5), concurrency, time and pagination (§ 7) |
| `assets/design-note.md` | Phases 1–3: the template to fill in |
| `assets/starter/` | Phase 0 for a new app: the working app to copy; also a worked example of every pattern |
| `scripts/preflight.ts` | Phase 5 (and reviews): a grep-based risk scan; every hit is a question, not a verdict |
| `scripts/httpcheck.ts` | Phase 5: what a browser and an attacker see over HTTP (headers, cookies, cross-site writes, CORS, errors, body limit) |
| `scripts/loadcheck.ts` | Phase 5: p50/p95/p99 and error rate against a budget; `--start` runs the server for the check |
