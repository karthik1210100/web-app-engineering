import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { openDatabase } from "../src/db";
import { runHousekeeping } from "../src/jobs";

function startApp() {
  const db = openDatabase(":memory:");
  const app = createApp(db);
  const { id: eventId } = db
    .query("INSERT INTO events (title, starts_at, price_cents) VALUES ('Test Gig', ?, 2500) RETURNING id")
    .get(Date.now() + 86_400_000) as { id: number };
  async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
    const headers: Record<string, string> = {};
    if (init.body !== undefined) headers["content-type"] = "application/json";
    if (init.cookie) headers.cookie = init.cookie;
    const res = await app.fetch(new Request(`http://test${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }));
    const setCookie = res.headers.get("set-cookie");
    return { status: res.status, body: (await res.json()) as any, cookie: setCookie ? setCookie.split(";")[0]! : undefined };
  }
  async function signUp(email: string) {
    const res = await call("/api/signup", { body: { email, name: "Test User", password: "correct-horse-battery" } });
    return res.cookie!;
  }
  return { db, call, signUp, eventId };
}

describe("tickets API", () => {
  test("signs up and reads the signed-in account", async () => {
    const { call, signUp } = startApp();
    const cookie = await signUp("ana@example.com");
    const me = await call("/api/me", { cookie });
    expect(me.status).toBe(200);
    expect(me.body.account.email).toBe("ana@example.com");
    expect((await call("/api/me")).status).toBe(401);
  });

  test("rejects a wrong password and accepts the right one", async () => {
    const { call, signUp } = startApp();
    await signUp("ben@example.com");
    expect((await call("/api/login", { body: { email: "ben@example.com", password: "wrong-password!" } })).status).toBe(401);
    const ok = await call("/api/login", { body: { email: "ben@example.com", password: "correct-horse-battery" } });
    expect(ok.status).toBe(200);
    expect(ok.cookie).toStartWith("sid=");
  });

  test("blocks the sixth login attempt for the same email", async () => {
    const { call, signUp } = startApp();
    await signUp("cy@example.com");
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await call("/api/login", { body: { email: "cy@example.com", password: "guess-number-" + i } })).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });

  test("prices an order from the ticket price plus the booking fee, with sequential order numbers", async () => {
    const { call, signUp, eventId } = startApp();
    const cookie = await signUp("dee@example.com");
    const first = await call("/api/orders", { cookie, body: { eventId, quantity: 2 } });
    expect(first.status).toBe(201);
    expect(first.body.order).toMatchObject({ order_no: "TK-1001", ticket_cents: 5000, fee_cents: 300, total_cents: 5300, status: "pending" });
    const second = await call("/api/orders", { cookie, body: { eventId, quantity: 1 } });
    expect(second.body.order.order_no).toBe("TK-1002");
  });

  test("an admin's fee change applies to the next order, and members can't change settings", async () => {
    const { db, call, signUp, eventId } = startApp();
    const adminCookie = await signUp("boss@example.com");
    db.query("UPDATE accounts SET is_admin = 1 WHERE email = 'boss@example.com'").run();
    const memberCookie = await signUp("eve@example.com");
    expect((await call("/api/admin/settings", { method: "PUT", cookie: memberCookie, body: { bookingFeeCents: 0 } })).status).toBe(403);
    const updated = await call("/api/admin/settings", { method: "PUT", cookie: adminCookie, body: { bookingFeeCents: 400 } });
    expect(updated.body.settings).toEqual({ bookingFeeCents: 400 });
    const order = await call("/api/orders", { cookie: memberCookie, body: { eventId, quantity: 1 } });
    expect(order.body.order.fee_cents).toBe(400);
  });

  test("housekeeping expires stale orders and reminds each order once", async () => {
    const { db, signUp, eventId } = startApp();
    await signUp("fay@example.com");
    const now = 1_900_000_000_000;
    const minute = 60_000;
    const insert = db.query("INSERT INTO orders (order_no, account_id, event_id, quantity, ticket_cents, fee_cents, total_cents, created_at) VALUES (?, 1, ?, 1, 2500, 150, 2650, ?) RETURNING id");
    const stale = insert.get("TK-1", eventId, now - 31 * minute) as { id: number };
    const due = insert.get("TK-2", eventId, now - 20 * minute - 30_000) as { id: number };
    const fresh = insert.get("TK-3", eventId, now - 5 * minute) as { id: number };

    expect(runHousekeeping(db, now, minute)).toEqual({ expired: 1, reminded: 1 });
    expect(runHousekeeping(db, now + minute, minute)).toEqual({ expired: 0, reminded: 0 });

    const status = (id: number) => (db.query("SELECT status FROM orders WHERE id = ?").get(id) as { status: string }).status;
    expect([status(stale.id), status(due.id), status(fresh.id)]).toEqual(["expired", "pending", "pending"]);
    const reminders = db.query("SELECT order_id FROM sent_emails WHERE kind = 'payment-reminder'").all();
    expect(reminders).toEqual([{ order_id: due.id }]);
  });
});
