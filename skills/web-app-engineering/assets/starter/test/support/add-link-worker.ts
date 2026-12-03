// One process, one attempt: adds a link for the owner through the real use case and repository.
// Spawned by links.race.test.ts so that several processes race on one database file.
import { makeLinks } from "../../src/application/links";
import { AppError } from "../../src/application/errors";
import { openDatabase } from "../../src/infrastructure/sqlite/db";
import { SqliteLinkRepository } from "../../src/infrastructure/sqlite/repositories";

const [file, ownerId, maxLinks, startAt] = Bun.argv.slice(2);
const links = makeLinks({ links: new SqliteLinkRepository(openDatabase(file!)), newId: () => Bun.randomUUIDv7(),
  newCode: () => crypto.randomUUID().slice(0, 8), now: () => Date.now(), maxLinksPerUser: Number(maxLinks) });
await Bun.sleep(Math.max(0, Number(startAt) - Date.now())); // every worker starts at the same moment
try {
  await links.create(ownerId!, { url: "https://example.com" });
  console.log("created");
} catch (err) {
  console.log(err instanceof AppError && err.kind === "conflict" ? "limit" : `error: ${(err as Error).message}`);
}
