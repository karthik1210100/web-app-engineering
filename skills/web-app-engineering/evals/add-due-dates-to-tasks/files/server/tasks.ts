import type { Database } from "bun:sqlite";

export type Task = { id: number; title: string; done: boolean; createdAt: string };

type Row = { id: number; title: string; done: number; created_at: string };
const toTask = (r: Row): Task => ({ id: r.id, title: r.title, done: r.done === 1, createdAt: r.created_at });

export function listTasks(db: Database, userId: number): Task[] {
  return db.query<Row, { user: number }>(
    "SELECT id, title, done, created_at FROM tasks WHERE user_id = $user ORDER BY done, created_at DESC LIMIT 200")
    .all({ user: userId }).map(toTask);
}

export function createTask(db: Database, userId: number, input: { title: string }): Task {
  return toTask(db.query<Row, { user: number; title: string }>(
    "INSERT INTO tasks (user_id, title) VALUES ($user, $title) RETURNING id, title, done, created_at")
    .get({ user: userId, title: input.title })!);
}

/** The updated task, or null when it doesn't exist or belongs to someone else. */
export function setDone(db: Database, userId: number, id: number, done: boolean): Task | null {
  const row = db.query<Row, { id: number; user: number; done: number }>(
    "UPDATE tasks SET done = $done WHERE id = $id AND user_id = $user RETURNING id, title, done, created_at")
    .get({ id, user: userId, done: done ? 1 : 0 });
  return row ? toTask(row) : null;
}
