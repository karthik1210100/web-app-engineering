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

Three realistic tasks, each run twice by the same model (Claude Opus 5.5) in separate agents: once with this skill and once without. A grader agent that didn't know which run was which copied each result into a fresh folder, ran its tests, and judged 41 checks against the code itself. It sent real attacks (SQL injection payloads, another user's order id, a tampered price, a rates provider that never answers) and raced bookings across processes.

| Test case | What it asks for | With the skill | Without |
|---|---|---|---|
| **Booking app from scratch** | A yoga studio's classes, accounts and bookings, with a race for the last spot and studio time (Asia/Kolkata) | 14 / 14 | 13 / 14 |
| **A feature in an existing app** | Due dates and a "Due soon" view for a team in Bengaluru, London and New York, in the app's own style | 12 / 12 | 12 / 12 |
| **Harden and speed up an API** | A shop API with 14 planted flaws: injection, IDOR, client-set prices, N+1, leaked stack traces … | 15 / 15 | 13 / 15 |
| **Total** | | **41 / 41** | **38 / 41** |

The runs without the skill missed three checks:
- the shop's order list stayed unbounded
- its findings report didn't say how each fix was verified
- the booking app's plain `bun test` failed 25 client tests, which needed a preload only its own script supplied

**Read the numbers honestly.**
- The model is already strong without the skill: 38 of the 41 checks passed both ways.
- The skill's gains are at the edges, plus work the checks don't count:
  - a design note with a numbered scenario matrix
  - p95 latencies measured against budgets
  - in the existing app, the main list's query plan left unchanged
- It costs more: about 62% more tokens per task (260k against 161k on average). Time was mixed: slower on two tasks, faster on one.
- There was one run per configuration, so read this as a direction, not proof.

**What the test changed in the skill:**
- **The bundled scanner was too noisy.** It raised 12 false "high" alarms on the runs without the skill and made the runs with it mark 7 safe lines as ignored. It now raises none on all six results and still flags every planted flaw. [`tests/preflight.test.ts`](tests/preflight.test.ts) keeps it that way: `bun test tests/`.
- **Race tests now run across processes.** An in-process race test still passed with the capacity guard removed, because `bun:sqlite` calls are synchronous. The skill now races separate processes and breaks the guard on purpose to show the test fails.
- **Reports and tests are held to stricter rules.** Reports must word every claim exactly as it was measured, and plain `bun test` must pass after a fresh install.

**Continuous checks.** [CI](.github/workflows/ci.yml) runs on every push and once a week:
- `bun test tests/`: the scanner's regression tests, and checks that SKILL.md's metadata, every file it points to and every eval case are well formed
- the starter's `bun run check`: typecheck, tests in random order, production build, plus `bun audit`
- each eval app's own tests and typecheck, so the starting point every eval run gets keeps working

The test cases live in [`skills/web-app-engineering/evals/`](skills/web-app-engineering/evals). To run them yourself with Claude Code: `claude plugin eval skills/web-app-engineering --allow-tools Write,Edit,Bash --scaffold`.

## License

[MIT](LICENSE)
