// Settings come from the environment and are read once, at startup.
export type Config = {
  port: number;
  dbPath: string;
  reusePort: boolean;
  housekeepingIntervalMs: number;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  return {
    port: Number(env.PORT ?? 3000),
    dbPath: env.DB_PATH ?? "tickets.sqlite",
    reusePort: env.REUSE_PORT === "1",
    housekeepingIntervalMs: Number(env.HOUSEKEEPING_INTERVAL_MS ?? 60_000),
  };
}
