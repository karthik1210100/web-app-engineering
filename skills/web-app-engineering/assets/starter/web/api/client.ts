// The only module in the browser that calls fetch. Every response is parsed by
// its contract schema, and every failure becomes an ApiError.
import type { z } from "zod";
import { ErrorBody, type FieldError } from "../../src/shared/contracts";

export class ApiError extends Error {
  constructor(readonly status: number, readonly errors: FieldError[]) {
    super(errors[0]?.detail ?? `Request failed (${status})`);
    this.name = "ApiError";
  }
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of this.errors) out[e.field ?? "form"] ??= e.detail;
    return out;
  }
}

type Options = { method?: "GET" | "POST" | "DELETE"; body?: unknown; signal?: AbortSignal };

export async function request<S extends z.ZodType>(path: string, schema: S, opts: Options = {}): Promise<z.output<S>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? "GET",
      headers: opts.body === undefined ? {} : { "Content-Type": "application/json" },
      body: opts.body === undefined ? null : JSON.stringify(opts.body),
      signal: opts.signal ?? null,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, [{ detail: "Network error. Check your connection and try again." }]);
  }
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = undefined; }
  if (!res.ok) {
    const parsed = ErrorBody.safeParse(json);
    throw new ApiError(res.status, parsed.success ? parsed.data.errors : [{ detail: `Request failed (${res.status})` }]);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiError(res.status, [{ detail: "Unexpected response from the server." }]);
  return parsed.data;
}
