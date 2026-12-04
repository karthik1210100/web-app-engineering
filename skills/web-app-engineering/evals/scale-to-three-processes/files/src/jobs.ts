import type { Database } from "bun:sqlite";

const EXPIRE_AFTER_MS = 30 * 60 * 1000;
const REMIND_AFTER_MS = 20 * 60 * 1000;

/**
 * One housekeeping pass. Unpaid orders older than 30 minutes expire, and every order that passed the
 * 20-minute mark since the previous pass gets a payment reminder.
 */
export function runHousekeeping(db: Database, now: number, intervalMs: number): { expired: number; reminded: number } {
  const expired = db
    .query("UPDATE orders SET status = 'expired' WHERE status = 'pending' AND created_at <= ?")
    .run(now - EXPIRE_AFTER_MS).changes;
  const due = db
    .query("SELECT id, account_id FROM orders WHERE status = 'pending' AND created_at <= ? AND created_at > ?")
    .all(now - REMIND_AFTER_MS, now - REMIND_AFTER_MS - intervalMs) as { id: number; account_id: number }[];
  for (const order of due) sendEmail(db, order.account_id, order.id, "payment-reminder", now);
  return { expired, reminded: due.length };
}

/** Hands the email to the mail provider (stubbed here) and keeps a record of it. */
function sendEmail(db: Database, accountId: number, orderId: number, kind: string, now: number): void {
  db.query("INSERT INTO sent_emails (account_id, order_id, kind, sent_at) VALUES (?, ?, ?, ?)").run(accountId, orderId, kind, now);
}

export function startHousekeeping(db: Database, intervalMs: number): Timer {
  return setInterval(() => {
    try {
      const result = runHousekeeping(db, Date.now(), intervalMs);
      if (result.expired || result.reminded) console.log(JSON.stringify({ msg: "housekeeping", ...result }));
    } catch (err) {
      console.error("housekeeping failed", err);
    }
  }, intervalMs);
}
