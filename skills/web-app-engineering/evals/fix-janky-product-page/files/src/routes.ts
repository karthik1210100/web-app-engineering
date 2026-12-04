import { buildCatalog, reviewsFor, searchProducts, summary } from "./catalog";

const products = buildCatalog();
const byId = new Map(products.map((p) => [p.id, p]));

const COLORS: Record<string, string> = {
  Lighting: "#c08a3e", Furniture: "#7a5c43", Textiles: "#8d6e97", Kitchen: "#4f7c74", Decor: "#b35d4c", Outdoor: "#5c7a3e",
};

function notFound(what: string) {
  return Response.json({ error: `${what} not found` }, { status: 404 });
}

// A simple placeholder image per product until the photo shoot is done.
function placeholder(id: number): Response {
  const product = byId.get(id);
  if (!product) return new Response("Not found", { status: 404 });
  const initials = product.name.split(" ").slice(1).map((w) => w[0]).join("").replace(/[^A-Z]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">` +
    `<rect width="400" height="300" fill="${COLORS[product.category] ?? "#999"}"/>` +
    `<text x="200" y="172" font-family="sans-serif" font-size="72" text-anchor="middle" fill="#fff">${initials}</text></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
}

export function apiRoutes() {
  return {
    "/api/me": () => Response.json({ id: null, name: "Guest" }),

    "/api/products": () => Response.json(products.map(summary)),

    "/api/products/:id": (req: Bun.BunRequest<"/api/products/:id">) => {
      const product = byId.get(Number(req.params.id));
      return product ? Response.json(product) : notFound("Product");
    },

    "/api/products/:id/reviews": (req: Bun.BunRequest<"/api/products/:id/reviews">) => {
      const id = Number(req.params.id);
      return byId.has(id) ? Response.json(reviewsFor(id)) : notFound("Product");
    },

    "/api/search": (req: Request) => {
      const q = new URL(req.url).searchParams.get("q") ?? "";
      return Response.json(searchProducts(products, q));
    },

    "/images/:file": (req: Bun.BunRequest<"/images/:file">) => placeholder(parseInt(req.params.file, 10)),
  };
}
