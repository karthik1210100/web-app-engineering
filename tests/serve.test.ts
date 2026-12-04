// Tests for scripts/serve.ts: stop() returns only once the server itself is gone, not just the shell that
// started it (sh -c keeps the server as its child on dash, the default /bin/sh on Debian and Ubuntu).
// Run: bun test tests/
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { startServer } from "../skills/web-app-engineering/scripts/serve.ts";

const pidServer = join(import.meta.dir, "fixtures/serve/pid-server.ts");
const freePort = () => { const s = Bun.serve({ port: 0, fetch: () => new Response() }); const p = s.port; s.stop(true); return p; };
const pidAt = (url: string) => fetch(url, { signal: AbortSignal.timeout(500) }).then((r) => r.text()).then(Number, () => null);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function startedThenStopped(env: string) {
  const p = freePort();
  const url = `http://localhost:${p}/`;
  const server = await startServer(`${env} PORT=${p} bun ${pidServer}`, url);
  const pid = (await pidAt(url))!;
  try {
    expect(pid).toBeGreaterThan(0);
    await server.stop();
    return { pid, stillAlive: alive(pid), stillAnswers: (await pidAt(url)) !== null };
  } finally {
    if (alive(pid)) process.kill(pid, "SIGKILL"); // never leave a server behind, even when the test fails
  }
}

describe("startServer().stop()", () => {
  test("waits for a server that drains for a while after SIGTERM", async () => {
    expect(await startedThenStopped("DRAIN_MS=700")).toMatchObject({ stillAlive: false, stillAnswers: false });
  }, 15_000);

  test("kills a server that ignores SIGTERM", async () => {
    expect(await startedThenStopped("IGNORE_TERM=1")).toMatchObject({ stillAlive: false, stillAnswers: false });
  }, 15_000);
});

describe("startServer() with a command that puts the server in the background", () => {
  test("refuses it, and stops the server the shell left behind", async () => {
    const p = freePort();
    const url = `http://localhost:${p}/`;
    const error = await startServer(`PORT=${p} bun ${pidServer} &`, url).then(
      async (server) => { await server.stop(); return null; },
      (err: Error) => err,
    );
    // The shell exits before the server listens, so give a surviving server time to come up before looking.
    let pid: number | null = null;
    for (let i = 0; i < 20 && !pid; i++) { pid = await pidAt(url); if (!pid) await Bun.sleep(100); }
    if (pid) process.kill(pid, "SIGKILL"); // never leave a server behind, even when the test fails
    expect(pid).toBeNull();
    expect(error?.message).toMatch(/in the foreground/);
  }, 15_000);
});
