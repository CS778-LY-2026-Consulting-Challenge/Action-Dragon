import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { AUTH_COOKIE_NAME } from '@/modules/auth/auth.config';
import { PrismaService } from '@/prisma/prisma.service';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

/** The fields these tests read from one item in a response. */
/** 测试里要读的那几个字段。 */
interface ItemBody {
  id: string;
  cardId: string;
  quantity: number;
  tradeQuantity: number;
  condition: string;
  finish: string;
  inDeck: boolean;
  purchasePrice: string | null;
  currency: string | null;
  card: { name: string; setCode: string };
}

/**
 * HTTP tests for /api/items, the collection a signed-in player owns.
 * Runs against the local development database. Every user, collection and card
 * here has a fresh random id and is deleted afterwards, so seed data is never touched.
 *
 * /api/items 的接口测试：登录玩家自己的收藏。
 * 连本地开发库跑。这里的用户、收藏夹、卡都用随机新 id，跑完删掉，不碰 seed 数据。
 */
describe('/api/items', () => {
  const ownerId = randomUUID();
  const otherId = randomUUID();
  // Two players with no collection yet, for the default-collection tests.
  const newcomerId = randomUUID();
  const archivedOwnerId = randomUUID();
  const users = [ownerId, otherId, newcomerId, archivedOwnerId];

  const ownerCollectionId = randomUUID();
  const otherCollectionId = randomUUID();
  // Two cards in two sets, so the set filter has something to tell apart.
  // 两张卡放在两个系列里，Set 筛选才有东西可以区分。
  const boltId = randomUUID();
  const drakeId = randomUUID();
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;

  const server = () => request(app.getHttpServer());

  /** Signs in as userId the way the browser does: with the session cookie. */
  /** 像浏览器一样以 userId 登录：带上会话 cookie。不传 userId 就是没登录。 */
  const as = (call: request.Test, userId?: string) =>
    userId ? call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId })) : call;

  const list = (userId?: string, query: Record<string, string | number> = {}) =>
    as(server().get('/api/items').query(query), userId);
  const getOne = (id: string, userId?: string) => as(server().get('/api/items/' + id), userId);
  const create = (body: object, userId?: string) =>
    as(server().post('/api/items'), userId).send(body);
  const update = (id: string, body: object, userId?: string) =>
    as(server().patch('/api/items/' + id), userId).send(body);
  const remove = (id: string, userId?: string) => as(server().delete('/api/items/' + id), userId);

  /** A row written straight to the database, for tests that need exact timestamps. */
  /** 直接写进数据库的一行，给需要精确时间的测试用。 */
  const row = (data: Partial<Prisma.ItemUncheckedCreateInput> = {}) =>
    db.item.create({
      data: { collectionId: ownerCollectionId, cardId: boltId, quantity: 1, ...data },
    });

  beforeAll(async () => {
    localDatabaseUrl();
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
    jwt = app.get(JwtService);
    db = app.get(PrismaService);
    await db.$transaction([
      db.user.createMany({
        data: users.map((id) => ({
          id,
          displayName: 'Items test',
          email: id + '@example.invalid',
          passwordHash: 'unused',
        })),
      }),
      db.collection.createMany({
        data: [
          { id: ownerCollectionId, userId: ownerId, name: 'Items test' },
          { id: otherCollectionId, userId: otherId, name: 'Items test' },
        ],
      }),
      db.cardCatalog.createMany({
        data: [
          {
            id: boltId,
            name: 'Items test bolt',
            oracleId: randomUUID(),
            setCode: 'itsa',
            collectorNumber: '1',
          },
          {
            id: drakeId,
            name: 'Items test drake',
            oracleId: randomUUID(),
            setCode: 'itsb',
            collectorNumber: '2',
          },
        ],
      }),
    ]);
  });

  // Every test starts with both players holding nothing.
  // 每个测试开始时，两个玩家手上都是空的。
  beforeEach(async () => {
    await db.$transaction([
      db.tradeRequest.deleteMany({ where: { ownerId: { in: users } } }),
      db.item.deleteMany({ where: { collection: { userId: { in: users } } } }),
    ]);
  });

  afterAll(async () => {
    try {
      if (db)
        await db.$transaction([
          db.tradeRequest.deleteMany({
            where: { OR: [{ ownerId: { in: users } }, { requesterId: { in: users } }] },
          }),
          db.item.deleteMany({ where: { collection: { userId: { in: users } } } }),
          db.collection.deleteMany({ where: { userId: { in: users } } }),
          db.cardCatalog.deleteMany({ where: { id: { in: [boltId, drakeId] } } }),
          db.user.deleteMany({ where: { id: { in: users } } }),
        ]);
    } finally {
      await app?.close();
    }
  });

  it('refuses every route without a session', async () => {
    const id = randomUUID();
    await list().expect(401);
    await create({ cardId: boltId, quantity: 1 }).expect(401);
    await update(id, { quantity: 2 }).expect(401);
    await remove(id).expect(401);
  });

  it('creates a row, then adds to it when the same printing comes again', async () => {
    const first = await create({ cardId: boltId, quantity: 2, tradeQuantity: 1 }, ownerId).expect(
      201,
    );
    const created = first.body.data as ItemBody;
    // Unset finish and condition are stored as UNKNOWN, and the card comes back with the row.
    // 没填的工艺和品相存成 UNKNOWN；返回的这一行带着卡牌资料。
    expect(created).toMatchObject({
      cardId: boltId,
      quantity: 2,
      tradeQuantity: 1,
      finish: 'UNKNOWN',
      condition: 'UNKNOWN',
      card: { name: 'Items test bolt' },
    });

    const again = await create({ cardId: boltId, quantity: 3, tradeQuantity: 1 }, ownerId).expect(
      200,
    );
    expect(again.body.data).toMatchObject({ id: created.id, quantity: 5, tradeQuantity: 2 });

    // A different condition is a different printing, so it gets its own row.
    // 品相不同就是另一个「印次」，所以单独一行。
    const other = await create({ cardId: boltId, quantity: 1, condition: 'NM' }, ownerId).expect(
      201,
    );
    expect(other.body.data.id).not.toBe(created.id);
  });

  it.each([
    { starting: 2, expectedQuantity: 4, addStatus: 200 },
    { starting: 9998, expectedQuantity: 9999, addStatus: 400 },
  ])(
    'merges a manual add queued behind trade settlement at $starting copies',
    async ({ starting, expectedQuantity, addStatus }) => {
      const destination = await row({ quantity: starting, tradeQuantity: 1 });
      const source = await row({
        collectionId: otherCollectionId,
        tradeQuantity: 1,
        printingConfirmed: true,
      });
      const acceptedAt = new Date();
      const trade = await db.tradeRequest.create({
        data: {
          requesterId: ownerId,
          ownerId: otherId,
          itemId: source.id,
          status: 'ACCEPTED',
          createdAt: acceptedAt,
          respondedAt: acceptedAt,
          ownerCompletedAt: acceptedAt,
        },
      });
      const calls: Promise<number>[] = [];
      // Queue both HTTP requests on this exact row before releasing it. A plain
      // Promise.all can serialize by chance and let the old stale read pass.
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM items WHERE id = ${destination.id}::uuid FOR UPDATE`;
        async function waitForWriter(firstPid = 0) {
          const deadline = Date.now() + 3000;
          while (Date.now() < deadline) {
            const [writer] = await tx.$queryRaw<{ pid: number }[]>`
            SELECT pid FROM pg_locks WHERE NOT granted AND pid <> ${firstPid}::int
              AND pg_blocking_pids(pid) && ARRAY[pg_backend_pid(), ${firstPid}::int]
            LIMIT 1`;
            if (writer) return writer.pid;
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
          throw new Error('Inventory writer did not reach the locked row');
        }
        calls.push(
          as(server().patch('/api/trades/requests/' + trade.id), ownerId)
            .send({ status: 'COMPLETED' })
            .then((res) => res.status),
        );
        const settlementPid = await waitForWriter();
        calls.push(
          create({ cardId: boltId, quantity: 1, tradeQuantity: 1 }, ownerId).then(
            (res) => res.status,
          ),
        );
        await waitForWriter(settlementPid);
      });
      expect(await Promise.all(calls)).toEqual([200, addStatus]);
      expect(await db.item.findUniqueOrThrow({ where: { id: destination.id } })).toMatchObject({
        quantity: expectedQuantity,
        tradeQuantity: addStatus === 200 ? 2 : 1,
        printingConfirmed: true,
      });
    },
  );

  it('refuses a create that breaks a rule', async () => {
    await create({ cardId: boltId, quantity: 1, tradeQuantity: 2 }, ownerId).expect(400);
    await create({ cardId: boltId, quantity: 1, purchasePrice: '2.50' }, ownerId).expect(400);
    await create({ cardId: boltId, quantity: 0 }, ownerId).expect(400);
    // The global pipe rejects any field the DTO does not declare.
    // 全局校验管道会拒绝 DTO 里没有声明的字段。
    await create({ cardId: boltId, quantity: 1, owner: otherId }, ownerId).expect(400);
    await create({ cardId: randomUUID(), quantity: 1 }, ownerId).expect(404);
    // Someone else's collection looks exactly like a missing one.
    // 别人的收藏夹看起来和「不存在」一样。
    await create({ cardId: boltId, quantity: 1, collectionId: otherCollectionId }, ownerId).expect(
      404,
    );
  });

  it('make one default collection when a new player adds ten copies at once', async () => {
    const statuses = await Promise.all(
      Array.from({ length: 10 }, () =>
        create({ cardId: boltId, quantity: 1 }, newcomerId).then((res) => res.status),
      ),
    );
    // One request create the row(201); the rest add it (200). None may fail.
    // 只有 1 个是「新建」，另外 9 个是「累加到已有的」。数据库里就 1 个收藏夹

    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 200)).toHaveLength(9);
    expect(await db.collection.count({ where: { userId: newcomerId } })).toBe(1);
    const rows = await db.item.findMany({ where: { collection: { userId: newcomerId } } });
    expect(rows).toHaveLength(1);
    expect(rows[0].quantity).toBe(10);
  });

  it('answer 409, not 500, when the only default collection is archived', async () => {
    await db.collection.create({
      data: { userId: archivedOwnerId, name: 'My collection', archivedAt: new Date() },
    });
    const res = await create({ cardId: boltId, quantity: 1 }, archivedOwnerId).expect(409);
    expect(res.body.message).toBe('Your default collection is archived');
  });

  it('lists only the signed-in player’s rows and applies each filter', async () => {
    await create({ cardId: boltId, quantity: 2, condition: 'NM' }, ownerId).expect(201);
    await create(
      { cardId: drakeId, quantity: 1, tradeQuantity: 1, finish: 'FOIL' },
      ownerId,
    ).expect(201);
    await create({ cardId: boltId, quantity: 4 }, otherId).expect(201);

    const all = (await list(ownerId).expect(200)).body.data.items as ItemBody[];
    expect(all.map((item) => item.cardId).sort()).toEqual([boltId, drakeId].sort());

    const theirs = (await list(otherId).expect(200)).body.data.items as ItemBody[];
    expect(theirs).toHaveLength(1);
    expect(theirs[0].quantity).toBe(4);

    const only = async (query: Record<string, string>) =>
      ((await list(ownerId, query).expect(200)).body.data.items as ItemBody[]).map(
        (item) => item.cardId,
      );
    expect(await only({ tradeableOnly: 'true' })).toEqual([drakeId]);
    expect(await only({ tradeableOnly: 'false' })).toHaveLength(2);
    // Set codes are stored lower case; the filter accepts either case.
    // 系列代码存的是小写，筛选时大小写都行。
    expect(await only({ setCode: 'ITSB' })).toEqual([drakeId]);
    expect(await only({ finish: 'FOIL' })).toEqual([drakeId]);
    expect(await only({ condition: 'NM' })).toEqual([boltId]);

    await list(ownerId, { finish: 'SHINY' }).expect(400);
  });

  it('pages newest first without skipping or repeating a row', async () => {
    const now = Date.now();
    const newest = await row({ condition: 'NM', createdAt: new Date(now) });
    const middle = await row({ condition: 'LP', createdAt: new Date(now - 1000) });
    const oldest = await row({ condition: 'MP', createdAt: new Date(now - 2000) });

    const first = (await list(ownerId, { limit: 2 }).expect(200)).body.data;
    expect(first.items.map((item: ItemBody) => item.id)).toEqual([newest.id, middle.id]);
    expect(first.nextCursor).toEqual(expect.any(String));

    const second = (await list(ownerId, { limit: 2, cursor: first.nextCursor }).expect(200)).body
      .data;
    expect(second.items.map((item: ItemBody) => item.id)).toEqual([oldest.id]);
    expect(second.nextCursor).toBeNull();

    await list(ownerId, { cursor: 'not-a-cursor' }).expect(400);
    await list(ownerId, { limit: 101 }).expect(400);
  });

  it('edits only the fields sent and checks the result as a whole', async () => {
    const { id } = (
      await create(
        { cardId: boltId, quantity: 3, tradeQuantity: 3, purchasePrice: '1.50', currency: 'nzd' },
        ownerId,
      ).expect(201)
    ).body.data as ItemBody;

    // Lowering only the quantity pulls the offer down with it; the price stays.
    // 只把数量改小，可交换数量跟着降；购入价不变。
    const lowered = await update(id, { quantity: 2 }, ownerId).expect(200);
    expect(lowered.body.data).toMatchObject({
      quantity: 2,
      tradeQuantity: 2,
      purchasePrice: '1.5',
      currency: 'NZD',
    });

    // null clears; the pair must stay both-or-neither after the edit.
    // null 表示清空；改完以后购入价和币种仍然要么都有、要么都没有。
    const cleared = await update(id, { purchasePrice: null, currency: null }, ownerId).expect(200);
    expect(cleared.body.data).toMatchObject({ purchasePrice: null, currency: null });
    await update(id, { purchasePrice: '2' }, ownerId).expect(400);

    await update(id, {}, ownerId).expect(400);
    await update(id, { quantity: null }, ownerId).expect(400);
    await update(id, { tradeQuantity: 5 }, ownerId).expect(400);
    await update(id, { cardId: randomUUID() }, ownerId).expect(404);

    const moved = await update(id, { cardId: drakeId, printingConfirmed: true }, ownerId).expect(
      200,
    );
    expect(moved.body.data).toMatchObject({ cardId: drakeId, card: { name: 'Items test drake' } });
  });

  it('hides another player’s row and rejects an id that is not a UUID', async () => {
    const { id } = (await create({ cardId: boltId, quantity: 1 }, ownerId).expect(201)).body
      .data as ItemBody;
    await update(id, { quantity: 2 }, otherId).expect(404);
    await remove(id, otherId).expect(404);
    await update(randomUUID(), { quantity: 2 }, ownerId).expect(404);
    await update('not-a-uuid', { quantity: 2 }, ownerId).expect(400);
    await remove('not-a-uuid', ownerId).expect(400);
  });

  it('reads one of the player’s own rows and hides any other', async () => {
    const { id } = (await create({ cardId: boltId, quantity: 2 }, ownerId).expect(201)).body
      .data as ItemBody;
    const own = await getOne(id, ownerId).expect(200);
    expect(own.body.data).toMatchObject({ id, quantity: 2, card: { name: 'Items test bolt' } });
    // Someone else's row, a missing one and an archived one all look the same.
    // 别人的、不存在的、已归档的，看起来都一样。
    await getOne(id, otherId).expect(404);
    await getOne(randomUUID(), ownerId).expect(404);
    await remove(id, ownerId).expect(204);
    await getOne(id, ownerId).expect(404);
    await getOne('not-a-uuid', ownerId).expect(400);
    await getOne(id).expect(401);
  });

  it('refuses to turn a row into a printing the player already holds', async () => {
    await create({ cardId: boltId, quantity: 1, condition: 'NM' }, ownerId).expect(201);
    const { id } = (
      await create({ cardId: boltId, quantity: 1, condition: 'LP' }, ownerId).expect(201)
    ).body.data as ItemBody;
    await update(id, { condition: 'NM' }, ownerId).expect(409);
  });

  it('protects a card that an accepted trade has promised', async () => {
    const { id } = (
      await create({ cardId: boltId, quantity: 2, tradeQuantity: 2 }, ownerId).expect(201)
    ).body.data as ItemBody;
    await db.tradeRequest.create({
      data: {
        requesterId: otherId,
        ownerId,
        itemId: id,
        status: 'ACCEPTED',
        respondedAt: new Date(Date.now() + 1000),
      },
    });

    // Which card it is must not change, and the offer cannot drop below the promise.
    // 是哪张卡不能变，可交换数量也不能低于已经答应出去的数量。
    await update(id, { condition: 'LP' }, ownerId).expect(409);
    await update(id, { cardId: drakeId }, ownerId).expect(409);
    await update(id, { tradeQuantity: 0 }, ownerId).expect(409);
    await remove(id, ownerId).expect(409);

    // Anything that leaves the promise intact is still allowed.
    // 不影响承诺的修改照样可以。
    const kept = await update(id, { tradeQuantity: 1, inDeck: true }, ownerId).expect(200);
    expect(kept.body.data).toMatchObject({ tradeQuantity: 1, inDeck: true });
  });

  it.each([
    ['a missing row', () => randomUUID()],
    ['an archived row', () => ''],
  ])('archives a row, after which %s answers 404', async (_label, pick) => {
    const { id } = (await create({ cardId: boltId, quantity: 1 }, ownerId).expect(201)).body
      .data as ItemBody;
    await remove(id, ownerId).expect(204);

    const target = pick() || id;
    await remove(target, ownerId).expect(404);
    await update(target, { quantity: 2 }, ownerId).expect(404);

    const left = (await list(ownerId).expect(200)).body.data.items as ItemBody[];
    expect(left.map((item) => item.id)).not.toContain(id);

    // The partial unique index ignores archived rows, so the same printing can come back.
    // partial 唯一索引不管已归档的行，所以同一个印次可以再加回来，是新的一行。
    const back = await create({ cardId: boltId, quantity: 1 }, ownerId).expect(201);
    expect(back.body.data.id).not.toBe(id);
  });
});
