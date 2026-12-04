// Regression tests for scripts/preflight.ts: it must flag every planted flaw and stay quiet on safe
// code shaped like the false alarms found in the benchmark. Run: bun test tests/
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const skill = join(root, "skills/web-app-engineering");

async function preflight(...paths: string[]) {
  const proc = Bun.spawn(["bun", join(skill, "scripts/preflight.ts"), ...paths], { stdout: "pipe", stderr: "pipe" });
  const out = await new Response(proc.stdout).text();
  const exitCode = await proc.exited;
  const hits = [...out.matchAll(/^\S+:(\d+)\s+\[(high|medium|info)\] ([\w-]+):/gm)].map((m) => ({ line: Number(m[1]), severity: m[2], rule: m[3] }));
  return { exitCode, hits, out };
}

describe("preflight", () => {
  test("flags every planted flaw", async () => {
    const { exitCode, hits } = await preflight(join(import.meta.dir, "fixtures/preflight/flawed"));
    const found = (rule: string) => hits.filter((h) => h.rule === rule).map((h) => h.line);
    expect(exitCode).toBe(1);
    expect(found("cors-wildcard")).toEqual([3]);
    expect(found("hardcoded-secret")).toEqual([4]);
    expect(found("password-fast-hash")).toEqual([5]);
    expect(found("weak-random")).toEqual([6]);
    expect(found("sql-interpolation")).toEqual([8]);       // a multi-line SQL template
    expect(found("cookie-no-httponly")).toEqual([13]);
    expect(found("cookie-string")).toEqual([13, 14]);      // also a helper's cookie string without HttpOnly
    expect(found("shell-string")).toEqual([15]);
    expect(found("error-stack")).toEqual([17]);
    expect(found("error-message")).toEqual([17]);
    expect(found("query-in-loop")).toEqual([21]);
    expect(found("fetch-no-timeout")).toEqual([24]);
    expect(found("open-redirect")).toEqual([28]);
    expect(found("timing-unsafe-compare")).toEqual([30]);
    expect(found("mass-assignment")).toEqual([32]);
  });

  // Flaws a review of v1.1 found the scanner missing, each in its own file so its line numbers stand alone.
  test.each([
    ["stray-backtick.ts", "sql-interpolation", [3, 9]],   // a backtick in a comment or a regex above multi-line SQL
    ["error-handler.ts", "error-message", [6, 10]],       // an error handler whose parameter is typed as the app's error
    ["timing.ts", "timing-unsafe-compare", [2, 6]],       // === after a typeof or length guard on the same line
    ["random.ts", "weak-random", [1, 2]],                 // a code from Math.random() with "retry" in a comment, or after a delay key
  ] as const)("flags %s (%s)", async (file, rule, lines) => {
    const { hits, out } = await preflight(join(import.meta.dir, "fixtures/preflight/missed", file));
    expect(hits.filter((h) => h.rule === rule).map((h) => h.line), out).toEqual([...lines]);
  });

  test("stays quiet on safe code shaped like common false alarms", async () => {
    const { exitCode, hits, out } = await preflight(join(import.meta.dir, "fixtures/preflight/safe"));
    expect(hits.filter((h) => h.severity !== "info"), out).toEqual([]);
    expect(exitCode).toBe(0);
  });

  test("the starter app is clean", async () => {
    const starter = join(skill, "assets/starter");
    const { exitCode, hits } = await preflight(join(starter, "src"), join(starter, "web"));
    expect(hits).toEqual([]);
    expect(exitCode).toBe(0);
  });
});
