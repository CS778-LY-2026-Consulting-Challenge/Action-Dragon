import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { AUTH_COOKIE_NAME } from '@/modules/auth/auth.config';
import { hashPassword } from '@/modules/auth/passwords';
import { PrismaService } from '@/prisma/prisma.service';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

describe('/api/trades/requests', () => {
  const requesterId = randomUUID();
  const otherRequesterId = randomUUID();
  const ownerId = randomUUID();
  const requesterCollectionId = randomUUID();
  const collections = [requesterCollectionId];
  const cardId = randomUUID();
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;

  const post = (body: object, userId?: string) => {
    const call = request(app.getHttpServer()).post('/api/trades/requests');
    if (userId) call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId }));
    return call.send(body);
  };

  const list = (userId?: string, query: Record<string, string | number> = {}) => {
    const call = request(app.getHttpServer()).get('/api/trades/requests').query(query);
    if (userId) call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId }));
    return call;
  };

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
        data: [requesterId, otherRequesterId, ownerId].map((id) => ({
          id,
          displayName: 'Trade test',
          email: id + '@example.invalid',
          passwordHash: 'unused',
        })),
      }),
      db.collection.create({
        data: { id: requesterCollectionId, userId: requesterId, name: 'Trade test' },
      }),
      db.cardCatalog.create({
        data: {
          id: cardId,
          name: 'Trade test card',
          oracleId: randomUUID(),
          setCode: 'test',
          collectorNumber: '1',
        },
        select: { id: true },
      }),
    ]);
  });

  afterAll(async () => {
    try {
      if (db)
        await db.$transaction([
          db.tradeRequest.deleteMany({ where: { item: { collectionId: { in: collections } } } }),
          db.item.deleteMany({ where: { collectionId: { in: collections } } }),
          db.collection.deleteMany({ where: { id: { in: collections } } }),
          db.cardCatalog.deleteMany({ where: { id: cardId } }),
          db.user.deleteMany({ where: { id: { in: [requesterId, otherRequesterId, ownerId] } } }),
        ]);
    } finally {
      await app?.close();
    }
  });

  function item(tradeQuantity = 1, archivedAt: Date | null = null) {
    // Independent lots of the same printing must belong to distinct collections.
    const collectionId = randomUUID();
    collections.push(collectionId);
    return db.item.create({
      data: {
        collection: {
          create: { id: collectionId, userId: ownerId, name: 'Trade test ' + collectionId },
        },
        card: { connect: { id: cardId } },
        quantity: 1,
        tradeQuantity,
        archivedAt,
      },
    });
  }

  it('lists only participating trades, filters both directions and pages equal timestamps', async () => {
    const firstItem = await item();
    const secondItem = await db.item.create({
      data: { collectionId: requesterCollectionId, cardId, quantity: 1 },
    });
    const createdAt = new Date();
    const common = { status: 'DECLINED' as const, createdAt, respondedAt: createdAt };
    const outgoing = await db.tradeRequest.create({
      data: { ...common, requesterId, ownerId, itemId: firstItem.id },
    });
    const incoming = await db.tradeRequest.create({
      data: { ...common, requesterId: ownerId, ownerId: requesterId, itemId: secondItem.id },
    });
    // This row has the same status and timestamp but neither party is requesterId.
    await db.tradeRequest.create({
      data: { ...common, requesterId: otherRequesterId, ownerId, itemId: firstItem.id },
    });
    await db.tradeRequest.create({ data: { requesterId, ownerId, itemId: firstItem.id } });

    const filter = { status: 'DECLINED' };
    const sent = (await list(requesterId, { ...filter, direction: 'outgoing' }).expect(200)).body
      .data;
    const received = (await list(requesterId, { ...filter, direction: 'incoming' }).expect(200))
      .body.data;
    expect(sent.items).toHaveLength(1);
    expect(sent.items[0]).toMatchObject({
      id: outgoing.id,
      cardName: 'Trade test card',
      owner: { id: ownerId },
      requester: { id: requesterId },
    });
    expect(Object.keys(sent.items[0].requester).sort()).toEqual(['avatarUrl', 'displayName', 'id']);
    expect(received.items.map((t: { id: string }) => t.id)).toEqual([incoming.id]);
    const ids = [outgoing.id, incoming.id].sort().reverse();
    const first = (await list(requesterId, { ...filter, limit: 1 }).expect(200)).body.data;
    expect(first.items).toHaveLength(1);
    expect(first.items[0].id).toBe(ids[0]);
    expect(typeof first.nextCursor).toBe('string');
    const second = (
      await list(requesterId, { ...filter, limit: 1, cursor: first.nextCursor }).expect(200)
    ).body.data;
    expect(second.items).toHaveLength(1);
    expect(second.items[0].id).toBe(ids[1]);
    expect(second.nextCursor).toBeNull();
    const empty = await list(otherRequesterId, {
      ...filter,
      direction: 'incoming',
      cursor: first.nextCursor,
    }).expect(200);
    expect(empty.body.data).toEqual({ items: [], nextCursor: null });
  });

  it('rejects unauthenticated reads and invalid list parameters', async () => {
    await list().expect(401);
    await list('user-a').expect(401);
    await list(randomUUID()).expect(401);
    const invalidQueries: Record<string, string | number>[] = [
      { direction: 'other' },
      { status: 'UNKNOWN' },
      { limit: 101 },
      { limit: 0 },
      { cursor: 'invalid' },
      { ownerId },
    ];
    for (const query of invalidQueries) {
      await list(requesterId, query).expect(400);
    }
  });

  it('persists one pending request for two concurrent submissions', async () => {
    const itemId = (await item()).id;
    const results = await Promise.all([
      post({ itemId }, requesterId),
      post({ itemId }, requesterId),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const created = results.find((r) => r.status === 201)!.body.data;
    expect(created).toMatchObject({
      itemId,
      cardName: 'Trade test card',
      status: 'PENDING',
      quantity: 1,
      venue: null,
      requester: { id: requesterId },
      owner: { id: ownerId },
    });
    expect(Object.keys(created.owner).sort()).toEqual(['avatarUrl', 'displayName', 'id']);
    expect(await db.tradeRequest.count({ where: { itemId } })).toBe(1);
    await post({ itemId }, otherRequesterId).expect(201);
  });

  it('requires a database user and accepts only an item UUID', async () => {
    const itemId = randomUUID();
    await post({ itemId }).expect(401);
    await post({ itemId }, 'user-a').expect(401);
    await post({ itemId }, randomUUID()).expect(401);
    await post({}, requesterId).expect(400);
    await post({ itemId: 'invalid' }, requesterId).expect(400);
    await post({ itemId, ownerId }, requesterId).expect(400);
  });

  it('shows details only to the two participants', async () => {
    const itemId = (await item()).id;
    const { body } = await post({ itemId }, requesterId).expect(201);
    const detail = (id: string, userId?: string) => {
      const call = request(app.getHttpServer()).get('/api/trades/requests/' + id);
      if (userId) call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId }));
      return call;
    };
    const { id } = body.data;
    for (const participant of [ownerId, requesterId]) {
      const result = await detail(id, participant).expect(200);
      expect(result.body.data).toEqual(body.data);
    }
    const hidden = await detail(id, otherRequesterId).expect(404);
    const missing = await detail(randomUUID(), ownerId).expect(404);
    expect(hidden.body.message).toEqual(missing.body.message);
    await detail('invalid', ownerId).expect(400);
    await detail(id).expect(401);
    await detail(id, 'user-a').expect(401);
    await detail(id, randomUUID()).expect(401);
  });

  it('rejects self requests, missing or archived items and unavailable copies', async () => {
    const { id: itemId, collectionId } = await item();
    await post({ itemId }, ownerId).expect(400);
    await post({ itemId: randomUUID() }, requesterId).expect(404);
    await post({ itemId: (await item(1, new Date())).id }, requesterId).expect(404);
    await post({ itemId: (await item(0)).id }, requesterId).expect(409);
    await db.tradeRequest.create({
      data: {
        requesterId: otherRequesterId,
        ownerId,
        itemId,
        status: 'ACCEPTED',
        respondedAt: new Date(Date.now() + 1000),
      },
    });
    await post({ itemId }, requesterId).expect(409);
    await db.collection.update({ where: { id: collectionId }, data: { archivedAt: new Date() } });
    try {
      await post({ itemId }, requesterId).expect(404);
    } finally {
      await db.collection.update({ where: { id: collectionId }, data: { archivedAt: null } });
    }
  });

  const pending = async (itemId: string, actor = requesterId): Promise<string> =>
    (await post({ itemId }, actor).expect(201)).body.data.id;

  function patch(id: string, status: string, actor?: string) {
    const call = request(app.getHttpServer()).patch('/api/trades/requests/' + id);
    if (actor) call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: actor }));
    return call.send({ status });
  }

  it.each(['ACCEPTED', 'DECLINED', 'CANCELLED'])('restricts and records %s', async (status) => {
    const id = await pending((await item()).id);
    const cancelling = status === 'CANCELLED';
    const actor = cancelling ? requesterId : ownerId;
    await patch(id, status, cancelling ? ownerId : requesterId).expect(403);
    await patch(id, status, otherRequesterId).expect(404);
    const response = await patch(id, status, actor).expect(200);
    expect(response.body.data).toMatchObject({
      id,
      status,
      respondedAt: cancelling ? null : expect.any(String),
    });
    await patch(id, 'ACCEPTED', ownerId).expect(409);
    await patch(id, 'CANCELLED', requesterId).expect(409);
    expect((await db.tradeRequest.findUniqueOrThrow({ where: { id } })).status).toBe(status);
  });

  it('rejects unauthenticated and invalid updates and protects completed trades', async () => {
    const id = await pending((await item()).id);
    await patch(id, 'ACCEPTED').expect(401);
    await patch(id, 'COMPLETED', ownerId).expect(400);
    const now = new Date();
    await db.tradeRequest.update({
      where: { id },
      data: { status: 'COMPLETED', respondedAt: now, completedAt: now },
    });
    await patch(id, 'DECLINED', ownerId).expect(409);
    await patch(id, 'CANCELLED', requesterId).expect(409);
  });

  it('rechecks reduced stock and archived items on acceptance', async () => {
    const { id } = await item();
    const trade = await pending(id);
    await db.item.update({ where: { id }, data: { tradeQuantity: 0 } });
    await patch(trade, 'ACCEPTED', ownerId).expect(409);
    await db.item.update({ where: { id }, data: { archivedAt: new Date() } });
    await patch(trade, 'ACCEPTED', ownerId).expect(404);
    await patch(trade, 'CANCELLED', requesterId).expect(200);
  });

  it('allows only one acceptance for the last copy', async () => {
    const { id } = await item();
    const trades = [await pending(id), await pending(id, otherRequesterId)];
    const outcomes = await Promise.all(trades.map((t) => patch(t, 'ACCEPTED', ownerId)));
    expect(outcomes.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('cannot overwrite a concurrent cancellation or acceptance', async () => {
    const id = await pending((await item()).id);
    const outcomes = await Promise.all([
      patch(id, 'CANCELLED', requesterId),
      patch(id, 'ACCEPTED', ownerId),
    ]);
    expect(outcomes.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('keeps both signed-in accounts in sync after each decision', async () => {
    const login = async (id: string) => {
      const password = randomUUID();
      await db.user.update({
        where: { id },
        data: { passwordHash: await hashPassword(password) },
        select: { id: true },
      });
      const session = request.agent(app.getHttpServer());
      await session
        .post('/api/auth/login')
        .send({ email: id + '@example.invalid', password })
        .expect(200);
      return session;
    };
    const sender = await login(requesterId);
    const owner = await login(ownerId);
    const base = '/api/trades/requests';
    for (const status of ['ACCEPTED', 'DECLINED', 'CANCELLED']) {
      const itemId = (await item()).id;
      const { id } = (await sender.post(base).send({ itemId }).expect(201)).body.data;
      const path = base + '/' + id;
      const incoming = await owner.get(base).query({ direction: 'incoming' }).expect(200);
      expect(incoming.body.data.items).toContainEqual(
        expect.objectContaining({ id, status: 'PENDING' }),
      );
      const actor = status === 'CANCELLED' ? sender : owner;
      await actor.patch(path).send({ status }).expect(200);
      for (const [session, direction] of [
        [sender, 'outgoing'],
        [owner, 'incoming'],
      ] as const) {
        const list = await session.get(base).query({ direction }).expect(200);
        expect(list.body.data.items).toContainEqual(expect.objectContaining({ id, status }));
        expect((await session.get(path).expect(200)).body.data).toMatchObject({ id, status });
      }
    }
  }, 15000);

  it('matches only opted-in nearby inventory on the caller’s wishlist', async () => {
    const areaId = randomUUID(),
      far = randomUUID(),
      wish = randomUUID(),
      printing = randomUUID();
    const { oracleId } = await db.cardCatalog.findUniqueOrThrow({
      where: { id: cardId },
      select: { oracleId: true },
    });
    const matches = (query: Record<string, string | number> = {}) =>
      request(app.getHttpServer())
        .get('/api/trades/matches')
        .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: requesterId }))
        .query(query);
    const page = async (query: Record<string, string | number> = {}) =>
      (await matches(query).expect(200)).body.data;
    const counts = (query: Record<string, string | number> = {}) =>
      request(app.getHttpServer())
        .get('/api/trades/matches/counts')
        .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: requesterId }))
        .query(query);
    const countsOf = async (query: Record<string, string | number> = {}) =>
      (await counts(query).expect(200)).body.data.counts;
    // Each badge must equal the length of the list it opens.
    const expectCountsMatchList = async (query: Record<string, string | number> = {}) => {
      const expected: Record<string, number> = {};
      for (const id of [wish, printing]) {
        const { items } = await page({ ...query, wishlistItemId: id });
        if (items.length) expected[id] = items.length;
      }
      expect(await countsOf(query)).toEqual(expected);
      return expected;
    };
    const enable = (id: string, area: string) =>
      db.user.update({
        where: { id },
        data: { locationOptIn: true, areaId: area },
        select: { id: true },
      });
    await request(app.getHttpServer()).get('/api/trades/matches').expect(401);
    await matches().expect(403);
    await matches({ radiusKm: 101 }).expect(400);
    await matches({ cursor: 'invalid' }).expect(400);
    await request(app.getHttpServer()).get('/api/trades/matches/counts').expect(401);
    await counts().expect(403);
    await counts({ radiusKm: 0 }).expect(400);
    await counts({ limit: 5 }).expect(400);
    try {
      await db.area.createMany({
        data: [areaId, far].map((id, n) => ({
          id,
          name: id,
          city: 'Test',
          latitude: 0,
          longitude: n * 0.5,
        })),
      });
      await enable(requesterId, areaId);
      const first = await item(),
        second = await item(),
        archived = await item(1, new Date());
      await db.wishlistItem.createMany({
        data: [
          { id: wish, oracleId, userId: requesterId },
          { id: printing, oracleId, userId: requesterId, cardId },
        ],
      });
      expect((await page()).items).toEqual([]);
      expect(
        await counts()
          .expect(200)
          .then((r) => r.body.data),
      ).toEqual({
        radiusKm: 25,
        counts: {},
      });
      await enable(ownerId, far);
      expect((await page()).items).toEqual([]);
      expect(await countsOf()).toEqual({});
      expect((await page({ radiusKm: 80 })).items.length).toBeGreaterThan(0);
      const far80 = await expectCountsMatchList({ radiusKm: 80 });
      expect(far80[wish]).toBeGreaterThan(0);
      await enable(ownerId, areaId);
      const near = await expectCountsMatchList();
      expect(near).toEqual(far80);
      expect((await page({ wishlistItemId: randomUUID() })).items).toEqual([]);
      const all = (await page()).items;
      const ids = all.map((m: { itemId: string }) => m.itemId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(expect.arrayContaining([first.id, second.id]));
      expect(ids).not.toContain(archived.id);
      expect(all.find((match: { itemId: string }) => match.itemId === second.id)).toEqual({
        activeRequestId: null,
        itemId: expect.any(String),
        cardId,
        cardName: 'Trade test card',
        tradeQuantity: 1,
        areaName: areaId,
        distanceBand: '0–5 km',
        owner: { id: ownerId, displayName: 'Trade test', avatarUrl: null },
      });
      const one = await page({ limit: 1, wishlistItemId: printing });
      expect(one.items).toEqual(all.slice(0, 1));
      expect((await page({ cursor: one.nextCursor })).items).toEqual(all.slice(1));
      // Another requester's active request must never supply this user's detail link.
      await pending(second.id, otherRequesterId);
      const activeId = async () =>
        (await page()).items.find((m: { itemId: string }) => m.itemId === second.id)
          .activeRequestId;
      expect(await activeId()).toBeNull();
      for (const status of ['DECLINED', 'CANCELLED'] as const) {
        const id = await pending(second.id);
        expect(await activeId()).toBe(id);
        await patch(id, status, status === 'CANCELLED' ? requesterId : ownerId).expect(200);
        expect(await activeId()).toBeNull();
      }
      await db.item.update({ where: { id: second.id }, data: { quantity: 2, tradeQuantity: 2 } });
      const accepted = await pending(second.id);
      await patch(accepted, 'ACCEPTED', ownerId).expect(200);
      expect(await activeId()).toBe(accepted);
      await patch(await pending(first.id), 'ACCEPTED', ownerId).expect(200);
      expect((await page()).items).not.toContainEqual(
        expect.objectContaining({ itemId: first.id }),
      );
      // first's only copy is now promised, so both wishlist rows lose that match.
      expect(await expectCountsMatchList()).toEqual({
        [wish]: near[wish] - 1,
        [printing]: near[printing] - 1,
      });
      await db.user.updateMany({ where: { id: ownerId }, data: { locationOptIn: false } });
      expect((await page()).items).toEqual([]);
      expect(await countsOf()).toEqual({});
    } finally {
      await db.$transaction([
        db.wishlistItem.deleteMany({ where: { id: { in: [wish, printing] } } }),
        db.user.updateMany({
          where: { id: { in: [ownerId, requesterId] } },
          data: { locationOptIn: false, areaId: null },
        }),
        db.area.deleteMany({ where: { id: { in: [areaId, far] } } }),
      ]);
    }
  });
});
