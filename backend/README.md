# Backend

NestJS API for Action Dragon. Everything is served under `/api`.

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

Log in as one of the demo accounts (`a@example.com` or `b@example.com`):

```sh
curl -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"b@example.com"}' -c cookie.txt

curl -b cookie.txt http://localhost:3000/api/auth/me
```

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

- **Identity.** PostgreSQL and Prisma now support the nine core tables. `auth.service.ts` still holds two demo accounts in memory. Both
  lookups are marked `TODO (database)`. Hardian must review password/identity verification and the UUID used as JWT subject. Using the existing cookie architecture does not
  change the controller, the cookie or the guard.
- **Google login.** Email-only for now, which is all the demo needs.

## Import a Scryfall catalog

From the backend directory, configure the local PostgreSQL connection as for
`db:init`, apply the team migrations, then run:

```sh
npm run db:import-catalog -- path/to/scryfall-default-cards.jsonl
```

The input is an uncompressed JSONL file with one Scryfall printing per line.
A small file containing a few complete lines works for a smoke test. Importing
the same file twice preserves catalog IDs and reports unchanged records.

## Conventions

Commit messages are checked automatically:

```
feat(collection): add trade quantity to the items API
fix(matching): exclude items with a trade quantity of zero
```

`type: lowercase summary`, no full stop. Types: `feat` `fix` `docs` `chore`
`refactor` `test`. Staged files are linted and formatted on commit, so do not
worry about spacing or quotes.
