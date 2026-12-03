import type { Database } from "bun:sqlite";
import type { SettingsCache } from "./settings";

export type Order = {
  id: number;
  order_no: string;
  account_id: number;
  event_id: number;
  quantity: number;
  ticket_cents: number;
  fee_cents: number;
  total_cents: number;
  status: "pending" | "paid" | "expired";
  created_at: number;
};

/** Hands out the order numbers people quote to support: TK-1001, TK-1002, … */
export class OrderNumbers {
  private next: number;

  constructor(db: Database) {
    const row = db.query("SELECT MAX(CAST(SUBSTR(order_no, 4) AS INTEGER)) AS max FROM orders").get() as { max: number | null };
    this.next = (row.max ?? 1000) + 1;
  }

  take(): string {
    return `TK-${this.next++}`;
  }
}

export type CreateOrderResult = { ok: true; order: Order } | { ok: false; reason: "no-such-event" | "event-started" };

export function createOrder(
  db: Database, numbers: OrderNumbers, settings: SettingsCache,
  accountId: number, eventId: number, quantity: number, now = Date.now(),
): CreateOrderResult {
  const event = db.query("SELECT price_cents, starts_at FROM events WHERE id = ?").get(eventId) as { price_cents: number; starts_at: number } | null;
  if (!event) return { ok: false, reason: "no-such-event" };
  if (event.starts_at <= now) return { ok: false, reason: "event-started" };
  const ticketCents = event.price_cents * quantity;
  const feeCents = settings.get().bookingFeeCents * quantity;
  const order = db
    .query(`INSERT INTO orders (order_no, account_id, event_id, quantity, ticket_cents, fee_cents, total_cents, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
    .get(numbers.take(), accountId, eventId, quantity, ticketCents, feeCents, ticketCents + feeCents, now) as Order;
  return { ok: true, order };
}

export function listOrders(db: Database, accountId: number): Order[] {
  return db.query("SELECT * FROM orders WHERE account_id = ? ORDER BY created_at DESC, id DESC LIMIT 100").all(accountId) as Order[];
}

export function payOrder(db: Database, accountId: number, orderId: number): Order | null {
  return db
    .query("UPDATE orders SET status = 'paid' WHERE id = ? AND account_id = ? AND status = 'pending' RETURNING *")
    .get(orderId, accountId) as Order | null;
}
