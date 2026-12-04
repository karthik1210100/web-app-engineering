// Safe code shaped like common false alarms. Preflight must report nothing here.
class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
const CLASS_COLUMNS = "c.id, c.title, c.starts_at";
const sessionCookie = (token: string) => `sid=${token}; Path=/; HttpOnly; SameSite=Lax`;
const send = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers });

export const login = (token: string) => send({ ok: true }, 200, { "Set-Cookie": sessionCookie(token) });
export const search = (db: any, q: string) =>
  db.query("SELECT id, name FROM products WHERE name LIKE ? ESCAPE '\\'").all(`%${q.replace(/[\\%_]/g, "\\$&")}%`);
export const getClass = (db: any, id: number) => db.query(`SELECT ${CLASS_COLUMNS} FROM classes c WHERE c.id = $id`).get({ id });
export function migrate(db: any, migrations: string[], current: number) {
  for (let v = current; v < migrations.length; v++) {
    db.exec(migrations[v]!);
    db.exec(`PRAGMA user_version = ${v + 1}`);
  }
}
export function onError(err: unknown) {
  if (err instanceof HttpError) return send({ error: err.message }, err.status);
  console.error("unexpected", err);
  return send({ error: "Something went wrong" }, 500);
}
export function prices(db: any, items: { productId: number }[]) {
  const ids = [...new Set(items.map((i) => i.productId))];
  return db.query("SELECT id, price_cents FROM products WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids));
}
export const passwordField = (signup: boolean) => ({ type: "password", autoComplete: signup ? "new-password" : "current-password" });
export async function rate(currency: string) {
  return (await fetch(`https://rates.example/${encodeURIComponent(currency)}`, { signal: AbortSignal.timeout(3000) })).json();
}
// A multi-line query whose closing line has a single backtick, then a later fixed-table query
// (once mistaken for a template that opens on the closing line and runs on).
export function card(db: any, id: number) {
  return db.query(`SELECT id, balance_cents
                   FROM cards
                   WHERE id = $id`).get({ id });
}
const TABLES = { cards: "cards", redemptions: "redemptions" } as const;
export function rows(db: any, kind: keyof typeof TABLES) {
  return db.query(`SELECT * FROM ${TABLES[kind]} LIMIT 100`).all();
}
// The timeout is on a later line of the options object.
export async function notify(url: string, body: string) {
  const res = await fetch(url, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(5000),
  });
  return res.ok;
}
// A same-site return path, checked before it is used.
export function afterSignIn(req: Request) {
  const asked = new URL(req.url).searchParams.get("next") ?? "/";
  const next = asked.startsWith("/") && !asked.startsWith("//") ? asked : "/";
  return Response.redirect(new URL(next, req.url), 303);
}
// Presence checks and constant-time comparison.
import { timingSafeEqual } from "node:crypto";
export function verify(token: string | null, expected: string) {
  if (token === null || token === "") return false;
  return token.length === expected.length && timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}
// Keys of a typed, already-validated object, used for display only.
export const describeFields = (input: { name: string; email: string }) => Object.keys(input).join(", ");
// The parameter's type says it is the app's own error, whose message is written for users.
export function errorResponse(err: HttpError): Response {
  return Response.json({ errors: [{ detail: err.message }] }, { status: err.status });
}

// Math.random() for retry jitter is not a secret: nothing depends on it being unpredictable.
export async function retryWithJitter<T>(work: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try { return await work(); } catch (err) {
      if (attempt === attempts) throw err;
      await Bun.sleep(100 * 2 ** attempt + Math.random() * 100); // backoff with jitter
      const delayMs = 50 + Math.random() * 50;
      await Bun.sleep(delayMs);
    }
  }
}
