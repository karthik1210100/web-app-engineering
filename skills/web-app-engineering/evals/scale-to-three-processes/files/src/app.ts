import type { Database } from "bun:sqlite";
import { createAccount, findAccount, LoginLimiter, SESSION_TTL_SECONDS, SessionStore, verifyLogin, type Account } from "./auth";
import { errorResponse, HttpError, integer, json, readCookie, readJson, sessionCookie, text } from "./http";
import { createOrder, listOrders, OrderNumbers, payOrder } from "./orders";
import { SettingsCache } from "./settings";

export function createApp(db: Database) {
  const sessions = new SessionStore();
  const loginLimiter = new LoginLimiter();
  const settings = new SettingsCache(db);
  const orderNumbers = new OrderNumbers(db);

  function signedIn(req: Request): Account {
    const token = readCookie(req, "sid");
    const accountId = token ? sessions.accountId(token) : null;
    const account = accountId ? findAccount(db, accountId) : null;
    if (!account) throw new HttpError(401, "Please sign in");
    return account;
  }

  function admin(req: Request): Account {
    const account = signedIn(req);
    if (!account.is_admin) throw new HttpError(403, "Admins only");
    return account;
  }

  function startSession(account: Account, status = 200): Response {
    const token = sessions.create(account.id);
    return json({ account }, status, { "Set-Cookie": sessionCookie(token, SESSION_TTL_SECONDS) });
  }

  async function route(req: Request, url: URL): Promise<Response> {
    const { pathname } = url;
    const method = req.method;

    if (pathname === "/api/signup" && method === "POST") {
      const body = await readJson(req);
      const email = text(body, "email", 254);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(422, "Enter a valid email address", "email");
      const password = text(body, "password", 128);
      if (password.length < 10) throw new HttpError(422, "Use at least 10 characters", "password");
      const account = await createAccount(db, email, text(body, "name", 100), password);
      if (!account) throw new HttpError(409, "There is already an account with that email", "email");
      return startSession(account, 201);
    }

    if (pathname === "/api/login" && method === "POST") {
      const body = await readJson(req);
      const email = text(body, "email", 254);
      const wait = loginLimiter.hit(email);
      if (wait) return json({ errors: [{ detail: "Too many attempts. Try again later." }] }, 429, { "Retry-After": String(wait) });
      const account = await verifyLogin(db, email, text(body, "password", 128));
      if (!account) throw new HttpError(401, "Wrong email or password");
      return startSession(account);
    }

    if (pathname === "/api/logout" && method === "POST") {
      const token = readCookie(req, "sid");
      if (token) sessions.delete(token);
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
    }

    if (pathname === "/api/me" && method === "GET") return json({ account: signedIn(req) });

    if (pathname === "/api/events" && method === "GET") {
      return json({ events: db.query("SELECT id, title, starts_at, price_cents FROM events WHERE starts_at > ? ORDER BY starts_at LIMIT 100").all(Date.now()) });
    }

    if (pathname === "/api/orders" && method === "POST") {
      const account = signedIn(req);
      const body = await readJson(req);
      const result = createOrder(db, orderNumbers, settings, account.id, integer(body, "eventId", 1, Number.MAX_SAFE_INTEGER), integer(body, "quantity", 1, 10));
      if (!result.ok) {
        throw result.reason === "no-such-event"
          ? new HttpError(404, "No such event", "eventId")
          : new HttpError(409, "This event has already started", "eventId");
      }
      return json({ order: result.order }, 201);
    }

    if (pathname === "/api/orders" && method === "GET") return json({ orders: listOrders(db, signedIn(req).id) });

    const pay = pathname.match(/^\/api\/orders\/(\d+)\/pay$/);
    if (pay && method === "POST") {
      const order = payOrder(db, signedIn(req).id, Number(pay[1]));
      if (!order) throw new HttpError(404, "No pending order with that id");
      return json({ order });
    }

    if (pathname === "/api/admin/settings" && method === "GET") {
      admin(req);
      return json({ settings: settings.get() });
    }

    if (pathname === "/api/admin/settings" && method === "PUT") {
      admin(req);
      const body = await readJson(req);
      return json({ settings: settings.update({ bookingFeeCents: integer(body, "bookingFeeCents", 0, 10_000) }) });
    }

    throw new HttpError(404, "Not found");
  }

  return {
    async fetch(req: Request): Promise<Response> {
      try {
        return await route(req, new URL(req.url));
      } catch (err) {
        if (err instanceof HttpError) return errorResponse(err);
        const ref = crypto.randomUUID();
        console.error(JSON.stringify({ msg: "request failed", ref, method: req.method, path: new URL(req.url).pathname, error: String(err) }));
        return json({ errors: [{ detail: `Something went wrong (reference ${ref})` }] }, 500);
      }
    },
  };
}
