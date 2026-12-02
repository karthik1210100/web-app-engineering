import type { Database } from "bun:sqlite";

/** Counts statement executions on a bun:sqlite Database, for N+1 guards. Install before the app prepares statements. */
export function countQueries(db: Database): () => number {
  let count = 0;
  const query = db.query.bind(db);
  db.query = ((sql: string) => {
    const stmt = query(sql);
    return new Proxy(stmt, {
      get(target, prop) {
        const value = Reflect.get(target, prop, target);
        if (typeof value !== "function") return value;
        if (["all", "get", "run", "values", "iterate"].includes(String(prop)))
          return (...args: unknown[]) => { count++; return value.apply(target, args); };
        return value.bind(target);
      },
    });
  }) as typeof db.query;
  return () => count;
}
