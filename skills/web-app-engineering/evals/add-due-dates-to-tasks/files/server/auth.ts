import type { Database } from "bun:sqlite";

const SESSION_DAYS = 14;
const hashToken = (token: string) => new Bun.CryptoHasher("sha256").update(token).digest("hex");

export async function createUser(db: Database, email: string, password: string): Promise<number> {
  const hash = await Bun.password.hash(password);
  const row = db.query<{ id: number }, { email: string; hash: string }>(
    "INSERT INTO users (email, password_hash) VALUES ($email, $hash) RETURNING id").get({ email, hash });
  return row!.id;
}

/** A new session token, or null when the email or password is wrong. */
export async function logIn(db: Database, email: string, password: string): Promise<string | null> {
  const user = db.query<{ id: number; password_hash: string }, { email: string }>(
    "SELECT id, password_hash FROM users WHERE email = $email").get({ email });
  if (!user || !(await Bun.password.verify(password, user.password_hash))) return null;
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($hash, $user, $exp)")
    .run({ hash: hashToken(token), user: user.id, exp: Date.now() + SESSION_DAYS * 86_400_000 });
  return token;
}

export function userIdFor(db: Database, token: string | null): number | null {
  if (!token) return null;
  const row = db.query<{ user_id: number }, { hash: string; now: number }>(
    "SELECT user_id FROM sessions WHERE token_hash = $hash AND expires_at > $now").get({ hash: hashToken(token), now: Date.now() });
  return row?.user_id ?? null;
}
