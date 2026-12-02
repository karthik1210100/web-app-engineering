# Design note: <feature or app name>

<!-- Phases 1–3 of web-app-engineering. Keep it short: a table beats a paragraph.
     Medium task: sections 1–5. Large task: all of it. Save it as docs/design/<name>.md
     beside the code, and update it when a decision changes. -->

## 1. Outcomes

<!-- What a user can do once this ships, as verbs, with numbers where they matter. -->
- A member can book a class in two taps, and sees "Booked" within 300 ms.
- …

**Out of scope:** <!-- what this deliberately doesn't do, so nobody builds it by accident -->

## 2. Actors and budgets

| Actor | Can | Cannot |
|---|---|---|
| Anonymous visitor | | |
| Signed-in user | | another user's data |
| Admin / owner | | |
| Attacker | | |

| Budget | Target | Assumption? |
|---|---|---|
| Users / rows after a year | | |
| Peak requests per second | | |
| API p95 (reads / writes) | 200 ms / 500 ms | |
| LCP / INP / CLS | 2.5 s / 200 ms / 0.1 | |
| Data sensitivity | public · accounts · personal · money | |

**Assumptions** (defaults chosen instead of asking):
- A-1: …

## 3. Scenario matrix

<!-- Walk every category of the catalogue in references/analysis.md for each entry point. -->

| # | Scenario | Actor / input | Expected behaviour | Enforced in | Test |
|---|---|---|---|---|---|
| S-01 | | | | | |

**Categories with nothing to add, and why:** <!-- e.g. "Files: the feature takes no uploads." -->

## 4. Threats and failure modes

| OWASP | Risk here | Control | Test |
|---|---|---|---|
| A01 | | | |

| Dependency | Timeout | Retry | Fallback | User sees |
|---|---|---|---|---|
| | | | | |

**Pre-mortem:** "It failed in production three months from now, because…"
- …

## 5. Design

**Data** (tables, constraints, indexes, with the query each index serves):

```sql
```

**API** (method, path, request → response, error statuses):

| Method | Path | Request | Success | Errors |
|---|---|---|---|---|
| | | | | |

**Screens and states** (loading / empty / error / ready / partial):

**Slices, in build order** (each one end to end, with its matrix rows):
1. …

## 6. Decisions

### D-1: <choice>
- Options:
- Chosen:
- Because:
- Revisit when:

## 7. Verification (filled in at Phase 5)

| Gate | Command | Result |
|---|---|---|
| Tests | `bun test` | |
| Random order | `bun test --randomize` | |
| Types | `bunx tsc --noEmit` | |
| Build | `bun run build` | |
| Preflight | `bun <skill>/scripts/preflight.ts src web` | |
| Security checklist | references/security.md | |
| Performance | `EXPLAIN QUERY PLAN`; `loadcheck.ts` p95 | |
| Real use | journeys walked; console clean | |
