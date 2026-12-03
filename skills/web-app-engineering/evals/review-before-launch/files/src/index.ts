import type { Database } from "bun:sqlite";
import { fileAudit, type Audit } from "./audit";
import {
  clearedSessionCookie, confirmPasswordReset, currentUser, login, loginLimiter, requestPasswordReset, requireUser,
  sessionCookie, signup, updateProfile,
} from "./auth";
import { cardBalance, cardHistory, myCards, purchaseCard, redeemCard, type PurchaseInput } from "./cards";
import { openDb } from "./db";
import { ordersCsv } from "./export";
import { escapeHtml, HttpError, readJson, send } from "./http";
import { consoleMailer, type Mailer } from "./mailer";
import { deliver, saveWebhook, testWebhook, webhookFor } from "./webhooks";

export type ServerOptions = { port?: number; audit?: Audit; mailer?: Mailer; production?: boolean };
type Req = Request & { params: Record<string, string> };

export function createServer(db: Database, opts: ServerOptions = {}) {
  const audit = opts.audit ?? fileAudit(Bun.env.AUDIT_LOG ?? "audit.log");
  const mailer = opts.mailer ?? consoleMailer;
  const secure = opts.production ?? Bun.env.NODE_ENV === "production";
  const limiter = loginLimiter();

  const handle = (fn: (req: Req) => Response | Promise<Response>) => async (req: Req) => {
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof HttpError) return send({ error: err.message }, err.status);
      console.error(`${req.method} ${new URL(req.url).pathname} failed`, err);
      return send({ error: "Something went wrong. Please try again." }, 500);
    }
  };

  async function signIn(req: Request, email: string, password: string) {
    limiter.check(email);
    try {
      const token = await login(db, req, email, password);
      limiter.succeed(email);
      return token;
    } catch (err) {
      if (err instanceof HttpError && err.status === 401) limiter.fail(email);
      throw err;
    }
  }

  const loginPage = (next: string, error = "") => new Response(
    `<!doctype html><title>Sign in</title><form method="post" action="/login">
      ${error ? `<p role="alert">${escapeHtml(error)}</p>` : ""}
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <label>Email <input name="email" type="email" autocomplete="email" required></label>
      <label>Password <input name="password" type="password" autocomplete="current-password" required></label>
      <button>Sign in</button></form>`,
    { status: error ? 401 : 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

  return Bun.serve({
    port: opts.port ?? 0,
    maxRequestBodySize: 64 * 1024,
    routes: {
      "/api/signup": {
        POST: handle(async (req) => {
          await signup(db, await readJson(req));
          return send({ ok: true }, 201);
        }),
      },
      "/api/login": {
        POST: handle(async (req) => {
          const { email, password } = await readJson<{ email?: string; password?: string }>(req);
          if (typeof email !== "string" || typeof password !== "string") throw new HttpError(400, "Email and password are required");
          const token = await signIn(req, email, password);
          return send({ ok: true }, 200, { "Set-Cookie": sessionCookie(token, secure) });
        }),
      },
      "/api/logout": {
        POST: handle(() => send({ ok: true }, 200, { "Set-Cookie": clearedSessionCookie })),
      },
      // The storefront's server-rendered sign-in page; `next` is where to go afterwards.
      "/login": {
        GET: handle((req) => {
          const next = new URL(req.url).searchParams.get("next") ?? "/account";
          if (currentUser(db, req)) return new Response(null, { status: 302, headers: { Location: next } });
          return loginPage(next);
        }),
        POST: handle(async (req) => {
          const form = await req.formData();
          const next = String(form.get("next") ?? "/account");
          try {
            const token = await signIn(req, String(form.get("email") ?? ""), String(form.get("password") ?? ""));
            return new Response(null, { status: 303, headers: { Location: next, "Set-Cookie": sessionCookie(token, secure) } });
          } catch (err) {
            if (err instanceof HttpError && err.status === 401) return loginPage(next, err.message);
            throw err;
          }
        }),
      },
      "/api/password-reset": {
        POST: handle(async (req) => {
          const { email } = await readJson<{ email?: string }>(req);
          if (typeof email === "string") await requestPasswordReset(db, mailer, email);
          return send({ ok: true }, 202);
        }),
      },
      "/api/password-reset/confirm": {
        POST: handle(async (req) => {
          await confirmPasswordReset(db, await readJson(req));
          return send({ ok: true });
        }),
      },
      "/api/me": {
        GET: handle((req) => send(requireUser(db, req))),
        PATCH: handle(async (req) => {
          const user = requireUser(db, req);
          updateProfile(db, user.id, await readJson<Record<string, unknown>>(req));
          return send(currentUser(db, req));
        }),
      },
      "/api/cards": {
        GET: handle((req) => send(myCards(db, requireUser(db, req).id))),
        POST: handle(async (req) => {
          const user = requireUser(db, req);
          return send(purchaseCard(db, user.id, await readJson<PurchaseInput>(req)), 201);
        }),
      },
      "/api/cards/:code/balance": {
        GET: handle((req) => send(cardBalance(db, req.params.code!))),
      },
      "/api/cards/:code/redeem": {
        POST: handle(async (req) => {
          const merchant = requireUser(db, req, "merchant");
          const { amount } = await readJson<{ amount?: unknown }>(req);
          const result = await redeemCard(db, audit, merchant.id, req.params.code!, amount);
          const url = webhookFor(db, merchant.id);
          if (url) void deliver(url, { type: "card.redeemed", cardId: result.cardId, amount, balance: result.balance });
          return send({ balance: result.balance });
        }),
      },
      "/api/merchant/webhook": {
        PUT: handle(async (req) => {
          const merchant = requireUser(db, req, "merchant");
          const { url } = await readJson<{ url?: unknown }>(req);
          return send(saveWebhook(db, merchant.id, url));
        }),
      },
      "/api/merchant/webhook/test": {
        POST: handle(async (req) => {
          const merchant = requireUser(db, req, "merchant");
          const { url } = await readJson<{ url?: unknown }>(req);
          return send(await testWebhook(url ?? webhookFor(db, merchant.id)));
        }),
      },
      "/api/admin/cards/:id/:kind": {
        GET: handle((req) => {
          requireUser(db, req, "admin");
          const id = Number(req.params.id);
          if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Card id must be a positive integer");
          return send(cardHistory(db, id, req.params.kind!));
        }),
      },
      "/api/admin/orders.csv": {
        GET: handle((req) => {
          requireUser(db, req, "admin");
          return new Response(ordersCsv(db), {
            headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="orders.csv"' },
          });
        }),
      },
    },
    fetch: () => send({ error: "Not found" }, 404),
  });
}

if (import.meta.main) {
  const server = createServer(openDb(Bun.env.DB_PATH), { port: Number(Bun.env.PORT ?? 3000) });
  console.log(`Gift card API on ${server.url}`);
}
