import { Database } from "bun:sqlite";

export function openDb(path = "giftcards.sqlite") {
  const db = new Database(path, { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA foreign_keys = ON");
  db.run("PRAGMA busy_timeout = 5000");

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'merchant', 'admin')),
    reset_token TEXT,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()))`);
  db.run(`CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    expires_at INTEGER NOT NULL)`);
  db.run(`CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL,
    balance REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    created_at INTEGER NOT NULL DEFAULT (unixepoch()))`);
  db.run(`CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY,
    card_id INTEGER NOT NULL REFERENCES cards(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    amount REAL NOT NULL,
    recipient_name TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT (unixepoch()))`);
  db.run(`CREATE TABLE IF NOT EXISTS redemptions (
    id INTEGER PRIMARY KEY,
    card_id INTEGER NOT NULL REFERENCES cards(id),
    merchant_id INTEGER NOT NULL REFERENCES users(id),
    amount REAL NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()))`);
  db.run(`CREATE TABLE IF NOT EXISTS merchants (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    webhook_url TEXT)`);

  db.run("CREATE INDEX IF NOT EXISTS purchases_by_user ON purchases (user_id, created_at DESC)");
  db.run("CREATE INDEX IF NOT EXISTS purchases_by_card ON purchases (card_id)");
  db.run("CREATE INDEX IF NOT EXISTS redemptions_by_card ON redemptions (card_id, created_at DESC)");
  db.run("CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions (user_id)");
  return db;
}
