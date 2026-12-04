# Homegoods shop

The storefront for our home goods catalogue: a Bun server with a small JSON API and a React page.

```bash
bun install
bun run dev        # http://localhost:3000
bun test
bun run typecheck
bun run build      # production bundle in dist/
```

## API

| Route | Returns |
|---|---|
| `GET /api/me` | the signed-in customer (currently always the guest) |
| `GET /api/products` | every product, without descriptions |
| `GET /api/products/:id` | one product, with its description |
| `GET /api/products/:id/reviews` | a product's reviews |
| `GET /api/search?q=` | the 24 best matches for a query |
| `GET /images/:id.svg` | a placeholder image for a product |

The catalogue is generated from a fixed seed at startup, so it's the same on every run.
