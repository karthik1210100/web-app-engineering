import { afterAll, describe, expect, test } from "bun:test";
import { apiRoutes } from "../src/routes";

const server = Bun.serve({ port: 0, routes: apiRoutes() });
afterAll(() => server.stop(true));

const get = (path: string) => fetch(new URL(path, server.url));

describe("catalogue API", () => {
  test("lists every product without descriptions", async () => {
    const res = await get("/api/products");
    expect(res.status).toBe(200);
    const products = (await res.json()) as Record<string, unknown>[];
    expect(products).toHaveLength(2000);
    expect(Object.keys(products[0]!).sort()).toEqual(["category", "featuredRank", "id", "image", "name", "priceCents"]);
  });

  test("returns a product's reviews, and 404 for an unknown product", async () => {
    const res = await get("/api/products/42/reviews");
    expect(res.status).toBe(200);
    const reviews = (await res.json()) as { rating: number }[];
    expect(Array.isArray(reviews)).toBe(true);
    for (const review of reviews) expect(review.rating).toBeGreaterThanOrEqual(1);
    expect((await get("/api/products/99999/reviews")).status).toBe(404);
  });

  test("search returns at most 24 matches, best first", async () => {
    const hits = (await (await get("/api/search?q=lamp")).json()) as { name: string; score: number; snippet: string }[];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(24);
    for (let i = 1; i < hits.length; i++) expect(hits[i - 1]!.score).toBeGreaterThanOrEqual(hits[i]!.score);
    expect(hits[0]!.name.toLowerCase()).toContain("lamp");
  });

  test("serves a placeholder image for each product", async () => {
    const res = await get("/images/7.svg");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
  });
});
