import { useEffect, useState, type FormEvent } from "react";
import { ApiError, createTask, listTasks, login, setDone, type Task } from "./api";

export function App() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setTasks(await listTasks());
      setSignedOut(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      else setError("Could not load tasks");
    }
  }
  useEffect(() => { void load(); }, []);

  async function onLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    try {
      await login(String(form.get("email")), String(form.get("password")));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not log in");
    }
  }

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const title = String(new FormData(formEl).get("title"));
    try {
      const task = await createTask(title);
      setTasks((t) => [task, ...(t ?? [])]);
      formEl.reset();
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add the task");
    }
  }

  async function onToggle(task: Task) {
    const updated = await setDone(task.id, !task.done);
    setTasks((t) => t?.map((x) => (x.id === updated.id ? updated : x)) ?? null);
  }

  if (signedOut) {
    return (
      <form onSubmit={onLogin}>
        <h1>Team Tasks</h1>
        <label>Email <input name="email" type="email" autoComplete="email" required /></label>
        <label>Password <input name="password" type="password" autoComplete="current-password" required /></label>
        <button type="submit">Log in</button>
        {error && <p role="alert">{error}</p>}
      </form>
    );
  }

  return (
    <main>
      <h1>Team Tasks</h1>
      <form onSubmit={onAdd}>
        <label>New task <input name="title" maxLength={200} required /></label>
        <button type="submit">Add</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {tasks === null ? <p>Loading…</p> : tasks.length === 0 ? <p>Nothing to do.</p> : (
        <ul>
          {tasks.map((t) => (
            <li key={t.id}>
              <label><input type="checkbox" checked={t.done} onChange={() => onToggle(t)} /> {t.title}</label>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
