# Shop API

The backend for our small online shop. A React storefront (separate repo) calls it.

```bash
bun install
bun run seed    # sample products
bun run dev     # http://localhost:3000
bun test
```

Endpoints:

| Method | Path | |
|---|---|---|
| POST | /api/signup | `{ email, password }` |
| POST | /api/login | `{ email, password }` → session cookie |
| GET | /api/products?q= | search the catalogue |
| POST | /api/orders | `{ items: [{ productId, quantity, price }], currency? }` |
| GET | /api/orders | my orders, with items |
| GET | /api/orders/:id | one order |

Totals are stored in USD cents; `currency` converts the displayed total using
today's rate from our rates provider.
