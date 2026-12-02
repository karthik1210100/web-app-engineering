// The application's error vocabulary. The HTTP layer maps each kind to a status
// code, so use cases never import HTTP types.
export type AppErrorKind = "bad_request" | "invalid" | "unauthenticated" | "forbidden" | "not_found" | "conflict" | "rate_limited";

export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly field: string | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(kind: AppErrorKind, message: string, options: { field?: string; retryAfterSeconds?: number } = {}) {
    super(message);
    this.name = "AppError";
    this.kind = kind;
    this.field = options.field;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}
