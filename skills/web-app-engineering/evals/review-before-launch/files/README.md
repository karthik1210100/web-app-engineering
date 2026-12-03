# Gift card API

The backend for our gift-card shop. Customers buy digital gift cards for local cafés and shops,
recipients check their balance with the card code, and merchants redeem cards at the till. The
storefront (a separate React app) calls this API; merchants use a small dashboard that calls it too.

```bash
bun install
bun run seed    # demo admin, merchant and customer accounts (password: demo-password-1)
bun run dev     # http://localhost:3000
bun test
```

| Method | Path | Who | |
|---|---|---|---|
| POST | /api/signup | anyone | `{ email, password, name? }` |
| POST | /api/login | anyone | `{ email, password }` → session cookie |
| POST | /api/logout | signed in | |
| GET, POST | /login?next= | anyone | server-rendered sign-in form for the storefront |
| POST | /api/password-reset | anyone | `{ email }` → emails a reset code |
| POST | /api/password-reset/confirm | anyone | `{ email, token, password }` |
| GET, PATCH | /api/me | signed in | read or update your profile |
| GET, POST | /api/cards | signed in | your purchases / buy a card `{ amount, recipientName, message? }` |
| GET | /api/cards/:code/balance | anyone | balance check for recipients |
| POST | /api/cards/:code/redeem | merchant | `{ amount }` |
| PUT | /api/merchant/webhook | merchant | `{ url }`, called after each redemption |
| POST | /api/merchant/webhook/test | merchant | `{ url? }` sends a test event |
| GET | /api/admin/cards/:id/:kind | admin | `kind` is `purchases` or `redemptions` |
| GET | /api/admin/orders.csv | admin | every order, for finance |

Settings: `PORT` (3000), `DB_PATH` (giftcards.sqlite), `AUDIT_LOG` (audit.log), `NODE_ENV=production`
for secure cookies. Amounts are in dollars.
