import type { PasswordHasher } from "../../application/ports";

export const bunPasswordHasher: PasswordHasher = {
  hash: (password) => Bun.password.hash(password, { algorithm: "argon2id" }),
  verify: (password, hash) => Bun.password.verify(password, hash),
};

/** 256 bits from the OS CSPRNG, URL-safe. For session and reset tokens. */
export function newToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

/** Store only the hash of a token, so a leaked database holds no live sessions. */
export function hashToken(token: string): string {
  return new Bun.CryptoHasher("sha256").update(token).digest("hex");
}

/** 8 URL-safe characters (48 random bits). Collisions are caught by a UNIQUE index and retried. */
export function newShortCode(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(6))).toString("base64url");
}
