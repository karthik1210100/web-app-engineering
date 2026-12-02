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
