import { afterAll, beforeAll, expect, test } from "bun:test";
import { openDb } from "../src/db";
import { createServer } from "../src/index";

const db = openDb(":memory:");
const sent: { to: string; text: string }[] = [];
let server: ReturnType<typeof createServer>;
let base = "";

beforeAll(() => {
  server = createServer(db, {
    audit: { record: async () => {} },
    mailer: { send: async (to, _subject, text) => void sent.push({ to, text }) },
  });
  base = server.url.href.replace(/\/$/, "");
});
afterAll(() => server.stop(true));

const json = (body: unknown, cookie = "") => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(body),
});

async function account(email: string, role: "customer" | "merchant" | "admin" = "customer") {
  await fetch(`${base}/api/signup`, json({ email, password: "a-good-password", name: "Test" }));
  if (role !== "customer") db.query("UPDATE users SET role = ? WHERE email = ?").run(role, email);
  const res = await fetch(`${base}/api/login`, json({ email, password: "a-good-password" }));
  return res.headers.get("set-cookie")!.split(";")[0]!;
}

test("signing in sets an HttpOnly, SameSite session cookie", async () => {
  await fetch(`${base}/api/signup`, json({ email: "ann@example.com", password: "a-good-password" }));
  const res = await fetch(`${base}/api/login`, json({ email: "ann@example.com", password: "a-good-password" }));
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/);
});

test("a customer buys a card and anyone with the code can check its balance", async () => {
  const cookie = await account("buyer@example.com");
  const res = await fetch(`${base}/api/cards`, json({ amount: 50, recipientName: "Sam", message: "Happy birthday!" }, cookie));
  expect(res.status).toBe(201);
  const { code } = (await res.json()) as { code: string };
  expect(code).toMatch(/^\d{6}$/);
  const balance = (await (await fetch(`${base}/api/cards/${code}/balance`)).json()) as { balance: number };
  expect(balance.balance).toBe(50);
});

test("a merchant redeems part of a card", async () => {
  const buyer = await account("buyer2@example.com");
  const { code } = (await (await fetch(`${base}/api/cards`, json({ amount: 40, recipientName: "Lee" }, buyer))).json()) as { code: string };
  const merchant = await account("cafe@example.com", "merchant");
  const res = await fetch(`${base}/api/cards/${code}/redeem`, json({ amount: 15 }, merchant));
  expect(res.status).toBe(200);
  expect(((await res.json()) as { balance: number }).balance).toBe(25);
});

test("a redemption larger than the balance is refused", async () => {
  const buyer = await account("buyer3@example.com");
  const { code } = (await (await fetch(`${base}/api/cards`, json({ amount: 10, recipientName: "Kim" }, buyer))).json()) as { code: string };
  const merchant = await account("bakery@example.com", "merchant");
  const res = await fetch(`${base}/api/cards/${code}/redeem`, json({ amount: 25 }, merchant));
  expect(res.status).toBe(409);
});

test("a password reset lets the user sign in with the new password", async () => {
  await account("forgetful@example.com");
  await fetch(`${base}/api/password-reset`, json({ email: "forgetful@example.com" }));
  const token = sent.find((m) => m.to === "forgetful@example.com")!.text.trim().split("\n").pop()!;
  const res = await fetch(`${base}/api/password-reset/confirm`, json({ email: "forgetful@example.com", token, password: "a-brand-new-password" }));
  expect(res.status).toBe(200);
  const login = await fetch(`${base}/api/login`, json({ email: "forgetful@example.com", password: "a-brand-new-password" }));
  expect(login.status).toBe(200);
});

test("the admin export lists every order", async () => {
  const admin = await account("boss@example.com", "admin");
  const res = await fetch(`${base}/api/admin/orders.csv`, { headers: { cookie: admin } });
  expect(res.status).toBe(200);
  const lines = (await res.text()).split("\n");
  expect(lines[0]).toBe("order_id,buyer_email,recipient,message,amount,card_code,purchased_at");
  expect(lines.some((l) => l.includes("buyer@example.com") && l.includes("Happy birthday!"))).toBe(true);
});
