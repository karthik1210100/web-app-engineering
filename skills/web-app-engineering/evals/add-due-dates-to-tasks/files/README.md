# Team Tasks

A small task list for our team. Bun + React + SQLite.

```bash
bun install
bun run seed     # creates demo@example.com / demo-password-123
bun run dev      # http://localhost:3000
bun test
```

Code layout:

- `server/index.ts`: routes (`createServer` is used by the tests too)
- `server/db.ts`: SQLite connection and migrations (`server/migrations/*.sql`, applied in order)
- `server/auth.ts`, `server/tasks.ts`: data access, plain functions that take `db` first
- `server/validate.ts`: request validation, returns `{ ok, value }` or `{ ok: false, errors }`
- `server/http.ts`: `json()`, `fail()` and `readBody()`; every error is `{ errors: [{ field?, detail }] }`
- `web/api.ts`: the only place the frontend calls `fetch`
