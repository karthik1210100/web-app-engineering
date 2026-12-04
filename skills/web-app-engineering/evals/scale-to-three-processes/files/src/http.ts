// Small helpers shared by the routes.

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly field?: string) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function errorResponse(err: HttpError): Response {
  return json({ errors: [{ ...(err.field ? { field: err.field } : {}), detail: err.message }] }, err.status);
}

/** The request body as a JSON object. Only JSON is accepted, which also keeps cross-site forms out. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get("content-type")?.includes("application/json")) throw new HttpError(415, "Send the body as JSON");
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "The body must be a JSON object");
  return body as Record<string, unknown>;
}

export function text(body: Record<string, unknown>, field: string, max: number): string {
  const value = body[field];
  if (typeof value !== "string" || !value.trim()) throw new HttpError(422, `${field} is required`, field);
  if (value.length > max) throw new HttpError(422, `${field} is too long`, field);
  return value.trim();
}

export function integer(body: Record<string, unknown>, field: string, min: number, max: number): number {
  const value = body[field];
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(422, `${field} must be a whole number from ${min} to ${max}`, field);
  }
  return value;
}

export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  return `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
}
