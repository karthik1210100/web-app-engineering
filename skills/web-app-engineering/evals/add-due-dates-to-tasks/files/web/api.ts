export type Task = { id: number; title: string; done: boolean; createdAt: string };
export type FieldError = { field?: string; detail: string };

export class ApiError extends Error {
  constructor(readonly status: number, readonly errors: FieldError[]) {
    super(errors[0]?.detail ?? `Request failed (${status})`);
  }
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: init.method ?? "GET",
    headers: init.body === undefined ? {} : { "Content-Type": "application/json" },
    body: init.body === undefined ? null : JSON.stringify(init.body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.errors ?? [{ detail: `Request failed (${res.status})` }]);
  return data as T;
}

export const login = (email: string, password: string) => call<{ ok: true }>("/api/login", { method: "POST", body: { email, password } });
export const listTasks = () => call<{ tasks: Task[] }>("/api/tasks").then((r) => r.tasks);
export const createTask = (title: string) => call<Task>("/api/tasks", { method: "POST", body: { title } });
export const setDone = (id: number, done: boolean) => call<Task>(`/api/tasks/${id}`, { method: "PATCH", body: { done } });
