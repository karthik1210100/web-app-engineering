import type { Database } from "bun:sqlite";
import type { Audit } from "./audit";
import { HttpError } from "./http";

export type PurchaseInput = { amount?: unknown; recipientName?: unknown; message?: unknown };

export function newCardCode() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return String(n! % 1_000_000).padStart(6, "0");
}

export function purchaseCard(db: Database, userId: number, input: PurchaseInput) {
  const { amount, recipientName, message = "" } = input;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 5 || amount > 500) {
    throw new HttpError(400, "Gift cards are between $5 and $500");
  }
  if (typeof recipientName !== "string" || !recipientName.trim() || recipientName.length > 80) {
    throw new HttpError(400, "Add the recipient's name (up to 80 characters)");
  }
  if (typeof message !== "string" || message.length > 500) throw new HttpError(400, "Messages are up to 500 characters");

  return db.transaction(() => {
    const code = newCardCode();
    const card = db.query("INSERT INTO cards (code, balance) VALUES (?, ?) RETURNING id").get(code, amount) as { id: number };
    db.query("INSERT INTO purchases (card_id, user_id, amount, recipient_name, message) VALUES (?, ?, ?, ?, ?)")
      .run(card.id, userId, amount, recipientName.trim(), message);
    return { code, balance: amount };
  })();
}

export function cardBalance(db: Database, code: string) {
  const card = db.query("SELECT balance, currency FROM cards WHERE code = ?").get(code) as
    | { balance: number; currency: string }
    | null;
  if (!card) throw new HttpError(404, "No gift card with that code");
  return card;
}

export async function redeemCard(db: Database, audit: Audit, merchantId: number, code: string, amount: unknown) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, "amount must be a positive number");
  }
  const card = db.query("SELECT id, balance FROM cards WHERE code = ?").get(code) as { id: number; balance: number } | null;
  if (!card) throw new HttpError(404, "No gift card with that code");
  if (card.balance < amount) throw new HttpError(409, "Not enough balance on this card");

  await audit.record("redemption.started", { cardId: card.id, merchantId, amount });
  const balance = card.balance - amount;
  db.query("UPDATE cards SET balance = ? WHERE id = ?").run(balance, card.id);
  db.query("INSERT INTO redemptions (card_id, merchant_id, amount) VALUES (?, ?, ?)").run(card.id, merchantId, amount);
  return { cardId: card.id, balance };
}

export function myCards(db: Database, userId: number) {
  return db
    .query(`SELECT c.code, c.balance, p.amount, p.recipient_name AS recipientName, p.created_at AS createdAt
            FROM purchases p JOIN cards c ON c.id = p.card_id
            WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 100`)
    .all(userId);
}

const HISTORY_TABLES = { purchases: "purchases", redemptions: "redemptions" } as const;

/** Support view: the latest purchases or redemptions on one card. */
export function cardHistory(db: Database, cardId: number, kind: string) {
  const table = HISTORY_TABLES[kind as keyof typeof HISTORY_TABLES];
  if (!table) throw new HttpError(404, "Unknown history type");
  return db.query(`SELECT * FROM ${table} WHERE card_id = ? ORDER BY id DESC LIMIT 100`).all(cardId);
}
