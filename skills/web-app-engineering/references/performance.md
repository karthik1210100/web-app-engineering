# Performance and scalability

Phases 3 and 5 of `web-app-engineering`. The rule: **measure, change one thing, measure again.** An optimization without a before-and-after number is a guess, and a guess often adds complexity for nothing.

Contents: 1. Budgets · 2. Finding the bottleneck · 3. Database · 4. Server · 5. Frontend (requests, bundle, LCP, INP, CLS) · 6. Measuring in the browser

## 1. Budgets

Write them in the design note before building; Phase 5 reports against them.

| Area | Default budget | How to measure |
|---|---|---|
| API reads | p95 ≤ 200 ms at the expected peak | `scripts/loadcheck.ts` |
| API writes | p95 ≤ 500 ms | `scripts/loadcheck.ts` |
| Errors under load | < 0.1 % | `scripts/loadcheck.ts` |
| Largest Contentful Paint | ≤ 2.5 s on a mid-range phone, 4G | Lighthouse, or the snippet in section 6 |
| Interaction to Next Paint | ≤ 200 ms | the Performance panel; `web-vitals` in production |
| Cumulative Layout Shift | ≤ 0.1 | the snippet in section 6 |
| JavaScript for the first route | ≤ 170 KB gzipped | `bun build --production`, then `gzip -9c <file> \| wc -c` |
| Queries per request | constant: never grows with the number of rows shown | a query-count test (section 3) |

## 2. Finding the bottleneck

1. **Reproduce with numbers:** `bun <skill>/scripts/loadcheck.ts http://localhost:3999/api/x --start "PORT=3999 bun run start" --concurrency 20 --duration 10 --budget-p95 200`. `--start` runs the server for the measurement and stops it afterwards, so no stray process holds the port; drop it to measure a server that is already running. Seed the row count your Phase 1 budget names: a load test on an empty table measures nothing, and one on ten times the real volume spends the time budget on setup.
2. **Split the time:** is it the database, an outbound call, CPU in JavaScript, or the network and bundle? Time each part with `performance.now()`, or log query durations in development.
3. **Fix the biggest share first.** It is usually a query: missing index, N+1, or no limit.
4. **Re-run the same command** and put both numbers in the report.

## 3. Database

**N+1 queries** are the most common slowdown: one query for the list, then one per row.

```ts
// N+1: 1 + N round trips
for (const order of orders) order.items = db.query("SELECT * FROM items WHERE order_id = $id").all({ id: order.id });

// Two queries, whatever N is
const ids = orders.map((o) => o.id);
const items = db.query(`SELECT * FROM items WHERE order_id IN (SELECT value FROM json_each($ids))`).all({ ids: JSON.stringify(ids) });
```

`json_each` passes a whole list as one parameter, so the SQL text stays fixed and parameterized. Postgres: `` sql`… WHERE order_id IN ${sql(ids)}` ``. A `JOIN` works too when the shape allows it.

**Prove it stays fixed:** count statement executions in a test, and assert that listing 50 rows costs the same as listing 5.

```ts
import type { Database } from "bun:sqlite";
/** Counts statement executions on a bun:sqlite Database. */
export function countQueries(db: Database): () => number {
  let count = 0;
  const query = db.query.bind(db);
  db.query = ((sql: string) => {
    const stmt = query(sql);
    return new Proxy(stmt, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (typeof value !== "function") return value;
        if (["all", "get", "run", "values", "iterate"].includes(String(prop)))
          return (...args: unknown[]) => { count++; return value.apply(target, args); };
        return value.bind(target);
      },
    });
  }) as typeof db.query;
  return () => count;
}
```

Install it before the app prepares its statements (right after `openDatabase` in the test setup).

**Indexes:** one for every hot `WHERE` + `ORDER BY`, equality columns first; check with `EXPLAIN QUERY PLAN` (look for `SEARCH … USING INDEX`, and no `SCAN` or `USE TEMP B-TREE FOR ORDER BY`). Keep the check as a test so a schema change can't silently undo it. Every index also costs on writes, so don't index what no query uses.

**Other habits:**
- select the columns you use, not `*`, on hot paths and wide tables;
- `LIMIT` every list; keyset pagination instead of `OFFSET` (see `architecture.md`);
- `db.query(sql)` caches the prepared statement in `bun:sqlite`; build SQL text once, not per call;
- batch many writes in one transaction: 1 000 inserts in a transaction take milliseconds, and 1 000 separate commits each wait for the disk;
- a hot counter (clicks, views) is one write per hit. At high volume, count in memory or Redis and flush periodically, accepting that a crash loses a few seconds of counts.

## 4. Server

- **Do slow work outside the request.** Email, image processing and AI calls go to a job (a `jobs` table polled by a worker is enough at small scale); the request answers `202` with a status URL.
- **Run independent awaits together:** `await Promise.all([a(), b()])`, not one after the other.
- **Timeouts on every outbound call** (`AbortSignal.timeout(ms)`), so one slow dependency can't hold every connection.
- **Stream large responses** (`new Response(Bun.file(path))` or a `ReadableStream`) instead of building them in memory.
- **Compression:** `Bun.serve` doesn't compress responses. The starter's production bundle is 309 KB of JavaScript and 94 KB gzipped, so let the TLS proxy or CDN compress, or precompress assets at build time.
- **Cache headers:** content-hashed assets get `Cache-Control: public, max-age=31536000, immutable`; the HTML gets `no-cache` (revalidate); private API responses get `no-store`. `staticSite()` in the starter sets all three.
- **More cores:** `Bun.serve({ reusePort: true })` lets several processes share a port on Linux; beyond one machine, run instances behind a load balancer. Both need a stateless server (see the scaling path in `architecture.md`).

## 5. Frontend

**Bundle size.** Check after every dependency you add:

```bash
bun build ./web/index.html --production --public-path=/ --outdir=dist/public
for f in dist/public/*.js; do echo "$f $(gzip -9c "$f" | wc -c) bytes gzipped"; done
```

- Heavy routes or widgets (charts, editors, maps) load on demand: `const Chart = lazy(() => import("./Chart"))` inside `<Suspense>`.
- Full zod adds about 22 KB gzipped to the browser bundle; `zod/mini` is about 6 KB for the same schemas. Use it for the shared contracts when the budget is tight; it works on the server too.
- Prefer the platform: `Intl.DateTimeFormat` and `Intl.NumberFormat` instead of date and number libraries; CSS instead of animation libraries.

**Requests.** The network is usually the slowest part of a page, so count requests before tuning renders:
- start independent requests together (`Promise.all`, or one endpoint that returns what the screen needs), never one after another;
- never one request per list item: return what each card needs with the list, or fetch the details for the visible items in one batched call;
- debounce requests driven by typing (about 250 ms) and abort the previous one, so a slow early response can't replace a newer one.

**LCP** (the main content appears quickly):
- the server answers fast; the page's first data request starts immediately (in the first effect, or kicked off before React renders);
- give hero images `fetchpriority="high"` and explicit dimensions; use modern formats (AVIF or WebP) at the displayed size;
- no render-blocking third-party scripts; `font-display: swap` for web fonts.

**INP** (the page responds to input quickly):
- keep event handlers short; move work longer than ~50 ms off the click path (`startTransition` for an expensive re-render, a Web Worker for computation);
- virtualize lists of more than a few hundred rows;
- put state in the lowest component that needs it, so typing in one field doesn't re-render the page. Reach for `memo` and `useMemo` after the Profiler shows a slow render, not before.

**CLS** (nothing jumps):
- `width` and `height` (or `aspect-ratio`) on every image and embed;
- reserve space for content that loads later (skeletons of the final size);
- never insert content above what the user is reading.

## 6. Measuring in the browser

With a browser tool or DevTools open on the production build (`NODE_ENV=production`), paste this in the console and reload:

```js
new PerformanceObserver((l) => console.log("LCP ms", Math.round(l.getEntries().at(-1).startTime)))
  .observe({ type: "largest-contentful-paint", buffered: true });
let cls = 0;
new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value; console.log("CLS", cls.toFixed(3)); })
  .observe({ type: "layout-shift", buffered: true });
```

Throttle the network ("Fast 4G") and the CPU (4× slowdown) to approximate a mid-range phone. In production, collect real-user numbers with the `web-vitals` package and send them to your analytics. Lab numbers on a fast laptop flatter every app.
