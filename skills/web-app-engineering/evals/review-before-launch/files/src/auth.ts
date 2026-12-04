import type { Database } from "bun:sqlite";
import { HttpError, readCookie } from "./http";
import type { Mailer } from "./mailer";

export type Role = "customer" | "merchant" | "admin";
export type User = { id: number; email: string; name: string; role: Role };

const SESSION_SECONDS = 30 * 24 * 60 * 60;
const DUMMY_HASH = await Bun.password.hash("dummy-password-for-timing", { algorithm: "argon2id" });

export const hashPassword = (password: string) => Bun.password.hash(password, { algorithm: "argon2id" });

export function newToken() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

export function sessionCookie(token: string, secure: boolean) {
  return `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure ? "; Secure" : ""}`;
}

export const clearedSessionCookie = "sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0";

function checkPassword(password: unknown): string {
  if (typeof password !== "string" || password.length < 10 || password.length > 128) {
    throw new HttpError(400, "Passwords need 10 to 128 characters");
  }
  return password;
}

export async function signup(db: Database, input: { email?: unknown; password?: unknown; name?: unknown }) {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new HttpError(400, "Enter a valid email");
  const password = checkPassword(input.password);
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  try {
    db.query("INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)").run(email, await hashPassword(password), name);
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "SQLITE_CONSTRAINT_UNIQUE") {
      throw new HttpError(409, "An account with that email already exists");
    }
    throw err;
  }
}

/** Checks the password and returns the session token to set as the cookie. */
export async function login(db: Database, req: Request, email: string, password: string): Promise<string> {
  const user = db.query("SELECT id, password_hash FROM users WHERE email = ?").get(email.trim().toLowerCase()) as
    | { id: number; password_hash: string }
    | null;
  const ok = await Bun.password.verify(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, "Wrong email or password");

  // Keep the visitor's existing session token so anything they did before signing in carries over.
  const token = readCookie(req, "sid") ?? newToken();
  db.query("INSERT OR REPLACE INTO sessions (token, user_id, expires_at) VALUES (?, ?, unixepoch() + ?)")
    .run(token, user.id, SESSION_SECONDS);
  return token;
}

export function currentUser(db: Database, req: Request): User | null {
  const token = readCookie(req, "sid");
  if (!token) return null;
  return db
    .query(`SELECT u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
            WHERE s.token = ? AND s.expires_at > unixepoch()`)
    .get(token) as User | null;
}

export function requireUser(db: Database, req: Request, role?: Role): User {
  const user = currentUser(db, req);
  if (!user) throw new HttpError(401, "Please sign in");
  if (role && user.role !== role && user.role !== "admin") throw new HttpError(403, "You can't do that");
  return user;
}

export function updateProfile(db: Database, userId: number, changes: Record<string, unknown>) {
  const fields = Object.keys(changes);
  if (fields.length === 0) throw new HttpError(400, "Nothing to update");
  if (typeof changes.email === "string") changes.email = changes.email.trim().toLowerCase();
  if (typeof changes.name === "string") changes.name = changes.name.trim().slice(0, 80);
  const values = Object.values(changes) as (string | number | null)[];
  db.query(`UPDATE users SET ${fields.map((field) => `${field} = ?`).join(", ")} WHERE id = ?`).run(...values, userId);
}

export async function requestPasswordReset(db: Database, mailer: Mailer, email: string) {
  const user = db.query("SELECT id, email FROM users WHERE email = ?").get(email.trim().toLowerCase()) as
    | { id: number; email: string }
    | null;
  if (!user) return; // same response either way, so this can't be used to find accounts
  const token = newToken();
  db.query("UPDATE users SET reset_token = ? WHERE id = ?").run(token, user.id);
  await mailer.send(user.email, "Reset your password", `Use this code to choose a new password:\n\n${token}`);
}

export async function confirmPasswordReset(db: Database, input: { email?: unknown; token?: unknown; password?: unknown }) {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const user = db.query("SELECT id, reset_token FROM users WHERE email = ?").get(email) as
    | { id: number; reset_token: string | null }
    | null;
  if (!user || !user.reset_token || user.reset_token !== input.token) {
    throw new HttpError(400, "That reset code is not valid");
  }
  const password = checkPassword(input.password);
  db.query("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(password), user.id);
}

/** Ten wrong passwords for one email in 15 minutes locks that email out for the rest of the window. */
export function loginLimiter(max = 10, windowMs = 15 * 60_000) {
  const failures = new Map<string, { count: number; resetAt: number }>();
  return {
    check(email: string) {
      const entry = failures.get(email);
      if (entry && entry.resetAt > Date.now() && entry.count >= max) throw new HttpError(429, "Too many attempts. Try again later.");
    },
    fail(email: string) {
      const now = Date.now();
      const entry = failures.get(email);
      if (!entry || entry.resetAt <= now) failures.set(email, { count: 1, resetAt: now + windowMs });
      else entry.count++;
    },
    succeed(email: string) {
      failures.delete(email);
    },
  };
}
