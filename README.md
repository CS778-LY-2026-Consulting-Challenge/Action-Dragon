# Action Dragon

<h2>Pull and make edit from branches!</h2>
<h1>Never edit on main/root!</h1>
When making a new branch, please try to write your branch as the feature/function you are making.
Also, pull from main regularly so we don't have a mountain of conflicts.

PSA: With user personalization update, because I put avatar in, multer and sharp package is needed. I installed it and it should be included in the package, but if the code returns error on your side, run `npm i multer sharp` and `npm i -D @types/multer` in the backend folder
A five-person team project for MTG collection management and nearby trading. The frontend provides 12 route entry points; the backend keeps the team's JWT / HttpOnly-Cookie demo authentication, unified responses, DTO validation and a database health check. PostgreSQL stores nine business tables plus trade messages.

## Windows PowerShell

Use the Node 22 version pinned in `.nvmrc`; 22.18 or a newer 22.x is recommended. The repository root, `frontend` and `backend` each use their own `package-lock.json`.

```powershell
Set-Location "$env:USERPROFILE\Desktop\Action-Dragon"
npm.cmd ci
npm.cmd run setup
notepad backend/.env
npm.cmd run db:validate
npm.cmd run db:generate
npm.cmd run db:status
```

`setup` preserves an existing `backend/.env` and generates a local JWT secret on the first run. Put the database connection in `DATABASE_URL` in `backend/.env`; special characters in the password must be URL-encoded. If your local `action_dragon` database has already been migrated, you only need to check its status. **Only a new member's empty local development database, or an isolated CI test database**, needs `db:init`. Examples, scripts and real passwords are kept separate, and the frontend environment variables only configure the public API path.

```powershell
# New dedicated development database
npm.cmd run db:init
npm.cmd run db:seed
# Optional: load ~500 real printings (Scryfall) to test card search
npm.cmd run db:seed:cards
# An existing development database can also verify seed idempotency, constraints and message read-back over a reconnect
npm.cmd run db:test
```

## Start and verify

```powershell
npm.cmd run dev
# Or start them separately in two PowerShell windows
npm.cmd run dev:be
npm.cmd run dev:fe
```

Open http://localhost:5173 in the browser. Vite proxies `/api` to http://localhost:3000, and Nest checks the database with `SELECT 1`. Visiting http://localhost:5173/api/health shows `data.status`, `data.database` and `message`. Press Ctrl+C to stop the dev processes; database records are kept.

```powershell
npm.cmd run lint
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run build
# Use this when you want to actively reformat
npm.cmd run format
```

## Team interfaces and data

- Under `frontend/src`, the `pages`, `layouts`, `components`, `api`, `types`, `hooks` and `routes` directories provide the shared page entry points and typed cookie-based requests. For the trade detail and chat entry points you can use the test request id `ad000001-0000-4000-8000-000000000060`. Business pages are marked as not yet implemented.
- `backend/src/common`, `health` and `modules/auth` continue the team skeleton; other business code is added under `backend/src/modules`. `PrismaService` lives in `backend/src/prisma`. The demo accounts `a@example.com` / `b@example.com` are only for local cookie testing; their IDs are independent of the database UUIDs.
- `backend/prisma` holds the original migrations, the schema, the seed and the smoke tests. The seed contains fictional regions, public locations, three users, three printings, a collection and two kinds of wishlist, a trade and one message. Temporary test messages are cleaned up after being read back over a separate connection. In pgAdmin you can inspect the retained chat records under `action_dragon` → `public` → `messages`.
- [Database ER diagram, fields and constraints](docs/database-schema.md) · [API contract and pending items for real authentication](docs/api-contract.md) · [Directory layout and the five-way split of work](docs/project-structure.md) · [Backend usage notes](backend/README.md).

## Collaboration

GitHub Actions runs three rounds of `npm ci`, ESLint, Prettier, TypeScript, Prisma validate and generate, frontend and backend builds, and tests against an isolated PostgreSQL instance on every push to a regular branch and whenever a PR is opened, updated or reopened. Commits follow Conventional Commits.
