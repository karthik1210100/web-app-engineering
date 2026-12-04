<h1 align="center">🏗️ web-app-engineering</h1>

<p align="center"><strong>An agent skill that builds Bun + React web apps the way a senior engineer does: think first, prove everything.</strong></p>

<p align="center">
  <a href="https://github.com/karthik1210100/web-app-engineering/stargazers"><img src="https://img.shields.io/github/stars/karthik1210100/web-app-engineering?style=for-the-badge&logo=github&label=%E2%AD%90%20Star%20this%20repo&color=yellow" alt="Star this repo" /></a>
  &nbsp;
  <a href="https://github.com/karthik1210100/web-app-engineering/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/karthik1210100/web-app-engineering/ci.yml?branch=main&style=for-the-badge&label=CI" alt="CI status" /></a>
  &nbsp;
  <img src="https://img.shields.io/badge/format-SKILL.md-4f46e5?style=for-the-badge" alt="SKILL.md format" />
  &nbsp;
  <img src="https://img.shields.io/badge/stack-Bun%20%2B%20React-f472b6?style=for-the-badge" alt="Bun + React" />
  &nbsp;
  <img src="https://img.shields.io/badge/license-MIT-22c55e?style=for-the-badge" alt="MIT" />
</p>

<p align="center">
  <a href="#what-it-does">What it does</a> &middot;
  <a href="#the-workflow">Workflow</a> &middot;
  <a href="#whats-inside">What's inside</a> &middot;
  <a href="#quick-start">Quick start</a> &middot;
  <a href="#how-it-was-tested">How it was tested</a>
</p>

---

## What it does

Coding agents are quick to write an app's happy path and slow to ask what happens when two people book the last spot at once, when someone edits an id in a request, or when the list reaches 100 000 rows. This skill makes the agent answer those questions **before** writing code, then build in small slices that tests prove, then show evidence before it says "done".

Use it to build a new app, add a feature to an existing one, review or harden an app, or find out why one is slow. It triggers on requests like *"make me an app"*, *"add X to my app"*, *"is this production-ready?"*, *"why is it slow?"* or *"make it secure"*.

| Goal | What the skill makes the agent do |
|---|---|
| **Complete scenarios** | Walk a ten-category catalogue (input, identity, concurrency, volume, dependencies, UI states, lifecycle, abuse, operations) for every entry point, and give every row an expected behaviour, an enforcement point and a named test |
| **Security** | Map each entry point to the OWASP Top 10:2025, with a concrete Bun + React control and a test for each risk that applies |
| **Speed** | Set budgets (API p95, LCP/INP/CLS, bundle size), prove indexes with `EXPLAIN QUERY PLAN`, guard against N+1 with a query-count test, measure with a bundled load check |
| **Scalability** | Stateless processes, bounded lists, keyset pagination, invariants enforced by the database, and seams (ports) for moving to Postgres, Redis or several instances when a measured budget calls for it |
| **Maintainability and readability** | A one-way dependency rule, shared zod contracts, one error shape, factory-function use cases, and, in an existing codebase, *its* conventions over the skill's |
| **Deep analysis** | Pre-mortems, inversion, trade-off tables and decision records for the choices that are hard to reverse |

## The workflow

```
 0 Read        conventions, composition root, test baseline (or copy the starter)
 1 Frame       outcomes · actors (incl. the attacker) · budgets · assumptions
 2 Analyze     scenario matrix · OWASP threat model · failure modes · pre-mortem
 3 Design      boundaries · contracts · data and indexes · scale path · trade-offs
 4 Build       vertical slices, red → green → refactor, one slice at a time
 5 Verify      tests · types · build · preflight · security · speed · real use
 6 Report      coverage table · security results · measured numbers · decisions · known gaps
```

Depth scales with the task. A bug fix gets a five-row scenario list; a new app gets the full design note. Phase 5 always runs: the depth changes the paperwork, never the proof.

## What's inside

```
skills/web-app-engineering/
├── SKILL.md                    the workflow (~180 lines), with what to read for each task size
├── references/
│   ├── analysis.md             scenario catalogue, matrix format, STRIDE, failure modes, thinking tools
│   ├── architecture.md         layout, dependency rule, contracts, data, HTTP, frontend, scaling path
│   ├── security.md             OWASP Top 10:2025 → Bun + React controls, CSRF, SSRF, secrets, checklist
│   ├── performance.md          budgets, N+1, indexes, caching, bundle size, Core Web Vitals
│   └── testing.md              bun test layers, HTTP tests, fakes, React tests, concurrency, time zones
├── assets/
│   ├── design-note.md          the template for phases 1–3
│   └── starter/                a working Bun + React app to copy (accounts, one example feature, 25 tests incl. two cross-process races)
├── scripts/
│   ├── preflight.ts            grep-based risk scan: injection, mass assignment, open redirects, leaked errors, weak tokens, CORS *, N+1 loops …
│   ├── httpcheck.ts            what a browser and an attacker see: headers, cookie flags, cross-site writes, CORS, error bodies, body limit
│   ├── loadcheck.ts            latency check: p50/p95/p99, RPS, error rate, exits 1 over budget; --start runs the server for you
│   └── serve.ts                starts a server for the two checks above and always stops it
└── evals/                      six test cases, runnable with `claude plugin eval`
tests/                          tests for the three scripts (planted flaws they must catch, safe code they must not flag),
                                skill structure tests, and trigger-eval.json (20 requests the skill should and shouldn't load for)
.claude-plugin/                 plugin and marketplace manifests, so Claude Code can install it as a plugin
.github/workflows/ci.yml        runs on every push and weekly: the tests above, the starter's full check and HTTP check, the eval apps
```

**The starter** is the skill's patterns as running code, not a sketch: argon2id passwords, hashed session tokens, an HttpOnly SameSite cookie, a login rate limit per IP and per account, a CSRF check, ownership in every query, keyset pagination, a CSP on the page, a generic 500 with a reference id, a query-plan test, an N+1 guard, and a per-user limit enforced by a single conditional `INSERT` with a race test across eight processes. `bun run check` runs the typecheck, the tests in random order and the production build.

Every code example in the references was run against Bun 1.4.5, React 19 and zod 4 before it was written down. Some of what that turned up:

- Preloading happy-dom for the whole test suite replaces Bun's `fetch`, and every server test then fails.
- A Bun HTML-import route can't carry a CSP header.
- React 19 blocks `javascript:` URLs but renders `data:` URLs unchanged.
- `bun build` needs `--public-path=/` for deep links.

## Quick start

**1. Install** as a Claude Code plugin:

```
/plugin install web-app-engineering --marketplace karthik1210100/web-app-engineering
```

Or with the [`skills`](https://skills.sh) CLI, for other agents too:

```bash
npx skills add https://github.com/karthik1210100/web-app-engineering --skill web-app-engineering
```

Or copy the folder yourself: `cp -r skills/web-app-engineering ~/.claude/skills/` for Claude Code, or `.claude/skills/` inside a project so your team's agents share it.

**2. Ask for what you want**, for example *"build a booking app for my yoga studio with Bun and React"*, *"add due dates to our task app"* or *"our API is slow and a friend says it's insecure, fix what matters"*. The agent loads the skill from its description. To be sure it's used, say *"follow the web-app-engineering skill"*.

**3. Use the scripts on any Bun project:**

```bash
S=skills/web-app-engineering/scripts
bun $S/preflight.ts src web
bun $S/httpcheck.ts http://localhost:3999 --start "PORT=3999 bun run start" --write /api/items \
  --cookie-request "POST /api/auth/login" --cookie-body '{"email":"me@example.com","password":"…"}'
bun $S/loadcheck.ts http://localhost:3999/api/items --start "PORT=3999 bun run start" --concurrency 20 --duration 10 --budget-p95 200
```

`--start` runs the server for the check and stops it afterwards. Each script exits 1 on a failure, so it can gate CI. `loadcheck.ts` generates load and `httpcheck.ts` sends a cross-site write and an oversized body: point them only at servers you own.

## How it was tested

Six realistic tasks, each run three times by the same model (Claude Opus 5.5) in separate agents: with this skill (v1.1), with the previous version (v1.0), and with no skill. A grader agent saw the three results under neutral labels and judged each against the code itself. It reinstalled and ran the tests, removed guards to see whether the tests caught it, sent real attacks (SQL injection, another user's order, a tampered price, a cross-site POST) and ran three server processes against one database file.

| Test case | What it asks for | v1.1 | v1.0 | No skill |
|---|---|---|---|---|
| **Booking app from scratch** | A yoga studio's classes, accounts and bookings, with a race for the last spot and studio time | 15 / 15 | 15 / 15 | 15 / 15 |
| **A feature in an existing app** | Due dates and a "Due soon" view for a team in three time zones, in the app's own style | 12 / 12 | 12 / 12 | 10 / 12 |
| **Harden and speed up an API** | A shop API with 14 planted flaws: injection, IDOR, client-set prices, N+1, leaked stack traces … | 16 / 16 | 16 / 16 | 10 / 16 |
| **Review before launch** | A gift-card API with ten planted issues and two decoys; report only, no code changes | 15 / 15 | 14 / 15 | 15 / 15 |
| **Fix a janky product page** | Per-card requests, a request waterfall, stale search results, layout shift, keyboard access | 11 / 12 | 11 / 12 | 9 / 12 |
| **Scale to three processes** | Sessions, rate limits, counters, jobs and caches that lived in one process's memory | 10 / 10 | 10 / 10 | 9 / 10 |
| **Total** | | **79 / 80** | **78 / 80** | **68 / 80** |

What the runs without the skill missed:
- **The API:** it kept `Access-Control-Allow-Origin: *`, left the order list unbounded, had no test that counts queries, and had no cross-site check beyond the SameSite cookie (every cross-site order the grader sent went through). Its findings didn't say which test verifies each fix.
- **Due dates:** it accepted a fixed offset such as `+05:30` as a time zone, and one of its tests passed only in file order.
- **The product page:** plain `bun test` exited 1 on every run, from an error raised between tests, and two of its three UI states had no test.

**Read the numbers honestly.**
- The skill helps most when hardening or changing existing code. On a new app and on a review, the model already does well without it.
- v1.1 and v1.0 are one check apart. With one run per configuration, that difference is noise.
- **v1.1 is not cheaper.** It used 269k tokens per task on average, against 226k for v1.0 and 162k without a skill. Its runs still read every reference in full, because two phases said "read the reference" without pointing at the per-task reading list. That wording is fixed in this release, but no run has measured the fix yet.
- Times aren't comparable. The runs shared one machine, and six of the 18 were paused for about two hours by a usage limit and then resumed.
- In both rounds, the file that maps the grader's labels to configurations sat in a folder the graders could read. One grader noticed and said it graded the code only. The mapping now lives elsewhere.

**What this round changed in the skill:**
- **Two starter bugs**, each found independently by three runs:
  - several copies starting on one new database file failed (14 of 16 in a test), with "database is locked" or "table already exists";
  - the React test helper gave a DOM only to the first component test file.

  Both are fixed, and each has a test that failed first.
- **The scanner** no longer flags `Math.random()` used for retry jitter.
- **Five eval expectations** were tightened or clarified where a grader showed them to be ambiguous.

**The first round** (v1.0, three cases, with and without the skill) scored 41 / 41 against 38 / 41. It made the scanner quieter (12 false "high" alarms down to none), moved race tests across processes (an in-process race passed with the guard removed, because `bun:sqlite` calls are synchronous), and made reports word every claim as it was measured.

**Triggering.** Five descriptions were tried against 20 requests the skill should and shouldn't load for, three runs each. None loaded the skill for a request it shouldn't. None loaded it reliably for a request it should, either: about one run in ten, because the model often starts on a coding task without loading any skill. No rewrite did better on the held-out requests, so the description is unchanged. To be sure the skill is used, ask for it by name (see Quick start).

**Continuous checks.** [CI](.github/workflows/ci.yml) runs on every push and once a week:
- `bun test tests/`: the scanner's regression tests, and checks that SKILL.md's metadata, every file it points to and every eval case are well formed
- the starter's `bun run check`: typecheck, tests in random order, production build, plus `bun audit`
- each eval app's own tests and typecheck, so the starting point every eval run gets keeps working

The test cases live in [`skills/web-app-engineering/evals/`](skills/web-app-engineering/evals). To run them yourself with Claude Code: `claude plugin eval skills/web-app-engineering --allow-tools Write,Edit,Bash --scaffold`.

## License

[MIT](LICENSE)
