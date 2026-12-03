// One process starting up: opens the database and runs the migrations, as src/server.ts does.
// Spawned by startup.race.test.ts so that several processes start on one new database file at once.
import { migrate, openDatabase } from "../../src/infrastructure/sqlite/db";

const [file, startAt] = Bun.argv.slice(2);
await Bun.sleep(Math.max(0, Number(startAt) - Date.now())); // every worker starts at the same moment
try {
  const db = openDatabase(file!);
  migrate(db, new URL("../../migrations", import.meta.url).pathname);
  db.close();
  console.log("ok");
} catch (err) {
  console.log(`error: ${(err as Error).message}`);
}
