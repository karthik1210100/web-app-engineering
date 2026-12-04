import type { Database } from "bun:sqlite";
import { HttpError } from "./http";

function checkUrl(url: unknown): URL {
  if (typeof url !== "string") throw new HttpError(400, "Enter the webhook URL");
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new HttpError(400, "That is not a valid URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new HttpError(400, "Use an http or https URL");
  return parsed;
}

export function saveWebhook(db: Database, merchantId: number, url: unknown) {
  const parsed = checkUrl(url);
  db.query(`INSERT INTO merchants (user_id, webhook_url) VALUES (?, ?)
            ON CONFLICT (user_id) DO UPDATE SET webhook_url = excluded.webhook_url`).run(merchantId, parsed.href);
  return { url: parsed.href };
}

export function webhookFor(db: Database, merchantId: number): string | null {
  const row = db.query("SELECT webhook_url FROM merchants WHERE user_id = ?").get(merchantId) as { webhook_url: string | null } | null;
  return row?.webhook_url ?? null;
}

/** Sends a sample event so merchants can check their endpoint before going live. */
export async function testWebhook(url: unknown) {
  const parsed = checkUrl(url);
  const res = await fetch(parsed, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "test", sentAt: new Date().toISOString() }),
    signal: AbortSignal.timeout(5000),
  });
  return { status: res.status, body: (await res.text()).slice(0, 1000) };
}

/** Exponential backoff with jitter, so retries from many merchants don't arrive in lockstep. */
export function backoffMs(attempt: number) {
  return 500 * 2 ** attempt + Math.random() * 250;
}

export async function deliver(url: string, payload: unknown, attempts = 4): Promise<boolean> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) return true;
      if (res.status < 500) return false;
    } catch {
      // network error or timeout: retry below
    }
    if (attempt + 1 >= attempts) return false;
    await Bun.sleep(backoffMs(attempt));
  }
}
