import type { FieldError } from "./http";

export type Result<T> = { ok: true; value: T } | { ok: false; errors: FieldError[] };

const asRecord = (body: unknown): Record<string, unknown> =>
  body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};

export function validateLogin(body: unknown): Result<{ email: string; password: string }> {
  const b = asRecord(body);
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  const password = typeof b.password === "string" ? b.password : "";
  const errors: FieldError[] = [];
  if (!email) errors.push({ field: "email", detail: "Email is required" });
  if (!password) errors.push({ field: "password", detail: "Password is required" });
  return errors.length ? { ok: false, errors } : { ok: true, value: { email, password } };
}

export function validateNewTask(body: unknown): Result<{ title: string }> {
  const b = asRecord(body);
  const title = typeof b.title === "string" ? b.title.trim() : "";
  const errors: FieldError[] = [];
  if (!title) errors.push({ field: "title", detail: "Title is required" });
  else if (title.length > 200) errors.push({ field: "title", detail: "Title must be 200 characters or fewer" });
  return errors.length ? { ok: false, errors } : { ok: true, value: { title } };
}

export function validateTaskUpdate(body: unknown): Result<{ done: boolean }> {
  const b = asRecord(body);
  if (typeof b.done !== "boolean") return { ok: false, errors: [{ field: "done", detail: "done must be true or false" }] };
  return { ok: true, value: { done: b.done } };
}
