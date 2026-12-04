# Tickets API

The JSON API behind our event ticketing site: people sign up, buy tickets for upcoming events, and pay
for their order within 30 minutes. Bun + SQLite, no other services.

It runs as a single Bun process on one VM today.

```bash
bun install
bun run seed      # admin@example.com / admin-password-123, fan@example.com / fan-password-123
bun run start     # http://localhost:3000
bun test
```

## Configuration

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | |
| `DB_PATH` | `tickets.sqlite` | |
| `REUSE_PORT` | off | `1` lets more than one process listen on `PORT` |
| `HOUSEKEEPING_INTERVAL_MS` | `60000` | how often unpaid orders are expired and reminders go out |

## Endpoints

| | |
|---|---|
| `POST /api/signup` `{ email, name, password }` | create an account and sign in |
| `POST /api/login` `{ email, password }` / `POST /api/logout` | |
| `GET /api/me` | the signed-in account |
| `GET /api/events` | upcoming events |
| `POST /api/orders` `{ eventId, quantity }` | reserve tickets; the price includes the booking fee per ticket |
| `GET /api/orders` / `POST /api/orders/:id/pay` | your orders; pay a pending one |
| `GET`/`PUT /api/admin/settings` `{ bookingFeeCents }` | admins only |

Unpaid orders expire after 30 minutes. Buyers get a payment reminder 20 minutes after ordering.
