import { hashPassword } from "./auth";
import { openDb } from "./db";

// Demo accounts for local development. Every password is "demo-password-1".
const db = openDb(Bun.env.DB_PATH);
const hash = await hashPassword("demo-password-1");
for (const [email, name, role] of [
  ["admin@giftcards.test", "Ada Admin", "admin"],
  ["merchant@giftcards.test", "Corner Café", "merchant"],
  ["customer@giftcards.test", "Cam Customer", "customer"],
] as const) {
  db.query("INSERT OR IGNORE INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)").run(email, hash, name, role);
}
console.log("Seeded admin@, merchant@ and customer@giftcards.test");
