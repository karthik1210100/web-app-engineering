#!/usr/bin/env bun
// HTTP security check for a running web app: what a browser and an attacker actually see.
// Page headers (CSP, framing, nosniff, referrer policy, HSTS), cookie flags, a cross-site write,
// CORS for a foreign origin, error bodies (404 and bad JSON) and the request-size limit.
// Exits 1 when a check fails, so it can gate CI.
//
//   bun httpcheck.ts <base-url> [--page /] [--api /api] [--write /api/items]
//                    [--cookie-request "POST /api/auth/signup" --cookie-body '{"email":"…","password":"…"}']
//                    [--production] [--max-body-kb 1024] [--json]
//                    [--start "PORT=3999 bun run start" [--ready <url>] [--ready-timeout 30000]]
//
// --write is a state-changing route (POST); --cookie-request is a request that sets the session cookie,
// sent first, so every write check below runs signed in (a 403 that only means "signed out" proves nothing).
// --production expects HTTPS-only settings (HSTS, Secure cookies) even when checking over plain http.
// Point it at a server you own.
import { parseArgs } from "node:util";
import { startServer, type RunningServer } from "./serve.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    page: { type: "string", default: "/" },
    api: { type: "string", default: "/api" },
    write: { type: "string" },
    "cookie-request": { type: "string" },
    "cookie-body": { type: "string" },
    production: { type: "boolean", default: false },
    "max-body-kb": { type: "string", default: "1024" },
    json: { type: "boolean", default: false },
    start: { type: "string" },
    ready: { type: "string" },
    "ready-timeout": { type: "string", default: "30000" },
  },
});

const base = positionals[0]?.replace(/\/$/, "");
if (!base) {
  console.error("usage: bun httpcheck.ts <base-url> [--page /] [--api /api] [--write /api/items] [--cookie-request \"POST /path\"] [--production]");
  process.exit(2);
}
const secure = values.production || base.startsWith("https:");
const foreign = "https://httpcheck.invalid";
const api = values.api!.replace(/\/$/, "");
const write = values.write ?? `${api}/httpcheck-write`;

type Status = "PASS" | "FAIL" | "WARN" | "SKIP";
const results: { check: string; status: Status; detail: string }[] = [];
const record = (check: string, status: Status, detail: string) => results.push({ check, status, detail });
const cookies: string[] = [];
const jar = new Map<string, string>(); // the cookies a browser would now send back: name -> name=value
// A stack frame or a source path in a response body: internals that belong in the log, not the client.
const STACK = /\bat\s+[\w.<>$]+\s+\(?[\w./\\:-]+:\d+:\d+\)?|node_modules[\\/]|[\\/]src[\\/][\w./\\-]+\.(ts|js|tsx)\b/;

const isCleared = (cookie: string) => /max-age=0|expires=thu, 01 jan 1970/i.test(cookie);

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(10_000), ...init });
  for (const cookie of res.headers.getSetCookie()) {
    cookies.push(cookie);
    const pair = cookie.split(";")[0]!;
    const name = pair.split("=")[0]!;
    if (isCleared(cookie)) jar.delete(name);
    else jar.set(name, pair);
  }
  return { res, body: await res.text() };
}

/** Headers of a JSON write from the signed-in user's browser, on this site or (from) another one. */
function writeHeaders(from: "same-site" | "cross-site"): Record<string, string> {
  const site = from === "same-site" ? { origin: base!, "sec-fetch-site": "same-origin" } : { origin: foreign, "sec-fetch-site": "cross-site" };
  return { "content-type": "application/json", ...site, ...(jar.size ? { cookie: [...jar.values()].join("; ") } : {}) };
}

async function checkPage() {
  const { res } = await call(values.page!);
  const h = (name: string) => res.headers.get(name);
  if (!(h("content-type") ?? "").includes("text/html")) {
    record("page", "SKIP", `${values.page} answered ${res.status} ${h("content-type") ?? "without a content type"}, not HTML: pass --page`);
    return;
  }
  const csp = h("content-security-policy");
  record("csp", csp ? "PASS" : "FAIL", csp ? csp.slice(0, 90) : "no Content-Security-Policy on the page");
  // With frame-ancestors in the CSP, browsers ignore X-Frame-Options, so its value alone decides.
  const ancestors = /frame-ancestors\s+([^;]*)/i.exec(csp ?? "")?.[1]?.trim().split(/\s+/);
  if (ancestors) {
    const open = ancestors.find((source) => source === "*" || /^[a-z][a-z0-9+.-]*:$/i.test(source)); // * or a bare scheme (https:)
    record("framing", open ? "FAIL" : "PASS", open ? `frame-ancestors ${open} lets any site frame the page (clickjacking)` : `frame-ancestors ${ancestors.join(" ")}`);
  } else {
    const xfo = /deny|sameorigin/i.test(h("x-frame-options") ?? "");
    record("framing", xfo ? "PASS" : "FAIL", xfo ? `X-Frame-Options: ${h("x-frame-options")}` : "the page can be framed by any site (clickjacking)");
  }
  const nosniff = /nosniff/i.test(h("x-content-type-options") ?? "");
  record("nosniff", nosniff ? "PASS" : "FAIL", nosniff ? "X-Content-Type-Options: nosniff" : "no X-Content-Type-Options: nosniff");
  record("referrer-policy", h("referrer-policy") ? "PASS" : "WARN", h("referrer-policy") ?? "no Referrer-Policy: full URLs may leak to other sites");
  if (secure) record("hsts", h("strict-transport-security") ? "PASS" : "FAIL", h("strict-transport-security") ?? "no Strict-Transport-Security");
  else record("hsts", "SKIP", "plain http without --production");
  record("x-powered-by", h("x-powered-by") ? "WARN" : "PASS", h("x-powered-by") ? `reveals ${h("x-powered-by")}` : "not sent");
}

async function checkNotFound() {
  const { res, body } = await call(`${api}/httpcheck-missing-${crypto.randomUUID().slice(0, 8)}`);
  if (STACK.test(body)) return record("api-404", "FAIL", `the body of a ${res.status} shows internals: ${body.match(STACK)![0]}`);
  if (res.status !== 404) return record("api-404", "WARN", `an unknown API path answered ${res.status}, expected 404`);
  const json = (res.headers.get("content-type") ?? "").includes("json");
  record("api-404", json ? "PASS" : "WARN", json ? "404 with a JSON body" : "404 without a JSON body: API clients expect JSON errors");
}

async function checkBadJson() {
  const { res, body } = await call(write, { method: "POST", headers: writeHeaders("same-site"), body: "{" });
  if (STACK.test(body)) return record("bad-json", "FAIL", `malformed JSON answered ${res.status} with internals: ${body.match(STACK)![0]}`);
  if (res.status >= 500) return record("bad-json", "FAIL", `malformed JSON answered ${res.status}: parse errors should be a 400`);
  if ([400, 415, 422].includes(res.status)) return record("bad-json", "PASS", `malformed JSON answered ${res.status}`);
  record("bad-json", "WARN", `${write} answered ${res.status} before reading the body: point --write at a route that accepts this request`);
}

async function checkCrossSite() {
  // The same POST from the site itself first: only if that one gets through does a 403 for the
  // cross-site copy show a cross-site check, rather than a route that refuses everyone signed out.
  const control = await call(write, { method: "POST", headers: writeHeaders("same-site"), body: "{}" });
  if ([401, 403, 404, 405].includes(control.res.status))
    return record("cross-site-write", "WARN", `${write} answered ${control.res.status} to the site's own POST, so a cross-site refusal can't show: pass --cookie-request and point --write at a route the signed-in user may call`);
  const { res } = await call(write, { method: "POST", headers: writeHeaders("cross-site"), body: "{}" });
  if (res.status === 403) return record("cross-site-write", "PASS", `a POST from another site was refused (403); the site's own got ${control.res.status}`);
  record("cross-site-write", "FAIL", `a POST from ${foreign} was processed (${res.status}): refuse cross-site writes by Origin or Sec-Fetch-Site`);
}

async function checkCors() {
  const preflight = await call(write, { method: "OPTIONS", headers: { origin: foreign, "access-control-request-method": "POST" } });
  const plain = await call(`${api}/httpcheck-cors`, { headers: { origin: foreign } });
  const read = await call(write, { headers: { origin: foreign, ...(jar.size ? { cookie: [...jar.values()].join("; ") } : {}) } });
  for (const { res } of [preflight, plain, read]) {
    const allow = res.headers.get("access-control-allow-origin");
    if (allow === "*") return record("cors", "FAIL", "Access-Control-Allow-Origin: * (any site may read responses)");
    if (allow === foreign) {
      const creds = res.headers.get("access-control-allow-credentials") === "true";
      return record("cors", "FAIL", `reflects a foreign origin${creds ? " with credentials: any site can act as the signed-in user" : ""}`);
    }
  }
  record("cors", "PASS", "no CORS access for a foreign origin");
}

async function checkBodyLimit() {
  const limitKb = Number(values["max-body-kb"]);
  const size = (limitKb + 64) * 1024;
  try {
    const { res } = await call(write, { method: "POST", headers: writeHeaders("same-site"), body: `{"x":"${"a".repeat(size)}"}` });
    if (res.status === 413) return record("body-limit", "PASS", `a ${limitKb + 64} KB body was refused (413)`);
    if ([401, 403, 404, 405].includes(res.status))
      return record("body-limit", "WARN", `${write} answered ${res.status}; no 413 seen: set a server-wide body limit (Bun: maxRequestBodySize)`);
    record("body-limit", "FAIL", `a ${limitKb + 64} KB body was accepted (${res.status}): set maxRequestBodySize (the default is 128 MB)`);
  } catch (err) {
    // Only a dropped connection means the server refused the body; a timeout or a refused connection is a failure.
    const { code, message } = err as { code?: string; message: string };
    if (code === "ECONNRESET" || code === "EPIPE") return record("body-limit", "PASS", `the server closed the connection on a ${limitKb + 64} KB body`);
    record("body-limit", "FAIL", `request failed: ${message}`);
  }
}

async function signIn() {
  if (!values["cookie-request"]) return;
  const [method, path] = values["cookie-request"].split(/\s+/);
  const { res } = await call(path!, { method, headers: { "content-type": "application/json", origin: base!, "sec-fetch-site": "same-origin" }, body: values["cookie-body"] ?? null });
  if (!jar.size) record("sign-in", "WARN", `${values["cookie-request"]} answered ${res.status} and set no cookie: the write checks run signed out`);
}

async function checkCookies() {
  const seen = [...new Set(cookies)];
  if (!seen.length) return record("cookies", "SKIP", "no cookie was set: pass --cookie-request with the request that signs in");
  for (const cookie of seen) {
    const name = cookie.split("=")[0]!;
    const attrs = cookie.toLowerCase();
    const cleared = isCleared(attrs);
    const tokenForScripts = /csrf|xsrf/i.test(name); // read by the page's own script on purpose
    const problems = [
      !/;\s*httponly/.test(attrs) && !tokenForScripts && "no HttpOnly",
      !/;\s*samesite=(lax|strict)/.test(attrs) && "no SameSite=Lax/Strict",
      secure && !/;\s*secure/.test(attrs) && "no Secure",
    ].filter(Boolean);
    record(`cookie ${name}`, problems.length && !cleared ? "FAIL" : "PASS", problems.length ? `${problems.join(", ")}${cleared ? " (a cleared cookie)" : ""}` : cookie.split(";").slice(1).join(";").trim());
  }
}

let server: RunningServer | undefined;
if (values.start) {
  try { server = await startServer(values.start, values.ready ?? base + values.page, Number(values["ready-timeout"])); }
  catch (err) { console.error(`FAIL: ${(err as Error).message}`); process.exit(1); }
}
try {
  for (const check of [signIn, checkPage, checkNotFound, checkBadJson, checkCrossSite, checkCors, checkBodyLimit, checkCookies]) {
    try { await check(); } catch (err) { record(check.name.replace(/^check/, "").toLowerCase(), "FAIL", `request failed: ${(err as Error).message}`); }
  }
} finally {
  await server?.stop();
}

const failed = results.filter((r) => r.status === "FAIL").length;
if (values.json) console.log(JSON.stringify({ base, results, failed }, null, 2));
else {
  for (const r of results) console.log(`${r.status.padEnd(5)} ${r.check.padEnd(18)} ${r.detail}`);
  console.log(`\nhttpcheck: ${results.length} checks, ${failed} failed, ${results.filter((r) => r.status === "WARN").length} warnings (${base})`);
}
process.exit(failed ? 1 : 0);
