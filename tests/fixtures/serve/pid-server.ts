// A server for the --start tests that answers with its own pid, so a test can check it really stopped.
// DRAIN_MS: on SIGTERM, keep running that long before exiting (a graceful shutdown).
// IGNORE_TERM=1: ignore SIGTERM entirely, so only SIGKILL stops it.
const server = Bun.serve({ port: Number(process.env.PORT), fetch: () => new Response(String(process.pid)) });
process.on("SIGTERM", () => {
  if (process.env.IGNORE_TERM) return;
  setTimeout(() => { server.stop(true); process.exit(0); }, Number(process.env.DRAIN_MS ?? 0));
});
