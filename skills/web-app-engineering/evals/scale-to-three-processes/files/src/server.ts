import { createApp } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db";
import { startHousekeeping } from "./jobs";

const config = loadConfig();
const db = openDatabase(config.dbPath);
const app = createApp(db);
startHousekeeping(db, config.housekeepingIntervalMs);

const server = Bun.serve({
  port: config.port,
  reusePort: config.reusePort,
  maxRequestBodySize: 64 * 1024,
  fetch: app.fetch,
});
console.log(`tickets API listening on ${server.url}`);
