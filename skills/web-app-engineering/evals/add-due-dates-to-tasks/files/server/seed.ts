import { createUser } from "./auth";
import { openDb } from "./db";

const db = openDb(process.env.DATABASE_PATH ?? "data/tasks.sqlite");
if (!db.query("SELECT 1 FROM users WHERE email = 'demo@example.com'").get()) {
  await createUser(db, "demo@example.com", "demo-password-123");
  console.log("Created demo@example.com / demo-password-123");
}
