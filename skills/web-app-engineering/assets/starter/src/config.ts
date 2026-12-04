// The only module that reads process.env. Everything else receives typed values.
export type AppConfig = {
  port: number;
  databasePath: string;
  /** The origin browsers load the app from, e.g. https://app.example.com. */
  publicOrigin: string;
  production: boolean;
  /** Production only: the prebuilt frontend. */
  staticDir: string;
  maxLinksPerUser: number;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const production = env.NODE_ENV === "production";
  const publicOrigin = env.PUBLIC_ORIGIN ?? (production ? undefined : "http://localhost:3000");
  if (!publicOrigin) throw new Error("PUBLIC_ORIGIN must be set in production, e.g. https://app.example.com");
  const maxLinksPerUser = Number(env.MAX_LINKS_PER_USER ?? 1000);
  if (!Number.isInteger(maxLinksPerUser) || maxLinksPerUser < 1) throw new Error("MAX_LINKS_PER_USER must be a positive whole number");
  return {
    port: Number(env.PORT ?? 3000),
    databasePath: env.DATABASE_PATH ?? "data/app.sqlite",
    publicOrigin,
    production,
    staticDir: env.STATIC_DIR ?? "dist/public",
    maxLinksPerUser,
  };
}
