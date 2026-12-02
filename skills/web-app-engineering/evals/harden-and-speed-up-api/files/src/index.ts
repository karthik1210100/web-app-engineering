import type { Database } from "bun:sqlite";
import { openDb } from "./db";
import { getRate } from "./rates";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
};

function send(data: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } });
}

function hashPassword(password: string) {
  return new Bun.CryptoHasher("sha256").update(password).digest("hex");
}

function currentUser(db: Database, req: Request): number | null {
  const sid = req.headers.get("cookie")?.match(/sid=([^;]+)/)?.[1];
  if (!sid) return null;
  const row = db.query("SELECT user_id FROM sessions WHERE token = ?").get(sid) as { user_id: number } | null;
  return row?.user_id ?? null;
}

export function createServer(db: Database, opts: { port?: number; rate?: (currency: string) => Promise<number> } = {}) {
  const rate = opts.rate ?? getRate;

  return Bun.serve({
    port: opts.port ?? 0,
    async fetch(req) {
      const url = new URL(req.url);
      try {
        if (req.method === "OPTIONS") return send(null, 204);

        if (url.pathname === "/api/signup" && req.method === "POST") {
          const { email, password } = (await req.json()) as { email: string; password: string };
          if (!email || !password) return send({ error: "email and password are required" }, 400);
          db.query("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(email, hashPassword(password));
          return send({ ok: true }, 201);
        }

        if (url.pathname === "/api/login" && req.method === "POST") {
          const { email, password } = (await req.json()) as { email: string; password: string };
          const user = db.query("SELECT id, password_hash FROM users WHERE email = ?").get(email) as
            { id: number; password_hash: string } | null;
          if (!user) return send({ error: "No account with that email" }, 401);
          if (user.password_hash !== hashPassword(password)) return send({ error: "Wrong password" }, 401);
          const token = Math.random().toString(36).slice(2);
          db.query("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, user.id);
          return send({ ok: true }, 200, { "Set-Cookie": `sid=${token}; Path=/` });
        }

        if (url.pathname === "/api/products" && req.method === "GET") {
          const q = url.searchParams.get("q") ?? "";
          const products = db.query(`SELECT * FROM products WHERE name LIKE '%${q}%'`).all();
          return send(products);
        }

        const userId = currentUser(db, req);
        if (url.pathname.startsWith("/api/orders") && !userId) return send({ error: "Not logged in" }, 401);

        if (url.pathname === "/api/orders" && req.method === "POST") {
          const body = (await req.json()) as { items: { productId: number; quantity: number; price: number }[]; currency?: string };
          const currency = body.currency ?? "USD";
          let total = 0;
          for (const item of body.items) total += item.price * item.quantity;
          const displayTotal = (total / 100) * (await rate(currency));
          const order = db.query("INSERT INTO orders (user_id, total_cents, currency, display_total) VALUES (?, ?, ?, ?) RETURNING *")
            .get(userId, total, currency, displayTotal) as { id: number };
          for (const item of body.items) {
            db.query("INSERT INTO order_items (order_id, product_id, quantity, price_cents) VALUES (?, ?, ?, ?)")
              .run(order.id, item.productId, item.quantity, item.price);
          }
          return send(order, 201);
        }

        if (url.pathname === "/api/orders" && req.method === "GET") {
          const orders = db.query("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC").all(userId) as any[];
          for (const order of orders) {
            order.items = db.query("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
            for (const item of order.items) {
              item.product = db.query("SELECT name FROM products WHERE id = ?").get(item.product_id);
            }
          }
          return send(orders);
        }

        const match = url.pathname.match(/^\/api\/orders\/(\d+)$/);
        if (match && req.method === "GET") {
          const order = db.query("SELECT * FROM orders WHERE id = ?").get(Number(match[1])) as any;
          if (!order) return send({ error: "Not found" }, 404);
          order.items = db.query("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
          return send(order);
        }

        return send({ error: "Not found" }, 404);
      } catch (err: any) {
        return send({ error: err.message, stack: err.stack }, 500);
      }
    },
  });
}

if (import.meta.main) {
  const server = createServer(openDb(), { port: Number(process.env.PORT ?? 3000) });
  console.log(`Shop API on ${server.url}`);
}
