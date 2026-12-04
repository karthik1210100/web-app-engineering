// Tests for scripts/loadcheck.ts --start: it runs the server, measures, and leaves nothing running.
// Run: bun test tests/
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const script = join(root, "skills/web-app-engineering/scripts/loadcheck.ts");
const hello = join(import.meta.dir, "fixtures/serve/hello.ts");
// A port nothing listens on right now (the OS picks it), so no test ever measures, or signals, someone else's server.
const port = () => { const s = Bun.serve({ port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; };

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

  test("counts --duration from when the server answers, not from before it started", async () => {
    const p = port();
    const pidServer = join(import.meta.dir, "fixtures/serve/pid-server.ts");
    const { exitCode, out } = await loadcheck(`http://localhost:${p}/`, "--start", `sleep 2; PORT=${p} bun ${pidServer}`, "--duration", "1", "--concurrency", "2");
    const report = JSON.parse(out);
    expect(report.requests).toBeGreaterThan(0);
    expect(report.seconds).toBeGreaterThanOrEqual(0.9);
    expect(exitCode).toBe(0);
  }, 15_000);

  test("stops the server when the terminal closes (SIGHUP) mid-run", async () => {
    const p = port();
    const url = `http://localhost:${p}/`;
    const pidServer = join(import.meta.dir, "fixtures/serve/pid-server.ts");
    const proc = Bun.spawn(["bun", script, url, "--start", `PORT=${p} bun ${pidServer}`, "--duration", "20"], { stdout: "pipe", stderr: "pipe" });
    let pid = 0;
    try {
      for (let i = 0; i < 100 && !pid; i++) {
        pid = await fetch(url, { signal: AbortSignal.timeout(500) }).then((r) => r.text()).then(Number, () => 0);
        if (!pid) await Bun.sleep(100);
      }
      expect(pid).toBeGreaterThan(0);
      proc.kill("SIGHUP");
      expect(await proc.exited).toBe(129);
      expect(await answers(url)).toBe(false);
    } finally {
      proc.kill("SIGKILL");
      if (pid) try { process.kill(pid, "SIGKILL"); } catch { /* already stopped */ }
    }
  }, 15_000);

  test("fails clearly when the server never comes up", async () => {
    const p = port();
    const { exitCode, err } = await loadcheck(`http://localhost:${p}/`, "--start", "exit 3", "--requests", "10");
    expect(exitCode).toBe(1);
    expect(err).toContain("exited (code 3)");
  });
});
