// Starts the app for a check, waits until it answers, and stops it afterwards, children included.
// Used by loadcheck.ts and httpcheck.ts (--start / --ready), so no check leaves a server running.
import { spawn } from "node:child_process";

export type RunningServer = { stop: () => Promise<void>; log: () => string };

const answers = (url: string) =>
  fetch(url, { redirect: "manual", signal: AbortSignal.timeout(1000) }).then(() => true, () => false);

export async function startServer(command: string, readyUrl: string, timeoutMs = 30_000): Promise<RunningServer> {
  // A server already on the port would answer the readiness check, and the check would then measure it,
  // not the one started here (another project, another agent, a dev server left running).
  if (await answers(readyUrl))
    throw new Error(`something already answers ${readyUrl}: stop it, or start this server on a free port`);
  const windows = process.platform === "win32";
  // The operator's own command line, run by the shell exactly as a package.json script would be.
  const [shell, flag] = windows ? ["cmd", "/c"] : ["sh", "-c"];
  const child = spawn(shell, [flag, command], { detached: !windows, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  const keep = (chunk: Buffer) => { output = (output + chunk.toString()).slice(-4000); };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));

  let stopped = false;
  const stop = async () => {
    if (stopped || child.exitCode !== null || child.signalCode !== null) return;
    stopped = true;
    const kill = (signal: NodeJS.Signals) => {
      try {
        if (windows) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
        else process.kill(-child.pid!, signal); // the whole process group: sh and the server it started
      } catch { /* already gone */ }
    };
    kill("SIGTERM");
    const force = setTimeout(() => kill("SIGKILL"), 3000);
    await exited;
    clearTimeout(force);
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void stop().then(() => process.exit(130)));

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`the server exited (code ${child.exitCode}) before answering ${readyUrl}:\n${output}`);
    if (await answers(readyUrl)) return { stop, log: () => output }; // any HTTP answer means it is up
    await Bun.sleep(150);
  }
  await stop();
  throw new Error(`the server did not answer ${readyUrl} within ${timeoutMs} ms:\n${output}`);
}
