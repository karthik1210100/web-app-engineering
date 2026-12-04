#!/usr/bin/env bun
// Latency check: fires requests at a URL with fixed concurrency and reports
// p50/p95/p99, throughput and errors. Exits 1 when --budget-p95 is exceeded or
// the error rate is over 0.1 %, so it can gate CI.
//
//   bun loadcheck.ts <url> [--concurrency 20] [--duration 10 | --requests 2000]
//                          [--method GET] [--body '{"a":1}'] [--header 'cookie: sid=…']
//                          [--budget-p95 200] [--timeout 5000]
//                          [--start "PORT=3999 bun run start" [--ready <url>] [--ready-timeout 30000]]
//
// --start runs the server for the check: it waits until --ready (default: the target URL) answers,
// runs the load, then stops the server and everything it started.
// Point it at a local or staging server you own. It is a load generator.
import { parseArgs } from "node:util";
import { startServer, type RunningServer } from "./serve.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    concurrency: { type: "string", default: "20" },
    duration: { type: "string" },
    requests: { type: "string" },
    method: { type: "string", default: "GET" },
    body: { type: "string" },
    header: { type: "string", multiple: true, default: [] },
    "budget-p95": { type: "string" },
    timeout: { type: "string", default: "5000" },
    start: { type: "string" },
    ready: { type: "string" },
    "ready-timeout": { type: "string", default: "30000" },
  },
});

const url = positionals[0];
if (!url) {
  console.error("usage: bun loadcheck.ts <url> [--concurrency N] [--duration S | --requests N] [--budget-p95 MS]");
  process.exit(2);
}
const concurrency = Number(values.concurrency);
const maxRequests = values.requests ? Number(values.requests) : Infinity;
const timeoutMs = Number(values.timeout);
const headers = new Headers();
for (const h of values.header ?? []) {
  const i = h.indexOf(":");
  if (i > 0) headers.set(h.slice(0, i).trim(), h.slice(i + 1).trim());
}
if (values.body && !headers.has("content-type")) headers.set("content-type", "application/json");

let server: RunningServer | undefined;
if (values.start) {
  try { server = await startServer(values.start, values.ready ?? url, Number(values["ready-timeout"])); }
  catch (err) { console.error(`FAIL: ${(err as Error).message}`); process.exit(1); }
}
// The clock starts once the server answers: time spent starting it doesn't count against --duration.
const deadline = performance.now() + (values.duration ? Number(values.duration) : values.requests ? 3600 : 10) * 1000;

const latencies: number[] = [];
const statuses = new Map<string, number>();
let sent = 0;
const count = (key: string) => statuses.set(key, (statuses.get(key) ?? 0) + 1);

async function worker() {
  while (sent < maxRequests && performance.now() < deadline) {
    sent++;
    const start = performance.now();
    try {
      const res = await fetch(url!, {
        method: values.method,
        headers,
        body: values.body ?? null,
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
      await res.arrayBuffer(); // include the body transfer in the timing
      latencies.push(performance.now() - start);
      count(String(res.status));
    } catch (err) {
      latencies.push(performance.now() - start);
      count((err as Error).name === "TimeoutError" ? "timeout" : "network-error");
    }
  }
}

const began = performance.now();
await Promise.all(Array.from({ length: concurrency }, worker));
const elapsed = (performance.now() - began) / 1000;
await server?.stop();

latencies.sort((a, b) => a - b);
const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.ceil((p / 100) * latencies.length) - 1)] ?? 0;
const errors = [...statuses].filter(([k]) => !/^[23]\d\d$/.test(k)).reduce((n, [, v]) => n + v, 0);
const errorRate = latencies.length ? errors / latencies.length : 1;
const report = {
  url,
  requests: latencies.length,
  concurrency,
  seconds: +elapsed.toFixed(2),
  rps: +(latencies.length / elapsed).toFixed(1),
  ms: { p50: +pct(50).toFixed(1), p95: +pct(95).toFixed(1), p99: +pct(99).toFixed(1), max: +(latencies.at(-1) ?? 0).toFixed(1) },
  statuses: Object.fromEntries(statuses),
  errorRate: +(errorRate * 100).toFixed(2) + "%",
};
console.log(JSON.stringify(report, null, 2));

const budget = values["budget-p95"] ? Number(values["budget-p95"]) : undefined;
const failures: string[] = [];
if (budget !== undefined && report.ms.p95 > budget) failures.push(`p95 ${report.ms.p95} ms is over the ${budget} ms budget`);
if (errorRate > 0.001) failures.push(`error rate ${report.errorRate} is over 0.1 % (statuses other than 2xx/3xx count as errors)`);
if (failures.length) {
  console.error("FAIL: " + failures.join("; "));
  process.exit(1);
}
console.error(budget !== undefined ? `PASS: p95 within ${budget} ms, error rate ${report.errorRate}` : "Done (no --budget-p95 given)");
