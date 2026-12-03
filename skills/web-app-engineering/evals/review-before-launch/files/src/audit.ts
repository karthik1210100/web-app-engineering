import { appendFile } from "node:fs/promises";

export type Audit = { record(event: string, data: Record<string, unknown>): Promise<void> };

/** Appends one JSON line per event. Support reads this file when a customer disputes a redemption. */
export function fileAudit(path: string): Audit {
  return {
    record: (event, data) => appendFile(path, JSON.stringify({ at: new Date().toISOString(), event, ...data }) + "\n"),
  };
}
