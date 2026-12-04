import type { Database } from "bun:sqlite";

export type Account = { id: number; email: string; name: string; is_admin: number };

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

/** Signed-in sessions, keyed by the random token in the sid cookie. */
export class SessionStore {
  private sessions = new Map<string, { accountId: number; expiresAt: number }>();

  create(accountId: number, now = Date.now()): string {
    const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
    this.sessions.set(token, { accountId, expiresAt: now + SESSION_TTL_SECONDS * 1000 });
    return token;
  }

  accountId(token: string, now = Date.now()): number | null {
    const session = this.sessions.get(token);
    if (!session) return null;
    if (session.expiresAt <= now) {
      this.sessions.delete(token);
      return null;
    }
    return session.accountId;
  }

  delete(token: string): void {
    this.sessions.delete(token);
  }
}

/** Allows `limit` login attempts per email address in each window, to slow down password guessing. */
export class LoginLimiter {
  private attempts = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly limit = 5, private readonly windowMs = 15 * 60 * 1000) {}

  /** Counts an attempt. Returns 0 if it may go ahead, or the seconds until the next one is allowed. */
  hit(email: string, now = Date.now()): number {
    const key = email.toLowerCase();
    const entry = this.attempts.get(key);
    if (!entry || entry.resetAt <= now) {
      this.attempts.set(key, { count: 1, resetAt: now + this.windowMs });
      return 0;
    }
    if (entry.count >= this.limit) return Math.ceil((entry.resetAt - now) / 1000);
    entry.count++;
    return 0;
  }
}

// Verifying against this when the email is unknown keeps both answers equally slow.
const UNKNOWN_ACCOUNT_HASH = await Bun.password.hash("not-a-real-password");

export async function createAccount(db: Database, email: string, name: string, password: string): Promise<Account | null> {
  const hash = await Bun.password.hash(password);
  return db
    .query("INSERT INTO accounts (email, name, password_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING id, email, name, is_admin")
    .get(email.toLowerCase(), name, hash, Date.now()) as Account | null;
}

export async function verifyLogin(db: Database, email: string, password: string): Promise<Account | null> {
  const row = db
    .query("SELECT id, email, name, is_admin, password_hash FROM accounts WHERE email = ?")
    .get(email.toLowerCase()) as (Account & { password_hash: string }) | null;
  const ok = await Bun.password.verify(password, row?.password_hash ?? UNKNOWN_ACCOUNT_HASH);
  if (!row || !ok) return null;
  return { id: row.id, email: row.email, name: row.name, is_admin: row.is_admin };
}

export function findAccount(db: Database, id: number): Account | null {
  return db.query("SELECT id, email, name, is_admin FROM accounts WHERE id = ?").get(id) as Account | null;
}
