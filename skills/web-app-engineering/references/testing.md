# Testing with `bun test`

Phase 4 of `web-app-engineering`. Tests are how the scenario matrix becomes proof: every row names a test, and every test names its row. File paths refer to `assets/starter/`.

Contents: 1. Layers · 2. Red first · 3. HTTP tests · 4. Use-case tests · 5. React tests · 6. Independence · 7. Hard cases · 8. Commands

## 1. Layers

| Layer | Proves | Speed | Share |
|---|---|---|---|
| **HTTP** (real app, in-memory SQLite, random port) | routing, validation, auth, SQL, status codes, headers | ~5 ms each | most tests |
| **Use case** (fakes for ports) | branching logic, rare failures (collisions, timeouts) | < 1 ms | where HTTP can't reach |
| **Component** (happy-dom + Testing Library) | UI states, form errors, accessibility hooks | ~10 ms | each component with logic |
| **Browser walk-through** | the whole journey, layout, console errors | minutes | main journeys, at Phase 5 |

HTTP tests are the backbone: they exercise the real code and break only when behaviour changes, not when you refactor internals. A test suite made of mocks proves only that the mocks agree with each other.

## 2. Red first

1. Write the test for one matrix row, named after it: `test("another user cannot delete my link (S-03)", …)`.
2. Run it and read the failure. It should fail **for the reason you expect** (a `200` where you want a `404`), not with an import error or a typo. A test that has never failed may not be able to.
3. Write the least code that passes it, then the next row.

When fixing a bug, the first step is a test that reproduces it.

## 3. HTTP tests

`test/support/app.ts` boots the real app on `:memory:` SQLite and port 0, and returns a cookie-keeping client per simulated user:

```ts
let app: ReturnType<typeof startTestApp>;
beforeAll(() => { app = startTestApp(); });
afterAll(() => app.stop());

async function signedIn(email: string) {
  const call = app.client();
  expect((await call("/api/auth/signup", { method: "POST", json: { email, password: "correct horse battery" } })).status).toBe(201);
  return call;
}

test("another user can neither list nor delete my links (S-03)", async () => {
  const owner = await signedIn("owner@x.io");
  const intruder = await signedIn("intruder@x.io");
  const link = await (await owner("/api/links", { method: "POST", json: { url: "https://example.com" } })).json();
  expect((await (await intruder("/api/links")).json()).links).toEqual([]);
  expect((await intruder(`/api/links/${link.id}`, { method: "DELETE" })).status).toBe(404);
  expect((await (await owner("/api/links")).json()).links).toHaveLength(1);
});
```

**For each endpoint, at least:** the happy path; invalid input → `422` naming the field; anonymous → `401`; another user's record → `404` with the record untouched; plus every edge case its matrix rows list.

Use `redirect: "manual"` to assert on a `302`. Assert on status, the body shape and the side effect (the row really changed, or really didn't).

## 4. Use-case tests

For logic the HTTP layer can't easily trigger, give the use case fakes that implement its ports:

```ts
test("retries with a new code when the first one is taken (S-04)", async () => {
  const codes = ["taken", "fresh"];
  const repo: LinkRepository = {
    insert: async (_owner, link) => link.code !== "taken",
    listForOwner: async () => [], deleteOwned: async () => false, resolve: async () => null,
  };
  const links = makeLinks({ links: repo, newId: () => crypto.randomUUID(), newCode: () => codes.shift()!, now: () => 0 });
  expect((await links.create("u1", { url: "https://example.com" })).code).toBe("fresh");
});
```

**Inject time.** Use cases take `now: () => number`; tests pass a fixed clock and can move it forward to test expiry. For code that reads `Date` directly, `setSystemTime(new Date("2026-03-29T00:30:00Z"))` from `bun:test` pins it; call `setSystemTime()` afterwards to reset.

**Keep performance guards as tests:** the starter asserts that the list query's plan uses its index (`test/links.unit.test.ts`), and `performance.md` shows a query counter for N+1 guards.

## 5. React tests

Four pitfalls, each found while building the starter or in a benchmark run:

1. **Don't preload happy-dom for the whole suite.** `GlobalRegistrator.register()` replaces Bun's `fetch`, `Request` and `Response` with happy-dom's, and every HTTP test in the same process then fails with "Cross-Origin Request Blocked". Instead, import `web/test-dom.ts` **first** in each React test file and call `withDom()` at the top of the file.
2. **An import alone is not enough.** `bun test` runs every file in one process and evaluates a module once, so a helper that registers happy-dom on import and unregisters it after the file gives a DOM to the first React test file and `document is not defined` to the next. `withDom()` registers it again before each file and unregisters it after. A suite with one component test can't show this; the second one does.
3. **Set up user-event in each test**: `const user = setupUser()` (from `test-dom.ts`), then `user.type(...)`, `user.click(...)`. The direct calls (`userEvent.click`) can keep the document of an earlier file, which happy-dom has closed since, and fail with "Could not determine window of node". Likewise, use the queries `render()` returns, not `screen`, which binds to `document` when Testing Library is imported.
4. **Wrap a click whose handler awaits in `act()`**: `await act(() => user.click(button))`. It also flushes the state update that follows the awaited promise, so React doesn't print "not wrapped in act(...)".

```tsx
/// <reference lib="dom" />
import { setupUser, withDom } from "../test-dom";
import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";

withDom();
afterEach(cleanup);

test("shows the server's field error and keeps the input (S-02)", async () => {
  const user = setupUser();
  const onCreate = mock(async () => { throw new ApiError(422, [{ field: "url", detail: "Enter a full http:// or https:// address" }]); });
  const { getByLabelText, getByRole, findByRole } = render(<NewLinkForm onCreate={onCreate} />);
  await user.type(getByLabelText("Long URL"), "javascript:alert(1)");
  await act(() => user.click(getByRole("button", { name: "Shorten" })));
  expect((await findByRole("alert")).textContent).toBe("Enter a full http:// or https:// address");
  expect(getByLabelText("Long URL").getAttribute("aria-invalid")).toBe("true");
});
```

Query by role and label, the way a user and a screen reader find things. If `getByLabelText` can't find an input, neither can assistive technology.

## 6. Independence

**Every test creates its own data.** When the starter's tests were first written, three of them passed only in file order:

- two tests reused a user created by an earlier test;
- the login rate-limit test shared the per-IP counter (all tests come from `127.0.0.1`) with the other login tests.

`bun test --randomize` exposed all three. Run it once before calling a suite done. Give a test that depends on process state (rate limiters, caches, clocks) its own app instance.

## 7. Hard cases

**Concurrency.** Assert on the invariant (exactly K of N succeed, and the stored count is K), never on which request won. Two kinds of race test, and they prove different things:

- **In one process** (`Promise.all` over HTTP): checks status codes and messages under load. It can't catch a read-check-write bug, because `bun:sqlite` calls are synchronous: a handler with no `await` between its read and its write runs to completion before the next one starts.
- **Across processes**: this is what proves the database guard. Each worker is a separate `bun` process that opens the same file and starts at the same moment (the starter's `test/links.race.test.ts` and `test/support/add-link-worker.ts` are a complete, runnable example):

```ts
// test/race.process.test.ts
test("12 processes race for 3 spots; exactly 3 get one (S-16)", async () => {
  const file = join(tmpdir(), `race-${crypto.randomUUID()}.sqlite`);
  const classId = seedRace(file, { capacity: 3, members: 12 });  // the app's own migrate + inserts
  const startAt = Date.now() + 300;                              // all workers wait for this moment
  const workers = Array.from({ length: 12 }, (_, i) =>
    Bun.spawn(["bun", "test/support/book-worker.ts", file, String(classId), String(i + 1), String(startAt)], { stdout: "pipe" }));
  const results = await Promise.all(workers.map(async (w) => (await new Response(w.stdout).text()).trim()));
  expect(results.filter((r) => r === "booked")).toHaveLength(3);
  expect(results.filter((r) => r !== "booked" && r !== "full")).toEqual([]);  // no SQLITE_BUSY or crashes
  expect(bookedCount(file, classId)).toBe(3);
});

// test/support/book-worker.ts: one process, one attempt, through the real use case
const [file, classId, userId, startAt] = Bun.argv.slice(2);
const db = openDatabase(file!);                  // the app's own open: WAL and busy_timeout set
await Bun.sleep(Math.max(0, Number(startAt) - Date.now()));
const result = bookSpot(db, Number(userId), Number(classId));
console.log(result.ok ? "booked" : result.code);
```

**Then prove the test can fail.** Remove the guard (the `AND booked < capacity` condition and the `CHECK`), run the race test, watch it overbook, and put the guard back. A race test that still passes with the guard removed proves nothing; say which of your race tests caught the broken guard. The guarantee itself comes from the single conditional statement (`UPDATE … SET booked = booked + 1 WHERE id = $id AND booked < capacity`), not from a test passing once.

**Failures.** Wrap a real adapter so that one method throws, and assert a clean `500` with a reference and no internal detail (`test/http.test.ts › failures`). Silence the expected `console.error` inside that test only.

**Time zones and DST.** Test the boundaries: just before and after midnight in the user's zone, the night the clocks change (for example `2026-03-08` in `America/New_York`, `2026-03-29` in `Europe/London`), and a zone far from UTC (`Pacific/Auckland`, `Asia/Kolkata` at +05:30).

**Pagination.** Create page size + 5 rows, walk every page, and assert there are no gaps or repeats and the last cursor is `null`.

## 8. Commands

```bash
bun test                       # everything
bun test test/http.test.ts     # one file
bun test -t "S-03"             # by name: matrix ids make this useful
bun test --randomize           # find order-dependent tests
bun test --coverage            # find untested branches; use it to find gaps, not as a target
bun test --watch               # while building a slice
```
