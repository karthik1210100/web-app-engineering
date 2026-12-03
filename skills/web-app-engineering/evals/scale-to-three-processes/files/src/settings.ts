import type { Database } from "bun:sqlite";

export type Settings = { bookingFeeCents: number };

/** Settings change rarely, so they are read once and kept in memory until an admin changes them. */
export class SettingsCache {
  private current: Settings | null = null;

  constructor(private readonly db: Database) {}

  get(): Settings {
    this.current ??= this.load();
    return this.current;
  }

  update(patch: Partial<Settings>): Settings {
    if (patch.bookingFeeCents !== undefined) {
      this.db
        .query("INSERT INTO settings (key, value) VALUES ('booking_fee_cents', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
        .run(String(patch.bookingFeeCents));
    }
    this.current = this.load();
    return this.current;
  }

  private load(): Settings {
    const rows = this.db.query("SELECT key, value FROM settings").all() as { key: string; value: string }[];
    const values = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return { bookingFeeCents: Number(values.booking_fee_cents ?? 0) };
  }
}
