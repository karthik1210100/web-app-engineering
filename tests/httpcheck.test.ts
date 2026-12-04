// Tests for scripts/httpcheck.ts against two local servers: one with the usual mistakes, one done right.
// Run: bun test tests/
import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";

const script = join(import.meta.dir, "..", "skills/web-app-engineering/scripts/httpcheck.ts");
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "content-type": "application/json", ...headers } });

// Every common mistake: no page headers, CORS reflecting any origin, a bare cookie, stack traces, no size limit.
const careless = Bun.serve({
  port: 0,
  maxRequestBodySize: 64 * 1024 * 1024,
  async fetch(req) {
    const url = new URL(req.url);
    const cors = { "access-control-allow-origin": req.headers.get("origin") ?? "*", "access-control-allow-credentials": "true" };
    if (url.pathname === "/") return new Response("<!doctype html><p>hi</p>", { headers: { "content-type": "text/html", "x-powered-by": "Express", "set-cookie": "sid=abc; Path=/" } });
    if (url.pathname === "/api/items" && req.method === "POST") {
      try { return json({ ok: true, size: JSON.stringify(await req.json()).length }, 201, cors); }
      catch (err) { return json({ error: String(err), stack: "Error: bad\n    at parse (/app/src/server.ts:12:5)" }, 500, cors); }
    }
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    return json({ error: "Not found", stack: "    at route (/app/src/router.ts:40:11)" }, 404, cors);
  },
});

// The same app done right.
const careful = Bun.serve({
  port: 0,
  maxRequestBodySize: 64 * 1024,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/")
      return new Response("<!doctype html><p>hi</p>", { headers: {
        "content-type": "text/html", "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin",
        "set-cookie": "sid=abc; Path=/; HttpOnly; SameSite=Lax",
      } });
    if (req.method !== "GET" && req.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Cross-site request refused" }, 403);
    if (url.pathname === "/api/items" && req.method === "POST") {
      try { await req.json(); return json({ ok: true }, 201); }
      catch { return json({ errors: [{ detail: "The body must be JSON" }] }, 400); }
    }
    return json({ error: "Not found" }, 404);
  },
});
// Mistakes that look right at a glance: a framing policy any site may use, a write route whose 403 only means
// "signed out" (with no cross-site check behind it), and CORS for any origin on the write route's GET.
const plausible = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url);
    const signedIn = /(^|;\s*)sid=s1(;|$)/.test(req.headers.get("cookie") ?? "");
    if (url.pathname === "/")
      return new Response("<!doctype html><p>hi</p>", { headers: {
        "content-type": "text/html", "content-security-policy": "default-src 'self'; frame-ancestors *",
        "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
      } });
    if (url.pathname === "/api/login" && req.method === "POST")
      return json({ ok: true }, 200, { "set-cookie": "sid=s1; Path=/; HttpOnly; SameSite=Lax" });
    if (url.pathname === "/api/items" && req.method === "GET")
      return json([], 200, { "access-control-allow-origin": req.headers.get("origin") ?? "*", "access-control-allow-credentials": "true" });
    if (url.pathname === "/api/items" && req.method === "POST") {
      if (!signedIn) return json({ detail: "Forbidden" }, 403);
      try { await req.json(); return json({ ok: true }, 201); }
      catch { return json({ errors: [{ detail: "The body must be JSON" }] }, 400); }
    }
    return json({ error: "Not found" }, 404);
  },
});
afterAll(() => { careless.stop(true); careful.stop(true); plausible.stop(true); });

async function httpcheck(base: string, ...args: string[]) {
  const proc = Bun.spawn(["bun", script, base, "--write", "/api/items", "--max-body-kb", "256", "--json", ...args], { stdout: "pipe", stderr: "pipe" });
  const out = JSON.parse(await new Response(proc.stdout).text()) as { results: { check: string; status: string; detail: string }[] };
  return { exitCode: await proc.exited, status: Object.fromEntries(out.results.map((r) => [r.check, r.status])) };
}

describe("httpcheck", () => {
  test("fails every planted mistake", async () => {
    const { exitCode, status } = await httpcheck(`http://localhost:${careless.port}`);
    expect(exitCode).toBe(1);
    expect(status).toMatchObject({
      csp: "FAIL", framing: "FAIL", nosniff: "FAIL", "referrer-policy": "WARN", hsts: "SKIP", "x-powered-by": "WARN",
      "api-404": "FAIL", "bad-json": "FAIL", "cross-site-write": "FAIL", cors: "FAIL", "body-limit": "FAIL", "cookie sid": "FAIL",
    });
  });

  test("fails frame-ancestors *, a 403 that only means signed out, and CORS on the write route's GET", async () => {
    const { exitCode, status } = await httpcheck(`http://localhost:${plausible.port}`, "--cookie-request", "POST /api/login");
    expect(exitCode).toBe(1);
    expect(status).toMatchObject({ framing: "FAIL", "cross-site-write": "FAIL", cors: "FAIL", "bad-json": "PASS" });
  });

  test("fails every check, the body limit included, when nothing answers", async () => {
    const gone = Bun.serve({ port: 0, fetch: () => new Response() });
    const port = gone.port;
    gone.stop(true);
    const { exitCode, status } = await httpcheck(`http://localhost:${port}`);
    expect(exitCode).toBe(1);
    expect(status["body-limit"]).toBe("FAIL");
  });

  test("passes a careful server, and expects HSTS and Secure cookies with --production", async () => {
    const plain = await httpcheck(`http://localhost:${careful.port}`);
    expect(plain.exitCode).toBe(0);
    expect(Object.entries(plain.status).filter(([, s]) => s !== "PASS")).toEqual([["hsts", "SKIP"]]);

    const production = await httpcheck(`http://localhost:${careful.port}`, "--production");
    expect(production.exitCode).toBe(1);
    expect(production.status).toMatchObject({ hsts: "FAIL", "cookie sid": "FAIL" });
  });
});
