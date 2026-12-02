import { afterAll, beforeAll, expect, test } from "bun:test";
import { createUser } from "../server/auth";
import { openDb } from "../server/db";
import { createServer } from "../server/index";

const db = openDb(":memory:");
let server: ReturnType<typeof createServer>;
let base = "";
beforeAll(async () => {
  server = createServer({ db });
  base = server.url.href.replace(/\/$/, "");
  await createUser(db, "ana@example.com", "ana-password-123");
  await createUser(db, "ben@example.com", "ben-password-123");
});
afterAll(() => server.stop(true));

async function session(email: string, password: string) {
  const res = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  expect(res.status).toBe(200);
  const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  return (path: string, init: { method?: string; body?: unknown } = {}) =>
    fetch(`${base}${path}`, {
      method: init.method ?? "GET",
      headers: { cookie, ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
      body: init.body === undefined ? null : JSON.stringify(init.body),
    });
}

test("login with a wrong password is a 401", async () => {
  const res = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "ana@example.com", password: "nope" }) });
  expect(res.status).toBe(401);
});

test("tasks require a session", async () => {
  expect((await fetch(`${base}/api/tasks`)).status).toBe(401);
});

test("creates and lists a task", async () => {
  const ana = await session("ana@example.com", "ana-password-123");
  const created = await ana("/api/tasks", { method: "POST", body: { title: "Write the release notes" } });
  expect(created.status).toBe(201);
  const { tasks } = await (await ana("/api/tasks")).json();
  expect(tasks.map((t: { title: string }) => t.title)).toContain("Write the release notes");
});

test("a blank title is a 422 on title", async () => {
  const ana = await session("ana@example.com", "ana-password-123");
  const res = await ana("/api/tasks", { method: "POST", body: { title: "   " } });
  expect(res.status).toBe(422);
  expect((await res.json()).errors[0].field).toBe("title");
});

test("marks a task done", async () => {
  const ana = await session("ana@example.com", "ana-password-123");
  const task = await (await ana("/api/tasks", { method: "POST", body: { title: "Book the venue" } })).json();
  const res = await ana(`/api/tasks/${task.id}`, { method: "PATCH", body: { done: true } });
  expect((await res.json()).done).toBe(true);
});

test("another user cannot see or change my tasks", async () => {
  const ana = await session("ana@example.com", "ana-password-123");
  const ben = await session("ben@example.com", "ben-password-123");
  const task = await (await ana("/api/tasks", { method: "POST", body: { title: "Private plan" } })).json();
  const bens = (await (await ben("/api/tasks")).json()).tasks.map((t: { id: number }) => t.id);
  expect(bens).not.toContain(task.id);
  expect((await ben(`/api/tasks/${task.id}`, { method: "PATCH", body: { done: true } })).status).toBe(404);
});
