// Demo data for local development: an admin, a fan and three upcoming events.
import { loadConfig } from "./config";
import { openDatabase } from "./db";

const db = openDatabase(loadConfig().dbPath);
const day = 24 * 60 * 60 * 1000;

const accounts = [
  { email: "admin@example.com", name: "Box Office", password: "admin-password-123", admin: 1 },
  { email: "fan@example.com", name: "Sam Fan", password: "fan-password-123", admin: 0 },
];
for (const a of accounts) {
  db.query("INSERT OR IGNORE INTO accounts (email, name, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(a.email, a.name, await Bun.password.hash(a.password), a.admin, Date.now());
}

if (!db.query("SELECT 1 FROM events LIMIT 1").get()) {
  const events = [["Jazz in the Park", 7, 2500], ["Indie Night", 14, 1800], ["Symphony No. 9", 30, 4500]] as const;
  for (const [title, inDays, price] of events) {
    db.query("INSERT INTO events (title, starts_at, price_cents) VALUES (?, ?, ?)").run(title, Date.now() + inDays * day, price);
  }
}
console.log("Seeded. Sign in as admin@example.com / admin-password-123 or fan@example.com / fan-password-123");
