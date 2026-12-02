import type { Database } from "bun:sqlite";
import type { BunRequest } from "bun";
import { logIn, userIdFor } from "./auth";
import { openDb } from "./db";
import { fail, json, readBody } from "./http";
import { createTask, listTasks, setDone } from "./tasks";
import { validateLogin, validateNewTask, validateTaskUpdate } from "./validate";

const COOKIE = "session";

export function createServer({ db, port = 0, page }: { db: Database; port?: number; page?: Bun.HTMLBundle }) {
  const requireUser = (req: BunRequest) => userIdFor(db, req.cookies.get(COOKIE));

  return Bun.serve({
    port,
    routes: {
      "/api/login": {
        POST: async (req) => {
          const input = validateLogin(await readBody(req));
          if (!input.ok) return fail(422, input.errors);
          const token = await logIn(db, input.value.email, input.value.password);
          if (!token) return fail(401, [{ detail: "Email or password is incorrect" }]);
          req.cookies.set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
          return json({ ok: true });
        },
      },
      "/api/tasks": {
        GET: (req) => {
          const userId = requireUser(req);
          if (!userId) return fail(401, [{ detail: "Please log in" }]);
          return json({ tasks: listTasks(db, userId) });
        },
        POST: async (req) => {
          const userId = requireUser(req);
          if (!userId) return fail(401, [{ detail: "Please log in" }]);
          const input = validateNewTask(await readBody(req));
          if (!input.ok) return fail(422, input.errors);
          return json(createTask(db, userId, input.value), 201);
        },
      },
      "/api/tasks/:id": {
        PATCH: async (req) => {
          const userId = requireUser(req);
          if (!userId) return fail(401, [{ detail: "Please log in" }]);
          const input = validateTaskUpdate(await readBody(req));
          if (!input.ok) return fail(422, input.errors);
          const task = setDone(db, userId, Number(req.params.id), input.value.done);
          return task ? json(task) : fail(404, [{ detail: "Task not found" }]);
        },
      },
      "/api/*": () => fail(404, [{ detail: "Not found" }]),
      "/*": page ?? (() => fail(404, [{ detail: "Not found" }])),
    },
    error(error) {
      console.error(error);
      return fail(500, [{ detail: "Something went wrong" }]);
    },
  });
}

if (import.meta.main) {
  const page = (await import("../web/index.html")).default;
  const server = createServer({ db: openDb(process.env.DATABASE_PATH ?? "data/tasks.sqlite"), port: Number(process.env.PORT ?? 3000), page });
  console.log(`Team Tasks on ${server.url}`);
}
