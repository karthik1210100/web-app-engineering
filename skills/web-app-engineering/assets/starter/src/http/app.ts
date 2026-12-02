import type { BunRequest, Server } from "bun";
import { AppError } from "../application/errors";
import type { Auth } from "../application/auth";
import type { Links } from "../application/links";
import { CreateLinkInput, Credentials, ListLinksQuery, type LinkDto, type LinkPage } from "../shared/contracts";
import type { Link } from "../application/ports";
import type { RateLimiter } from "./rate-limit";
import { errorResponse, readJson, toErrorResponse } from "./respond";
import { isCrossSite, SESSION_COOKIE, withSecurityHeaders } from "./security";

export type AppDeps = {
  auth: Auth;
  links: Links;
  loginLimiter: RateLimiter;
  publicOrigin: string;
  production: boolean;
  now: () => number;
};

type Ctx = { req: BunRequest; server: Server<undefined>; requestId: string };
type Handler = (ctx: Ctx) => Promise<Response>;

const toDto = (l: Link): LinkDto => ({ id: l.id, code: l.code, url: l.url, clicks: l.clicks, createdAt: new Date(l.createdAt).toISOString() });
const encodeCursor = (c: { createdAt: number; id: string }) => Buffer.from(JSON.stringify(c)).toString("base64url");
function decodeCursor(raw: string | undefined) {
  if (!raw) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, "base64url").toString());
    if (typeof c?.createdAt === "number" && typeof c?.id === "string") return { createdAt: c.createdAt, id: c.id };
  } catch {}
  throw new AppError("invalid", "Invalid cursor", { field: "cursor" });
}

export function createApi(deps: AppDeps) {
  const cookieOptions = { httpOnly: true, secure: deps.production, sameSite: "lax", path: "/" } as const;

  /** Every API handler runs through here: one place for CSRF, errors, headers and the request id. */
  const handle = (fn: Handler) => async (req: BunRequest, server: Server<undefined>) => {
    const requestId = crypto.randomUUID();
    let res: Response;
    try {
      res = isCrossSite(req, deps.publicOrigin)
        ? errorResponse(403, [{ detail: "Cross-site request refused" }])
        : await fn({ req, server, requestId });
    } catch (error) {
      res = (error as { status?: number }).status === 415
        ? errorResponse(415, [{ detail: "Send the body as application/json" }])
        : toErrorResponse(error, requestId);
    }
    res.headers.set("X-Request-Id", requestId);
    return withSecurityHeaders(res, deps.production);
  };

  const requireUser = async (req: BunRequest) => {
    const userId = await deps.auth.userIdFor(req.cookies.get(SESSION_COOKIE) ?? undefined);
    if (!userId) throw new AppError("unauthenticated", "Sign in to continue");
    return userId;
  };

  const startSession = (req: BunRequest, s: { token: string; expiresAt: number }) =>
    req.cookies.set(SESSION_COOKIE, s.token, { ...cookieOptions, expires: new Date(s.expiresAt) });

  return {
    "/api/auth/signup": {
      POST: handle(async ({ req }) => {
        startSession(req, await deps.auth.signUp(await readJson(req, Credentials)));
        return Response.json({ ok: true }, { status: 201 });
      }),
    },
    "/api/auth/login": {
      POST: handle(async ({ req, server }) => {
        const input = await readJson(req, Credentials);
        const ip = server.requestIP(req)?.address ?? "unknown";
        // Limit per IP and per account: one stops a spray across accounts, the other a focused guess.
        const wait = Math.max(deps.loginLimiter.hit(`ip:${ip}`, deps.now()), deps.loginLimiter.hit(`email:${input.email}`, deps.now()));
        if (wait > 0) throw new AppError("rate_limited", "Too many attempts. Try again shortly.", { retryAfterSeconds: wait });
        startSession(req, await deps.auth.logIn(input));
        return Response.json({ ok: true });
      }),
    },
    "/api/auth/logout": {
      POST: handle(async ({ req }) => {
        await deps.auth.logOut(req.cookies.get(SESSION_COOKIE) ?? undefined);
        req.cookies.delete({ name: SESSION_COOKIE, path: "/" });
        return new Response(null, { status: 204 });
      }),
    },
    "/api/links": {
      GET: handle(async ({ req }) => {
        const userId = await requireUser(req);
        const q = ListLinksQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
        const page = await deps.links.list(userId, decodeCursor(q.cursor), q.limit);
        const body: LinkPage = { links: page.links.map(toDto), nextCursor: page.next ? encodeCursor(page.next) : null };
        return Response.json(body);
      }),
      POST: handle(async ({ req }) => {
        const userId = await requireUser(req);
        const link = await deps.links.create(userId, await readJson(req, CreateLinkInput));
        return Response.json(toDto(link), { status: 201 });
      }),
    },
    "/api/links/:id": {
      DELETE: handle(async ({ req }) => {
        const userId = await requireUser(req);
        await deps.links.remove(userId, (req as BunRequest<"/api/links/:id">).params.id);
        return new Response(null, { status: 204 });
      }),
    },
    "/s/:code": {
      GET: handle(async ({ req }) => {
        const code = (req as BunRequest<"/s/:code">).params.code;
        const url = code.length <= 16 ? await deps.links.resolve(code) : null;
        if (!url) return errorResponse(404, [{ detail: "Short link not found" }]);
        return new Response(null, { status: 302, headers: { Location: url } });
      }),
    },
  };
}
