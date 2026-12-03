import type { Database } from "bun:sqlite";
import { AppError } from "../../application/errors";
import type { Cursor, Link, LinkRepository, SessionRepository, User, UserRepository } from "../../application/ports";

const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === "SQLITE_CONSTRAINT_UNIQUE";

type LinkRow = { id: string; code: string; url: string; clicks: number; created_at: number };
const toLink = (r: LinkRow): Link => ({ id: r.id, code: r.code, url: r.url, clicks: r.clicks, createdAt: r.created_at });

export class SqliteUserRepository implements UserRepository {
  constructor(private readonly db: Database) {}

  async findByEmail(email: string): Promise<User | null> {
    const row = this.db
      .query<{ id: string; email: string; password_hash: string }, { email: string }>(
        "SELECT id, email, password_hash FROM users WHERE email = $email")
      .get({ email });
    return row ? { id: row.id, email: row.email, passwordHash: row.password_hash } : null;
  }

  async insert(user: User & { createdAt: number }): Promise<void> {
    try {
      this.db.query("INSERT INTO users (id, email, password_hash, created_at) VALUES ($id, $email, $hash, $at)")
        .run({ id: user.id, email: user.email, hash: user.passwordHash, at: user.createdAt });
    } catch (e) {
      // The UNIQUE constraint, not an earlier SELECT, decides: two signups racing for one email can't both win.
      if (isUniqueViolation(e)) throw new AppError("conflict", "An account with this email already exists", { field: "email" });
      throw e;
    }
  }
}

export class SqliteSessionRepository implements SessionRepository {
  constructor(private readonly db: Database) {}

  async insert(s: { tokenHash: string; userId: string; expiresAt: number }): Promise<void> {
    this.db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($hash, $user, $exp)")
      .run({ hash: s.tokenHash, user: s.userId, exp: s.expiresAt });
  }

  async findUserId(tokenHash: string, now: number): Promise<string | null> {
    const row = this.db.query<{ user_id: string }, { hash: string; now: number }>(
      "SELECT user_id FROM sessions WHERE token_hash = $hash AND expires_at > $now").get({ hash: tokenHash, now });
    return row?.user_id ?? null;
  }

  async delete(tokenHash: string): Promise<void> {
    this.db.query("DELETE FROM sessions WHERE token_hash = $hash").run({ hash: tokenHash });
  }
}

export class SqliteLinkRepository implements LinkRepository {
  constructor(private readonly db: Database) {}

  async insert(ownerId: string, link: Link, maxLinks: number): Promise<"created" | "code_taken" | "limit_reached"> {
    try {
      // The count check and the insert are one statement, in a transaction that takes the write lock first
      // (IMMEDIATE): two processes adding the owner's last allowed link at once can't both pass the check.
      const { changes } = this.db.transaction(() =>
        this.db.query(`INSERT INTO links (id, owner_id, code, url, clicks, created_at)
                       SELECT $id, $owner, $code, $url, 0, $at
                       WHERE (SELECT COUNT(*) FROM links WHERE owner_id = $owner) < $max`)
          .run({ id: link.id, owner: ownerId, code: link.code, url: link.url, at: link.createdAt, max: maxLinks })).immediate();
      return changes === 1 ? "created" : "limit_reached";
    } catch (e) {
      if (isUniqueViolation(e)) return "code_taken"; // the use case picks another code
      throw e;
    }
  }

  async listForOwner(ownerId: string, after: Cursor | null, limit: number): Promise<Link[]> {
    // Keyset pagination: an index seek on (owner_id, created_at, id), equally fast on page 1 and page 1000.
    const rows = after
      ? this.db.query<LinkRow, { owner: string; at: number; id: string; limit: number }>(
          `SELECT id, code, url, clicks, created_at FROM links
           WHERE owner_id = $owner AND (created_at, id) < ($at, $id)
           ORDER BY created_at DESC, id DESC LIMIT $limit`).all({ owner: ownerId, at: after.createdAt, id: after.id, limit })
      : this.db.query<LinkRow, { owner: string; limit: number }>(
          `SELECT id, code, url, clicks, created_at FROM links
           WHERE owner_id = $owner ORDER BY created_at DESC, id DESC LIMIT $limit`).all({ owner: ownerId, limit });
    return rows.map(toLink);
  }

  async deleteOwned(ownerId: string, id: string): Promise<boolean> {
    // Ownership is part of the WHERE clause, so another user's id matches nothing.
    return this.db.query("DELETE FROM links WHERE id = $id AND owner_id = $owner").run({ id, owner: ownerId }).changes === 1;
  }

  async resolve(code: string): Promise<string | null> {
    // One atomic statement: no read-then-write race between concurrent visits.
    const row = this.db.query<{ url: string }, { code: string }>(
      "UPDATE links SET clicks = clicks + 1 WHERE code = $code RETURNING url").get({ code });
    return row?.url ?? null;
  }
}
