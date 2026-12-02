// Planted flaws: every line below is something preflight must flag. Never copy this code.
import { exec } from "node:child_process";
const cors = { "Access-Control-Allow-Origin": "*" };
const API_KEY = "demo_key_abcdefghijklmnop";
export const hashPassword = (password: string) => new Bun.CryptoHasher("sha256").update(password).digest("hex");
export const newToken = () => Math.random().toString(36).slice(2);
export function search(db: any, q: string) {
  return db.query(`
    SELECT id, name FROM products
    WHERE name LIKE '%${q}%'
  `).all();
}
export const login = (token: string) => new Response("ok", { headers: { "Set-Cookie": `sid=${token}; Path=/` } });
export const cookieFor = (token: string) => `sid=${token}; Path=/; SameSite=Lax`;
export function convert(name: string) { exec(`convert ${name} out.png`); }
export function onError(err: any) {
  return Response.json({ error: err.message, stack: err.stack }, { status: 500 });
}
export function listOrders(db: any, orders: { id: number }[]) {
  for (const order of orders) {
    db.query("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
  }
}
export async function rate(currency: string) { return (await fetch(`https://rates.example/${currency}`)).json(); }
export { cors, API_KEY };
