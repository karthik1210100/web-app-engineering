// What the use cases need from the outside world. Adapters in src/infrastructure
// implement these. They return promises so a SQLite adapter can later be swapped
// for Postgres (Bun.sql) without touching a use case.
export type User = { id: string; email: string; passwordHash: string };
export type Link = { id: string; code: string; url: string; clicks: number; createdAt: number };
export type Cursor = { createdAt: number; id: string };

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  /** Throws AppError("conflict") when the email is taken. */
  insert(user: User & { createdAt: number }): Promise<void>;
}

export interface SessionRepository {
  insert(session: { tokenHash: string; userId: string; expiresAt: number }): Promise<void>;
  findUserId(tokenHash: string, now: number): Promise<string | null>;
  delete(tokenHash: string): Promise<void>;
}

export interface LinkRepository {
  /** False when the code is already taken. */
  /** Adds the link unless its code is taken or the owner already has `maxLinks`. One statement decides both. */
  insert(ownerId: string, link: Link, maxLinks: number): Promise<"created" | "code_taken" | "limit_reached">;
  /** Newest first, strictly after `after` when given. */
  listForOwner(ownerId: string, after: Cursor | null, limit: number): Promise<Link[]>;
  /** False when the link doesn't exist or belongs to someone else. */
  deleteOwned(ownerId: string, id: string): Promise<boolean>;
  /** The target URL, counting the visit; null when unknown. */
  resolve(code: string): Promise<string | null>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}
