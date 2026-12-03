import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { startTestApp } from "./support/app";

let app: ReturnType<typeof startTestApp>;
beforeAll(() => { app = startTestApp(); });
afterAll(() => app.stop());

async function signedIn(email: string) {
  const call = app.client();
  const res = await call("/api/auth/signup", { method: "POST", json: { email, password: "correct horse battery" } });
  expect(res.status).toBe(201);
  return call;
}

describe("auth", () => {
  test("signup sets an HttpOnly, SameSite session cookie (S-10)", async () => {
    const res = await app.client()("/api/auth/signup", { method: "POST", json: { email: "a@x.io", password: "correct horse battery" } });
    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie")).toMatch(/^sid=[\w-]{43}; .*HttpOnly.*SameSite=Lax/);
  });

  test("a second signup for the same email, in any case, is a 409 on email (S-11)", async () => {
    await signedIn("dup@x.io"); // each test makes its own data, so any order passes
    const res = await app.client()("/api/auth/signup", { method: "POST", json: { email: " DUP@X.io", password: "correct horse battery" } });
    expect(res.status).toBe(409);
    expect((await res.json()).errors[0].field).toBe("email");
  });

  test("wrong password and unknown email get the same answer (S-12)", async () => {
    await signedIn("known@x.io");
    const wrong = await app.client()("/api/auth/login", { method: "POST", json: { email: "known@x.io", password: "not the password" } });
    const unknown = await app.client()("/api/auth/login", { method: "POST", json: { email: "nobody@x.io", password: "not the password" } });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  test("the 11th login attempt in the window is a 429 with Retry-After (S-13)", async () => {
    // Its own app: the limiter counts per IP, and every test shares 127.0.0.1.
    const fresh = startTestApp();
    const call = fresh.client();
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await call("/api/auth/login", { method: "POST", json: { email: "victim@x.io", password: "guess number " + i } })).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    fresh.stop();
  });

  test("an anonymous request to a private endpoint is a 401 (S-14)", async () => {
    expect((await app.client()("/api/links")).status).toBe(401);
  });
});

describe("links", () => {
  test("rejects javascript:, internal and malformed URLs on the url field (S-02)", async () => {
    const call = await signedIn("b@x.io");
    for (const url of ["javascript:alert(1)", "http://localhost:3000/admin", "not a url", "x".repeat(3000)]) {
      const res = await call("/api/links", { method: "POST", json: { url } });
      expect(res.status).toBe(422);
      expect((await res.json()).errors[0].field).toBe("url");
    }
  });

  test("creates a link that redirects and counts the visit (S-01, S-05)", async () => {
    const call = await signedIn("c@x.io");
    const link = await (await call("/api/links", { method: "POST", json: { url: "https://example.com/a" } })).json();
    const visit = await app.client()(`/s/${link.code}`);
    expect(visit.status).toBe(302);
    expect(visit.headers.get("location")).toBe("https://example.com/a");
    const page = await (await call("/api/links")).json();
    expect(page.links[0]).toMatchObject({ code: link.code, clicks: 1 });
  });

  test("an unknown short code is a 404 (S-06)", async () => {
    expect((await app.client()("/s/nope0000")).status).toBe(404);
  });

  test("another user can neither list nor delete my links (S-03)", async () => {
    const owner = await signedIn("d@x.io");
    const intruder = await signedIn("e@x.io");
    const link = await (await owner("/api/links", { method: "POST", json: { url: "https://example.com/d" } })).json();
    expect((await (await intruder("/api/links")).json()).links).toEqual([]);
    expect((await intruder(`/api/links/${link.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await (await owner("/api/links")).json()).links).toHaveLength(1);
  });

  test("pages through 25 links with a cursor, no gaps or repeats (S-07)", async () => {
    const call = await signedIn("f@x.io");
    for (let i = 0; i < 25; i++) await call("/api/links", { method: "POST", json: { url: `https://example.com/${i}` } });
    const first = await (await call("/api/links?limit=20")).json();
    const second = await (await call(`/api/links?limit=20&cursor=${first.nextCursor}`)).json();
    expect(first.links).toHaveLength(20);
    expect(second.links).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect(new Set([...first.links, ...second.links].map((l: { id: string }) => l.id)).size).toBe(25);
  });

  test("listing costs the same number of queries for 2 links as for 20 (P-02)", async () => {
    const call = await signedIn("n1@x.io");
    const cost = async () => { const before = app.queries(); await call("/api/links"); return app.queries() - before; };
    for (let i = 0; i < 2; i++) await call("/api/links", { method: "POST", json: { url: `https://example.com/${i}` } });
    const small = await cost();
    for (let i = 0; i < 18; i++) await call("/api/links", { method: "POST", json: { url: `https://example.com/${i}` } });
    expect(await cost()).toBe(small);
  });

  test("a user can keep at most the link limit; deleting one frees a slot (S-09)", async () => {
    const limited = startTestApp({ maxLinksPerUser: 2 });
    try {
      const call = limited.client();
      expect((await call("/api/auth/signup", { method: "POST", json: { email: "limit@x.io", password: "correct horse battery" } })).status).toBe(201);
      const add = () => call("/api/links", { method: "POST", json: { url: "https://example.com" } });
      const first = await (await add()).json() as { id: string };
      expect((await add()).status).toBe(201);
      const third = await add();
      expect(third.status).toBe(409);
      expect(await third.json()).toEqual({ errors: [{ detail: "You can keep up to 2 links. Delete one to add another." }] });
      await call(`/api/links/${first.id}`, { method: "DELETE" });
      expect((await add()).status).toBe(201);
    } finally { limited.stop(); }
  });

  test("caps the page size at 100 (S-08)", async () => {
    const call = await signedIn("g@x.io");
    expect((await call("/api/links?limit=100000")).status).toBe(422);
  });
});

describe("request hygiene", () => {
  test("refuses a cross-site POST even with a valid cookie (S-20)", async () => {
    const call = await signedIn("h@x.io");
    const res = await call("/api/links", { method: "POST", json: { url: "https://example.com" }, headers: { origin: "https://evil.example" } });
    expect(res.status).toBe(403);
  });

  test("answers 415 for a non-JSON body, 400 for malformed JSON, 413 for a huge one (S-21)", async () => {
    const call = await signedIn("i@x.io");
    expect((await call("/api/links", { method: "POST", body: "url=x", headers: { "content-type": "application/x-www-form-urlencoded" } })).status).toBe(415);
    expect((await call("/api/links", { method: "POST", body: "{bad", headers: { "content-type": "application/json" } })).status).toBe(400);
    expect((await call("/api/links", { method: "POST", json: { url: "x".repeat(70_000) } })).status).toBe(413);
  });

  test("every API response carries nosniff, no-store and a request id (S-22)", async () => {
    const res = await app.client()("/api/links");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("failures", () => {
  test("an unexpected error is a 500 with a reference, never the stack (S-30)", async () => {
    const broken = startTestApp({ links: (real) => ({ ...real, listForOwner: async () => { throw new Error("SQLITE_IOERR at /var/data/app.sqlite"); } }) });
    const call = broken.client();
    await call("/api/auth/signup", { method: "POST", json: { email: "j@x.io", password: "correct horse battery" } });
    const original = console.error;
    console.error = () => {};
    const res = await call("/api/links");
    console.error = original;
    const text = await res.text();
    expect(res.status).toBe(500);
    expect(text).toContain("Reference:");
    expect(text).not.toContain("SQLITE_IOERR");
    broken.stop();
  });
});
