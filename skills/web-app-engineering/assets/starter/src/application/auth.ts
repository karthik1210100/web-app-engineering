import type { Credentials } from "../shared/contracts";
import { AppError } from "./errors";
import type { PasswordHasher, SessionRepository, UserRepository } from "./ports";

export type AuthDeps = {
  users: UserRepository;
  sessions: SessionRepository;
  hasher: PasswordHasher;
  newId: () => string;
  newToken: () => string;
  hashToken: (token: string) => string;
  now: () => number;
};

export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function makeAuth(deps: AuthDeps) {
  // Verifying against a real hash when the email is unknown keeps the response
  // time the same, so timing doesn't reveal which emails have accounts.
  let dummyHash: Promise<string> | undefined;
  const dummy = () => (dummyHash ??= deps.hasher.hash(deps.newToken()));

  async function startSession(userId: string) {
    const token = deps.newToken();
    const expiresAt = deps.now() + SESSION_TTL_MS;
    await deps.sessions.insert({ tokenHash: deps.hashToken(token), userId, expiresAt });
    return { token, expiresAt };
  }

  return {
    async signUp({ email, password }: Credentials) {
      const id = deps.newId();
      await deps.users.insert({ id, email, passwordHash: await deps.hasher.hash(password), createdAt: deps.now() });
      return startSession(id);
    },

    async logIn({ email, password }: Credentials) {
      const user = await deps.users.findByEmail(email);
      const ok = await deps.hasher.verify(password, user?.passwordHash ?? (await dummy()));
      // One message for both cases, so the response doesn't reveal which emails exist.
      if (!user || !ok) throw new AppError("unauthenticated", "Email or password is incorrect");
      return startSession(user.id);
    },

    async userIdFor(token: string | undefined): Promise<string | null> {
      if (!token || token.length > 100) return null;
      return deps.sessions.findUserId(deps.hashToken(token), deps.now());
    },

    async logOut(token: string | undefined) {
      if (token) await deps.sessions.delete(deps.hashToken(token));
    },
  };
}
export type Auth = ReturnType<typeof makeAuth>;
