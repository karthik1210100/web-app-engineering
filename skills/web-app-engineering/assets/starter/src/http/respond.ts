import { z } from "zod";
import { AppError, type AppErrorKind } from "../application/errors";
import type { FieldError } from "../shared/contracts";

const STATUS: Record<AppErrorKind, number> = {
  bad_request: 400, invalid: 422, unauthenticated: 401, forbidden: 403, not_found: 404, conflict: 409, rate_limited: 429,
};

export const errorResponse = (status: number, errors: FieldError[], headers?: HeadersInit) =>
  Response.json({ errors }, { status, ...(headers ? { headers } : {}) });

/** Maps any thrown value to the one error shape. Unknown errors are logged, never echoed. */
export function toErrorResponse(error: unknown, requestId: string): Response {
  if (error instanceof AppError) {
    const headers = error.retryAfterSeconds ? { "Retry-After": String(error.retryAfterSeconds) } : undefined;
    return errorResponse(STATUS[error.kind], [{ ...(error.field ? { field: error.field } : {}), detail: error.message }], headers);
  }
  if (error instanceof z.ZodError) {
    return errorResponse(422, error.issues.map((i) => ({ ...(i.path.length ? { field: i.path.join(".") } : {}), detail: i.message })));
  }
  console.error(JSON.stringify({ level: "error", requestId, error: error instanceof Error ? error.stack : String(error) }));
  return errorResponse(500, [{ detail: `Something went wrong. Reference: ${requestId}` }]);
}

/** Parses a JSON body against a schema: 415 for the wrong type, 400 for bad JSON, 422 for invalid fields. */
export async function readJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    throw Object.assign(new Error("unsupported media type"), { status: 415 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new AppError("bad_request", "Request body must be valid JSON");
  }
  return schema.parse(body);
}
