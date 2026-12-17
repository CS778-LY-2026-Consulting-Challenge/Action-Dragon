# Backend

NestJS API for Action Dragon. Everything is served under `/api`.

PSA: With user personalization update, because I put avatar in, multer and sharp package is needed. I installed it and it should be included in the package, but if the code returns error on your side, run `npm i multer sharp` and `npm i -D @types/multer` in the backend folder

## Run it

```sh
npm run setup      # creates local .env and installs dependencies
# Set DATABASE_URL in .env, then run npm run db:generate
npm run start:dev  # http://localhost:3000/api
```

Check it is alive:

```sh
curl http://localhost:3000/api/health
# {"data":{"status":"ok","database":"connected"},"message":"ok"}
```

## Sign in

Accounts live in the `users` table. There are two ways in:

- **Google** (any Google account, including Gmail): set `GOOGLE_CLIENT_ID` in `.env` to the team's Web client ID, and the same value as `VITE_GOOGLE_CLIENT_ID` in `frontend/.env.local`. The frontend's Google button posts the credential to `POST /api/auth/google`.
- **Email sign-up** (non-Gmail addresses): ask for a code, then create the account with it. Without `SMTP_URL` the code is printed in the API log, so no mail account is needed locally.

```sh
curl -X POST http://localhost:3000/api/auth/signup/start \
  -H 'Content-Type: application/json' -d '{"email":"you@example.com"}'
# copy the 6-digit code from the API log, then:
curl -X POST http://localhost:3000/api/auth/signup/complete \
  -H 'Content-Type: application/json' -c cookie.txt \
  -d '{"email":"you@example.com","code":"123456","displayName":"You","password":"at least 8 chars","ageConfirmed":true}'

# later, sign in with email and password
curl -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' -c cookie.txt \
  -d '{"email":"you@example.com","password":"at least 8 chars"}'

curl -b cookie.txt http://localhost:3000/api/auth/me

# forgot the password: ask for a code, then set a new password with it
curl -X POST http://localhost:3000/api/auth/password/start \
  -H 'Content-Type: application/json' -d '{"email":"you@example.com"}'
curl -X POST http://localhost:3000/api/auth/password/complete \
  -H 'Content-Type: application/json' -c cookie.txt \
  -d '{"email":"you@example.com","code":"123456","password":"a new password"}'
```

Rules (code expiry, resend limits, account linking) are in `docs/api-contract.md` under 登录与身份.

## Adding your own endpoints

Copy `src/modules/auth/` and rename it. A module is three files plus one line
elsewhere.

**1. `src/modules/items/items.controller.ts`**

```ts
import { Controller, Get, Post, Body } from '@nestjs/common';
import { Auth } from '@/common/decorators/auth.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { ItemsService } from './items.service';
import { CreateItemDto } from './dto/create-item.dto';

@Auth() // every route in this controller needs a logged-in user
@Controller('items') // becomes /api/items
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @Get()
  findAll(@CurrentUser('userId') userId: string) {
    return this.items.findAll(userId);
  }

  @Post()
  create(@CurrentUser('userId') userId: string, @Body() dto: CreateItemDto) {
    return this.items.create(userId, dto);
  }
}
```

**2. `src/modules/items/items.service.ts`** — the actual work goes here.

**3. `src/modules/items/items.module.ts`**

```ts
import { Module } from '@nestjs/common';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';

@Module({
  controllers: [ItemsController],
  providers: [ItemsService],
})
export class ItemsModule {}
```

**4. Register it** in `src/app.module.ts` → add `ItemsModule` to `imports`.
That is the only file outside your own folder that you touch.

## Three things to know

### `@Auth()` — who needs to be logged in

Routes are **open by default**. Add `@Auth()` to a controller (all its routes)
or to a single method. `@Public()` opts one method back out of a controller
that has `@Auth()`.

Without a valid cookie the request gets `401` before your code runs.

### `@CurrentUser()` — who is calling

```ts
@CurrentUser('userId') userId: string   // just the id
@CurrentUser() user                     // { userId, email }
```

It comes from the JWT inside the auth cookie. `src/modules/auth/jwt.strategy.ts`
verifies the cookie and decides what this object contains — that is the only
place it is set.

### Responses are wrapped

Return plain data from the controller:

```ts
return { id: '1', name: 'Lightning Bolt' };
```

The client receives:

```json
{ "data": { "id": "1", "name": "Lightning Bolt" }, "message": "ok" }
```

`src/common/interceptors/response.interceptor.ts` adds the wrapper, and the
frontend's `src/api/client.ts` unwraps it, so frontend code sees the inner object.
**Do not wrap it yourself.**

### Request bodies are validated

Declare a DTO with `class-validator` and the body is checked before your method
runs:

```ts
import { IsString, IsInt, Min } from 'class-validator';

export class CreateItemDto {
  @IsString() cardId: string;
  @IsInt() @Min(1) quantity: number;
}
```

A field the DTO does not declare is **rejected**, not ignored. If a request
fails with "property X should not exist", add it to the DTO.

## Folder layout

```
src/
├── main.ts                       startup: /api prefix, CORS, cookies, validation
├── app.module.ts                 register your module here
├── common/
│   ├── decorators/               @Auth  @Public  @CurrentUser
│   ├── guards/jwt.guard.ts       enforces @Auth
│   └── interceptors/             the { data, message } wrapper
├── health/                       GET /api/health, used by deployment
└── modules/
    └── auth/                     login, /me, logout — copy this as a template
```

## Database and identity

- **Identity.** Accounts are rows in `users`. Email accounts store a scrypt password hash; Google accounts store the
  Google account ID in `google_sub`. The JWT subject is the user's UUID, so the controller, the cookie and the guard did not change.
- **Google login.** While the Google project is in Testing, only Google accounts on its test-user list can sign in
  (up to 100). Ask Pony to add yours.

## Import a Scryfall catalog

Run these commands from `backend/` with `NODE_ENV=development` and the local
`action_dragon` connection configured in `.env`. Check that both migrations
are applied before importing the bundled 20-printing sample.

```powershell
npm run db:status
npm run db:seed:cards -- --sample
```

The sample includes ordinary and multi-face printings. The three original
business-test cards remain separate. Omitting `--sample` also seeds the
team's larger development list. To import another local, uncompressed Scryfall
JSONL file, supply one printing per line and its actual retrieval time:

```powershell
npm run db:import-catalog -- .\cards.jsonl --fetched-at 2026-12-02T00:00:00Z
```

Replace the example timestamp with the time your system obtained the data.
A record's `price_observed_at` takes precedence. Without either timestamp the
importer uses the import start time. On replays, supply the original observation
time to preserve snapshot timestamps. Prices, USD amounts and their timestamp
update together. An older snapshot cannot overwrite newer prices.

The importer upserts by `scryfall_id` and retains local UUIDs used by items and
wishlists. It skips digital-only printings, unknown digital status and missing or
invalid Oracle IDs, and reports counts by reason. Invalid input rolls back the
file. An identical sample replay reports 20 accepted records and zero changes
when the catalog already matches. See the [database field dictionary](../docs/database-schema.md).

## Conventions

Commit messages are checked automatically:

```
feat(collection): add trade quantity to the items API
fix(matching): exclude items with a trade quantity of zero
```

`type: lowercase summary`, no full stop. Types: `feat` `fix` `docs` `chore`
`refactor` `test`. Staged files are linted and formatted on commit, so do not
worry about spacing or quotes.
