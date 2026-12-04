// Starts the app for a check, waits until it answers, and stops it afterwards, children included.
// Used by loadcheck.ts and httpcheck.ts (--start / --ready), so no check leaves a server running,
// even after Ctrl-C or when the terminal closes.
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
  // sh may run the server as its child rather than replace itself with it (dash, /bin/sh on Debian and
  // Ubuntu, does), so the shell exiting proves nothing: wait until no process in the group is left.
  const groupAlive = () => {
    try { process.kill(-child.pid!, 0); return true; } catch { return false; }
  };

  // One stop for every caller: a Ctrl-C during a stop already under way waits for it to finish.
  let stopping: Promise<void> | undefined;
  const stop = () => (stopping ??= stopGroup());
  const stopGroup = async () => {
    if (windows) {
      if (child.exitCode === null) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
      await exited;
    } else {
      const kill = (signal: NodeJS.Signals) => { try { process.kill(-child.pid!, signal); } catch { /* already gone */ } };
      kill("SIGTERM"); // the whole process group: sh and the server it started
      const graceEnds = Date.now() + 3000;
      while (groupAlive() && Date.now() < graceEnds) await Bun.sleep(50);
      if (groupAlive()) kill("SIGKILL");
      const killEnds = Date.now() + 2000;
      while (groupAlive() && Date.now() < killEnds) await Bun.sleep(50);
    }
    child.stdout.destroy(); // a server that held these pipes would otherwise keep this process running
    child.stderr.destroy();
  };
  // Ctrl-C, a kill, or the terminal closing: stop the server first, then exit as that signal would.
  const codes = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;
  for (const [signal, code] of Object.entries(codes)) process.once(signal, () => void stop().then(() => process.exit(code)));

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      const how = child.exitCode !== null ? `code ${child.exitCode}` : child.signalCode;
      // A command that puts the server in the background (`… &`, a daemon mode) exits at once and leaves it running.
      const leftBehind = !windows && groupAlive();
      await stop();
      throw new Error(leftBehind
        ? `the start command exited (${how}) and left processes running, now stopped: run the server in the foreground (no & or daemon mode)`
        : `the server exited (${how}) before answering ${readyUrl}:\n${output}`);
    }
    if (await answers(readyUrl)) return { stop, log: () => output }; // any HTTP answer means it is up
    await Bun.sleep(150);
  }
  await stop();
  throw new Error(`the server did not answer ${readyUrl} within ${timeoutMs} ms:\n${output}`);
}
