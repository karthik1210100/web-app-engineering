import { afterAll, beforeAll, expect, test } from "bun:test";
import { openDb } from "../src/db";
import { createServer } from "../src/index";

const db = openDb(":memory:");
db.query("INSERT INTO products (name, price_cents) VALUES ('Ceramic mug', 1200), ('Fountain pen', 4500)").run();
let server: ReturnType<typeof createServer>;
let base = "";
beforeAll(() => {
  server = createServer(db, { rate: async (c) => (c === "EUR" ? 0.9 : 1) });
  base = server.url.href.replace(/\/$/, "");
});
afterAll(() => server.stop(true));

async function signedIn(email: string) {
  const body = JSON.stringify({ email, password: "a-good-password" });
  await fetch(`${base}/api/signup`, { method: "POST", body });
  const res = await fetch(`${base}/api/login`, { method: "POST", body });
  const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  return (path: string, init: RequestInit = {}) => fetch(`${base}${path}`, { ...init, headers: { cookie } });
}

test("searches products by name", async () => {
  const products = (await (await fetch(`${base}/api/products?q=mug`)).json()) as any;
  expect(products).toHaveLength(1);
  expect(products[0].name).toBe("Ceramic mug");
});

test("orders require login", async () => {
  expect((await fetch(`${base}/api/orders`)).status).toBe(401);
});

test("places an order and totals it in cents", async () => {
  const call = await signedIn("buyer@example.com");
  const res = await call("/api/orders", { method: "POST", body: JSON.stringify({ items: [{ productId: 1, quantity: 2, price: 1200 }, { productId: 2, quantity: 1, price: 4500 }] }) });
  expect(res.status).toBe(201);
  expect(((await res.json()) as any).total_cents).toBe(6900);
});

test("converts the display total", async () => {
  const call = await signedIn("euro@example.com");
  const order = (await (await call("/api/orders", { method: "POST", body: JSON.stringify({ items: [{ productId: 2, quantity: 2, price: 4500 }], currency: "EUR" }) })).json()) as any;
  expect(order.display_total).toBeCloseTo(81);
});

test("lists my orders with their items", async () => {
  const call = await signedIn("lister@example.com");
  await call("/api/orders", { method: "POST", body: JSON.stringify({ items: [{ productId: 1, quantity: 1, price: 1200 }] }) });
  const orders = (await (await call("/api/orders")).json()) as any;
  expect(orders).toHaveLength(1);
  expect(orders[0].items[0].product.name).toBe("Ceramic mug");
});

test("fetches one order", async () => {
  const call = await signedIn("single@example.com");
  const order = (await (await call("/api/orders", { method: "POST", body: JSON.stringify({ items: [{ productId: 1, quantity: 3, price: 1200 }] }) })).json()) as any;
  const fetched = (await (await call(`/api/orders/${order.id}`)).json()) as any;
  expect(fetched.total_cents).toBe(3600);
  expect(fetched.items).toHaveLength(1);
});
