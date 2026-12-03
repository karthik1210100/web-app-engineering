import type { CreateLinkInput } from "../shared/contracts";
import { AppError } from "./errors";
import type { Cursor, Link, LinkRepository } from "./ports";

export type LinkDeps = {
  links: LinkRepository; newId: () => string; newCode: () => string; now: () => number;
  /** Bounds every user's storage, so one account can't fill the database. */
  maxLinksPerUser: number;
};

export function makeLinks(deps: LinkDeps) {
  return {
    async create(ownerId: string, input: CreateLinkInput): Promise<Link> {
      for (let attempt = 0; attempt < 3; attempt++) {
        const link: Link = { id: deps.newId(), code: deps.newCode(), url: input.url, clicks: 0, createdAt: deps.now() };
        const result = await deps.links.insert(ownerId, link, deps.maxLinksPerUser);
        if (result === "created") return link;
        if (result === "limit_reached")
          throw new AppError("conflict", `You can keep up to ${deps.maxLinksPerUser} links. Delete one to add another.`);
      }
      throw new Error("Could not allocate a unique short code in 3 attempts");
    },

    /** Fetches one extra row to learn whether another page exists, without a COUNT(*). */
    async list(ownerId: string, after: Cursor | null, limit: number) {
      const rows = await deps.links.listForOwner(ownerId, after, limit + 1);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return { links: page, next: rows.length > limit && last ? { createdAt: last.createdAt, id: last.id } : null };
    },

    async remove(ownerId: string, id: string): Promise<void> {
      if (!(await deps.links.deleteOwned(ownerId, id))) throw new AppError("not_found", "Link not found");
    },

    resolve: (code: string) => deps.links.resolve(code),
  };
}
export type Links = ReturnType<typeof makeLinks>;
