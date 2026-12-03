// Tests for scripts/loadcheck.ts --start: it runs the server, measures, and leaves nothing running.
// Run: bun test tests/
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const script = join(root, "skills/web-app-engineering/scripts/loadcheck.ts");
const hello = join(import.meta.dir, "fixtures/serve/hello.ts");
const port = () => 20_000 + Math.floor(Math.random() * 20_000);

async function loadcheck(...args: string[]) {
  const proc = Bun.spawn(["bun", script, ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  return { exitCode: await proc.exited, out, err };
}
const answers = (url: string) => fetch(url, { signal: AbortSignal.timeout(500) }).then(() => true, () => false);

describe("loadcheck --start", () => {
  test("starts the server, runs the requests, then stops it", async () => {
    const p = port();
    const { exitCode, out } = await loadcheck(`http://localhost:${p}/`, "--start", `PORT=${p} bun ${hello}`, "--requests", "200", "--concurrency", "5", "--budget-p95", "500");
    expect(exitCode).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ requests: 200, statuses: { "200": 200 } });
    expect(await answers(`http://localhost:${p}/`)).toBe(false);
  });

  test("refuses to start when something already answers on the port, instead of measuring it", async () => {
    const other = Bun.serve({ port: 0, fetch: () => new Response("someone else's app") });
    try {
      const { exitCode, err } = await loadcheck(`http://localhost:${other.port}/`, "--start", `PORT=${other.port} bun ${hello}`, "--requests", "10");
      expect(exitCode).toBe(1);
      expect(err).toContain("already answers");
    } finally { other.stop(true); }
  });

  test("fails clearly when the server never comes up", async () => {
    const p = port();
    const { exitCode, err } = await loadcheck(`http://localhost:${p}/`, "--start", "exit 3", "--requests", "10");
    expect(exitCode).toBe(1);
    expect(err).toContain("exited (code 3)");
  });
});
