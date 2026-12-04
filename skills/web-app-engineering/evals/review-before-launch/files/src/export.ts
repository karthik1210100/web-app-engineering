import type { Database } from "bun:sqlite";

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

type OrderRow = {
  id: number; email: string; recipient_name: string; message: string; amount: number; code: string; created_at: number;
};

/** Every order, for the finance spreadsheet. */
export function ordersCsv(db: Database): string {
  const rows = db
    .query(`SELECT p.id, u.email, p.recipient_name, p.message, p.amount, c.code, p.created_at
            FROM purchases p JOIN users u ON u.id = p.user_id JOIN cards c ON c.id = p.card_id
            ORDER BY p.id`)
    .all() as OrderRow[];
  const lines = rows.map((r) =>
    [r.id, r.email, r.recipient_name, r.message, r.amount.toFixed(2), r.code, new Date(r.created_at * 1000).toISOString()]
      .map(csvCell)
      .join(","),
  );
  return ["order_id,buyer_email,recipient,message,amount,card_code,purchased_at", ...lines].join("\n");
}
