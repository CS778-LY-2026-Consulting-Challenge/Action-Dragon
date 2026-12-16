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
import { lockPlayerPair } from '@/modules/trades/player-safety';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

describe('/api/trades/requests', () => {
  const requesterId = randomUUID();
  const otherRequesterId = randomUUID();
  const ownerId = randomUUID();
  const requesterCollectionId = randomUUID();
  const collections: string[] = [requesterCollectionId];
  const cardId = randomUUID();
  const replacementCardId = randomUUID();
  const venueAreaId = randomUUID();
  const venues = [randomUUID(), randomUUID(), randomUUID()];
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

  const detail = (id: string, userId?: string) => {
    const call = request(app.getHttpServer()).get('/api/trades/requests/' + id);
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
      db.area.create({
        data: {
          id: venueAreaId,
          name: 'Trade venues',
          city: venueAreaId,
          latitude: 0,
          longitude: 0,
        },
      }),
      db.venue.createMany({
        data: venues.map((id, i) => ({
          id,
          name: 'Library ' + i,
          address: 'Public square ' + i,
          areaId: venueAreaId,
          isActive: i < 2,
        })),
      }),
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
          id: replacementCardId,
          name: 'Replacement',
          oracleId: randomUUID(),
          setCode: 'test',
          collectorNumber: '2',
        },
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
          db.message.deleteMany({ where: { senderId: { in: [ownerId, requesterId] } } }),
          db.tradeRequest.deleteMany({ where: { item: { collectionId: { in: collections } } } }),
          db.venue.deleteMany({ where: { areaId: venueAreaId } }),
          db.area.deleteMany({ where: { id: venueAreaId } }),
          db.item.deleteMany({ where: { collectionId: { in: collections } } }),
          db.collection.deleteMany({ where: { id: { in: collections } } }),
          db.cardCatalog.deleteMany({ where: { id: { in: [cardId, replacementCardId] } } }),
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
    const { id } = body.data;
    for (const participant of [ownerId, requesterId]) {
      const result = await detail(id, participant).expect(200);
      expect(result.body.data).toEqual({
        ...body.data,
        canCancel: participant === requesterId,
        safety: { blockedByYou: false, contactBlocked: false },
      });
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
    expect(
      await db.notification.findMany({
        where: { tradeRequestId: id, type: { not: 'TRADE_REQUESTED' } },
        select: { type: true, recipientId: true },
      }),
    ).toEqual([{ type: 'TRADE_' + status, recipientId: cancelling ? ownerId : requesterId }]);
    expect(response.body.data).toMatchObject({
      id,
      status,
      respondedAt: cancelling ? null : expect.any(String),
    });
    await patch(id, 'ACCEPTED', ownerId).expect(409);
    if (status !== 'ACCEPTED') await patch(id, 'CANCELLED', requesterId).expect(409);
    expect((await db.tradeRequest.findUniqueOrThrow({ where: { id } })).status).toBe(status);
  });

  it('rejects unauthenticated and invalid updates and protects completed trades', async () => {
    const id = await pending((await item()).id);
    await patch(id, 'ACCEPTED').expect(401);
    await patch(id, 'UNKNOWN', ownerId).expect(400);
    await patch(id, 'COMPLETED', ownerId).expect(409);
    const now = new Date();
    await db.tradeRequest.update({
      where: { id },
      data: { status: 'COMPLETED', respondedAt: now, completedAt: now },
    });
    await patch(id, 'DECLINED', ownerId).expect(409);
    await patch(id, 'CANCELLED', requesterId).expect(409);
  });

  it('pages public active venues and filters by area', async () => {
    const get = (query: object) => request(app.getHttpServer()).get('/api/venues').query(query);
    const [first, second] = venues.slice(0, 2).sort();
    const query = { areaId: venueAreaId, limit: 1 };
    const page = (await get(query).expect(200)).body.data;
    expect(page.items.map((v: { id: string }) => v.id)).toEqual([first]);
    expect(page.nextCursor).toBe(first);
    const last = (await get({ ...query, cursor: first }).expect(200)).body.data;
    expect(last).toMatchObject({ items: [{ id: second, areaId: venueAreaId }], nextCursor: null });
    expect((await get({ areaId: randomUUID() }).expect(200)).body.data.items).toEqual([]);
    await get({ limit: 101 }).expect(400);
    await get({ cursor: 'invalid' }).expect(400);
  });

  it('lets either participant select an active venue until receipt confirmation begins', async () => {
    const id = await pending((await item()).id);
    const path = '/api/trades/requests/' + id;
    const change = (body: object, user = requesterId) =>
      request(app.getHttpServer())
        .patch(path)
        .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: user }))
        .send(body);
    const venue = { venueId: venues[0] };
    await change(venue).expect(409);
    await patch(id, 'ACCEPTED', ownerId).expect(200);
    for (const body of [
      {},
      { venueId: null },
      { venueId: 'invalid' },
      { ...venue, status: 'CANCELLED' },
    ])
      await change(body).expect(400);
    await change(venue, otherRequesterId).expect(404);
    await change({ venueId: venues[2] }).expect(404);
    await change({ venueId: randomUUID() }).expect(404);
    expect((await change(venue).expect(200)).body.data).toMatchObject({
      status: 'ACCEPTED',
      canSelectVenue: true,
      venue: { id: venues[0], address: 'Public square 0' },
    });
    await change({ venueId: venues[1] }, ownerId).expect(200);
    const firstReceipt = await patch(id, 'COMPLETED', requesterId).expect(200);
    expect(firstReceipt.body.data).toMatchObject({
      canSelectVenue: false,
      venue: { id: venues[1] },
    });
    await change(venue, ownerId).expect(409);
    await patch(id, 'COMPLETED', ownerId).expect(200);
    await change(venue).expect(409);
    expect(
      (
        await request(app.getHttpServer())
          .get(path)
          .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: requesterId }))
          .expect(200)
      ).body.data,
    ).toMatchObject({ status: 'COMPLETED', canSelectVenue: false, venue: { id: venues[1] } });
  });

  it('reflects stock changes and collection archiving on an existing request', async () => {
    const { id, collectionId } = await item();
    const trade = await pending(id);
    await db.item.update({ where: { id }, data: { tradeQuantity: 0 } });
    expect((await detail(trade, requesterId).expect(200)).body.data.itemUnavailable).toBe(true);
    await patch(trade, 'ACCEPTED', ownerId).expect(409);
    await db.item.update({ where: { id }, data: { tradeQuantity: 1 } });
    expect((await detail(trade, requesterId).expect(200)).body.data.itemUnavailable).toBe(false);
    await db.collection.update({ where: { id: collectionId }, data: { archivedAt: new Date() } });
    expect((await detail(trade, requesterId).expect(200)).body.data.itemUnavailable).toBe(true);
    await patch(trade, 'ACCEPTED', ownerId).expect(409);
    await patch(trade, 'CANCELLED', requesterId).expect(200);
  });

  it.each([
    [1, 'The requested card is no longer available'],
    [2, 'No copies available to trade'],
  ] as const)(
    'keeps pending requests visible after the last offered copy leaves a lot of %i',
    async (stock, message) => {
      const { id: itemId } = await item();
      await db.item.update({ where: { id: itemId }, data: { quantity: stock } });
      const winner = await pending(itemId);
      const remaining = await pending(itemId, otherRequesterId);
      const unrelated = await pending((await item()).id, otherRequesterId);
      await patch(winner, 'ACCEPTED', ownerId).expect(200);
      await patch(winner, 'COMPLETED', ownerId).expect(200);
      expect((await detail(remaining, ownerId).expect(200)).body.data.itemUnavailable).toBe(true);
      const completed = await patch(winner, 'COMPLETED', requesterId).expect(200);
      expect(completed.body.data).toMatchObject({ status: 'COMPLETED', itemUnavailable: false });

      const unavailable = { id: remaining, status: 'PENDING', itemUnavailable: true };
      for (const [actor, direction] of [
        [ownerId, 'incoming'],
        [otherRequesterId, 'outgoing'],
      ] as const) {
        expect((await detail(remaining, actor).expect(200)).body.data).toMatchObject(unavailable);
        const page = await list(actor, { direction, status: 'PENDING' }).expect(200);
        expect(page.body.data.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining(unavailable),
            expect.objectContaining({ id: unrelated, itemUnavailable: false }),
          ]),
        );
      }
      await patch(remaining, 'ACCEPTED', requesterId).expect(404);
      await patch(remaining, 'ACCEPTED', otherRequesterId).expect(403);
      const rejected = await patch(remaining, 'ACCEPTED', ownerId).expect(409);
      expect(rejected.body.message).toBe(message);
      expect((await detail(remaining, ownerId).expect(200)).body.data).toMatchObject(unavailable);
      await patch(remaining, 'DECLINED', ownerId).expect(200);
      await patch(unrelated, 'ACCEPTED', ownerId).expect(200);
    },
  );

  it('pins the requested printing through acceptance, settlement and later inventory edits', async () => {
    const source = await item();
    const edit = (changes: object) =>
      request(app.getHttpServer())
        .patch('/api/items/' + source.id)
        .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: ownerId }))
        .send(changes)
        .expect(200);
    await edit({ quantity: 2 });
    const id = await pending(source.id);
    const detail = () =>
      request(app.getHttpServer())
        .get('/api/trades/requests/' + id)
        .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: requesterId }))
        .expect(200);
    await edit({ cardId: replacementCardId });
    await patch(id, 'ACCEPTED', ownerId).expect(409);
    expect((await detail()).body.data).toMatchObject({
      cardName: 'Trade test card',
      status: 'PENDING',
      itemUnavailable: true,
    });

    await edit({ cardId });
    expect((await detail()).body.data.itemUnavailable).toBe(false);
    await patch(id, 'ACCEPTED', ownerId).expect(200);
    await patch(id, 'COMPLETED', ownerId).expect(200);
    // Simulate a stock correction outside the normal item API after the first confirmation.
    await db.item.update({ where: { id: source.id }, data: { language: 'ja' } });
    await patch(id, 'COMPLETED', requesterId).expect(409);
    expect((await detail()).body.data).toMatchObject({
      status: 'ACCEPTED',
      viewerCompletedAt: null,
    });
    await db.item.update({ where: { id: source.id }, data: { language: null } });
    await patch(id, 'COMPLETED', requesterId).expect(200);

    await edit({ cardId: replacementCardId });
    const history = { id, cardName: 'Trade test card', status: 'COMPLETED' };
    expect((await detail()).body.data).toMatchObject(history);
    expect(
      (await list(ownerId, { direction: 'incoming' }).expect(200)).body.data.items,
    ).toContainEqual(expect.objectContaining(history));
  });

  it.each([{ finish: 'FOIL' }, { condition: 'LP' }, { language: 'fr' }] as const)(
    'rejects a changed copy at acceptance (%j)',
    async (change) => {
      const source = await item();
      const id = await pending(source.id);
      await db.item.update({ where: { id: source.id }, data: change });
      expect((await detail(id, ownerId).expect(200)).body.data.itemUnavailable).toBe(true);
      expect(
        (await list(requesterId, { direction: 'outgoing' }).expect(200)).body.data.items,
      ).toContainEqual(expect.objectContaining({ id, itemUnavailable: true }));
      await patch(id, 'ACCEPTED', ownerId).expect(409);
      await patch(id, 'CANCELLED', requesterId).expect(200);
    },
  );

  it('allows only one acceptance for the last copy', async () => {
    const { id } = await item();
    const trades = [await pending(id), await pending(id, otherRequesterId)];
    const outcomes = await Promise.all(trades.map((t) => patch(t, 'ACCEPTED', ownerId)));
    expect(outcomes.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = outcomes.findIndex((r) => r.status === 200);
    const remaining = trades[1 - winner];
    expect((await detail(remaining, ownerId).expect(200)).body.data.itemUnavailable).toBe(true);
    await patch(trades[winner], 'CANCELLED', ownerId).expect(200);
    expect((await detail(remaining, ownerId).expect(200)).body.data.itemUnavailable).toBe(false);
    await patch(remaining, 'ACCEPTED', ownerId).expect(200);
  });

  it('keeps cancellation final when acceptance races with it', async () => {
    const id = await pending((await item()).id);
    const outcomes = await Promise.all([
      patch(id, 'CANCELLED', requesterId),
      patch(id, 'ACCEPTED', ownerId),
    ]);
    expect(outcomes[0].status).toBe(200);
    expect([200, 409]).toContain(outcomes[1].status);
    expect((await db.tradeRequest.findUniqueOrThrow({ where: { id } })).status).toBe('CANCELLED');
  });

  it.each(['owner', 'requester'])(
    'records %s confirmation independently and transfers one copy only after both confirm',
    async (firstRole) => {
      const itemId = (await item()).id;
      const id = await pending(itemId);
      const [first, second] =
        firstRole === 'owner' ? [ownerId, requesterId] : [requesterId, ownerId];
      const requesterStock = () =>
        db.item.findMany({
          where: { collection: { userId: requesterId } },
          orderBy: { id: 'asc' },
          select: { id: true, quantity: true, tradeQuantity: true },
        });
      const originalStock = await requesterStock();
      const openTrades = async (actor: string) =>
        (
          await request(app.getHttpServer())
            .get('/api/dashboard/summary')
            .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: actor }))
            .expect(200)
        ).body.data.openRequests as number;
      const actors = [first, second];
      const openBeforeReceipt = await Promise.all(actors.map(openTrades));
      const accepted = (await patch(id, 'ACCEPTED', ownerId).expect(200)).body.data;
      expect(accepted.awaitingYourReceipt).toBe(false);
      await patch(id, 'COMPLETED', otherRequesterId).expect(404);
      const confirmed = (await patch(id, 'COMPLETED', first).expect(200)).body.data;
      expect(confirmed).toMatchObject({
        status: 'ACCEPTED',
        viewerStatus: 'COMPLETED',
        viewerCompletedAt: expect.any(String),
        completedAt: null,
      });
      expect((await patch(id, 'COMPLETED', first).expect(200)).body.data).toEqual(confirmed);
      expect(await Promise.all(actors.map(openTrades))).toEqual(openBeforeReceipt);
      for (const actor of [first, second]) {
        const detail = await request(app.getHttpServer())
          .get('/api/trades/requests/' + id)
          .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: actor }))
          .expect(200);
        const expected = {
          id,
          status: 'ACCEPTED',
          viewerStatus: actor === first ? 'COMPLETED' : 'ACCEPTED',
          awaitingYourReceipt: actor === second,
          canCancel: false,
          viewerCompletedAt: actor === first ? confirmed.viewerCompletedAt : null,
        };
        expect(detail.body.data).toMatchObject(expected);
        expect(
          (await list(actor, { status: 'ACCEPTED' }).expect(200)).body.data.items,
        ).toContainEqual(expect.objectContaining(expected));
      }
      await patch(id, 'CANCELLED', second).expect(409);
      const sendMessage = () =>
        request(app.getHttpServer())
          .post('/api/trades/requests/' + id + '/messages')
          .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: second }))
          .send({ content: 'See you at the library' });
      await sendMessage().expect(201);
      await post({ itemId }, otherRequesterId).expect(409);
      expect(await requesterStock()).toEqual(originalStock);
      expect(await db.item.findUniqueOrThrow({ where: { id: itemId } })).toMatchObject({
        quantity: 1,
        tradeQuantity: 1,
        archivedAt: null,
      });
      const finished = (await patch(id, 'COMPLETED', second).expect(200)).body.data;
      await sendMessage().expect(409);
      expect(finished).toMatchObject({
        status: 'COMPLETED',
        awaitingYourReceipt: false,
        completedAt: expect.any(String),
      });
      expect((await patch(id, 'COMPLETED', second).expect(200)).body.data).toEqual(finished);
      expect(await Promise.all(actors.map(openTrades))).toEqual(
        openBeforeReceipt.map((n) => n - 1),
      );
      expect((await patch(id, 'COMPLETED', first).expect(200)).body.data.viewerCompletedAt).toBe(
        confirmed.viewerCompletedAt,
      );
      expect(await db.item.findUniqueOrThrow({ where: { id: itemId } })).toMatchObject({
        archivedAt: expect.any(Date),
        tradeQuantity: 0,
      });
      const total = (rows: { quantity: number }[]) =>
        rows.reduce((sum, row) => sum + row.quantity, 0);
      expect(total(await requesterStock())).toBe(total(originalStock) + 1);
      await post({ itemId }, otherRequesterId).expect(404);
    },
  );

  it('keeps both confirmations under simultaneous requests', async () => {
    const source = await item();
    await db.item.update({
      where: { id: source.id },
      data: { quantity: 3, tradeQuantity: 2, language: 'fr', printingConfirmed: true },
    });
    const id = await pending(source.id, otherRequesterId);
    await patch(id, 'ACCEPTED', ownerId).expect(200);
    await Promise.all(
      [ownerId, otherRequesterId].map((actor) => patch(id, 'COMPLETED', actor).expect(200)),
    );
    const receiving = await db.collection.findFirstOrThrow({ where: { userId: otherRequesterId } });
    collections.push(receiving.id);
    expect(await db.item.findMany({ where: { collectionId: receiving.id } })).toEqual([
      expect.objectContaining({
        cardId,
        quantity: 1,
        tradeQuantity: 0,
        language: 'fr',
        printingConfirmed: true,
      }),
    ]);
    expect(await db.item.findUniqueOrThrow({ where: { id: source.id } })).toMatchObject({
      quantity: 2,
      tradeQuantity: 1,
      archivedAt: null,
    });
    expect(await db.tradeRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'COMPLETED',
      ownerCompletedAt: expect.any(Date),
      requesterCompletedAt: expect.any(Date),
    });
  });

  it('rolls back the last confirmation if the receiving lot is full and settles on retry', async () => {
    const { id: itemId } = await item();
    await db.item.update({ where: { id: itemId }, data: { language: 'de' } });
    const lot = await db.item.create({
      data: {
        collectionId: requesterCollectionId,
        cardId,
        language: 'de',
        quantity: 9999,
        tradeQuantity: 2,
      },
    });
    const id = await pending(itemId);
    await patch(id, 'ACCEPTED', ownerId).expect(200);
    await patch(id, 'COMPLETED', ownerId).expect(200);
    await patch(id, 'COMPLETED', requesterId).expect(409);
    expect(await db.tradeRequest.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'ACCEPTED',
      requesterCompletedAt: null,
      completedAt: null,
    });
    expect(await db.item.findUniqueOrThrow({ where: { id: itemId } })).toMatchObject({
      quantity: 1,
      tradeQuantity: 1,
      archivedAt: null,
    });
    await db.item.update({ where: { id: lot.id }, data: { quantity: 9998 } });
    await patch(id, 'COMPLETED', requesterId).expect(200);
    expect(await db.item.findUniqueOrThrow({ where: { id: lot.id } })).toMatchObject({
      quantity: 9999,
      tradeQuantity: 2,
    });
  });

  it.each(['owner', 'requester'])(
    'allows the %s to cancel an accepted trade before confirmation',
    async (role) => {
      const itemId = (await item()).id;
      const id = await pending(itemId);
      expect((await patch(id, 'ACCEPTED', ownerId).expect(200)).body.data.canCancel).toBe(true);
      await patch(id, 'CANCELLED', otherRequesterId).expect(404);
      const cancelled = (
        await patch(id, 'CANCELLED', role === 'owner' ? ownerId : requesterId).expect(200)
      ).body.data;
      expect(cancelled).toMatchObject({
        status: 'CANCELLED',
        canCancel: false,
        respondedAt: expect.any(String),
        completedAt: null,
      });
      await patch(id, 'COMPLETED', requesterId).expect(409);
      await post({ itemId }, otherRequesterId).expect(201);
      expect(await db.item.findUniqueOrThrow({ where: { id: itemId } })).toMatchObject({
        quantity: 1,
        tradeQuantity: 1,
      });
    },
  );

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
        priceObservedAt: null,
        unitPriceUsd: null,
        reviewKey: expect.stringMatching(/^[0-9a-f]{64}$/),
        setCode: 'test',
        setName: null,
        collectorNumber: '1',
        finish: 'UNKNOWN',
        condition: 'UNKNOWN',
        language: null,
        printingConfirmed: false,
        itemId: expect.any(String),
        cardId,
        cardName: 'Trade test card',
        tradeQuantity: 1,
        areaName: areaId,
        distanceBand: 'under 500 m',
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
  it('validates basket quantities, ownership and duplicate lots before creating a request', async () => {
    const first = await item();
    const mine = await db.item.create({
      data: {
        collectionId: requesterCollectionId,
        cardId,
        quantity: 1,
        tradeQuantity: 1,
        language: 'ko',
      },
    });
    const line = { itemId: first.id, quantity: 1 };
    for (const body of [
      { items: [] },
      { itemId: first.id, items: [line] },
      { items: [line, line] },
      { items: [{ ...line, quantity: 0 }] },
      { items: [{ ...line, quantity: 1.5 }] },
      { items: [line, { itemId: mine.id, quantity: 1 }] },
    ])
      await post(body, otherRequesterId).expect(400);
    await post({ items: [{ ...line, quantity: 2 }] }, requesterId).expect(409);
    expect(await db.tradeLine.count({ where: { itemId: first.id } })).toBe(0);
  });

  it('rejects a request queued behind a concurrent player block', async () => {
    const lot = await item();
    const pair = { blockerId: ownerId, blockedId: requesterId };
    let response: Promise<number> | undefined;
    try {
      await db.$transaction(async (tx) => {
        await lockPlayerPair(tx, ownerId, requesterId);
        await tx.playerBlock.create({ data: pair });
        const [{ pid }] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
        response = post({ itemId: lot.id }, requesterId).then((result) => result.status);
        for (let i = 0; i < 100; i++) {
          const [{ waiting }] = await tx.$queryRaw<{ waiting: boolean }[]>`
            SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted
              AND ${pid}::integer=ANY(pg_blocking_pids(pid))) AS waiting
          `;
          if (waiting) return;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw new Error('Expected the request to wait for the block transaction');
      });
      expect(await response).toBe(409);
      expect(await db.tradeRequest.count({ where: { itemId: lot.id } })).toBe(0);
    } finally {
      await response;
      await db.playerBlock.deleteMany({ where: pair });
    }
  });

  it('serializes overlapping requests that list the same lots in opposite orders', async () => {
    const lots = await Promise.all([item(), item()]);
    const items = lots.map((lot) => ({ itemId: lot.id, quantity: 1 }));
    const reversed = [...items].reverse();
    const attempts = await Promise.all(
      [items, reversed].map((lines) => post({ items: lines }, requesterId)),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
    const a = attempts.find((r) => r.status === 201)!.body.data.id;
    const b = (await post({ items: reversed }, otherRequesterId).expect(201)).body.data.id;
    const decisions = await Promise.all([a, b].map((id) => patch(id, 'ACCEPTED', ownerId)));
    expect(decisions.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = decisions[0].status === 200 ? a : b;
    const loser = winner === a ? b : a;
    await patch(winner, 'CANCELLED', ownerId).expect(200);
    await patch(loser, 'ACCEPTED', ownerId).expect(200);
  });

  it('reserves all requested copies and settles a multi-card trade atomically on retry', async () => {
    const lots = (await Promise.all([item(), item()])).sort((a, b) => a.id.localeCompare(b.id));
    const [first, second] = lots;
    await db.item.update({
      where: { id: first.id },
      data: { language: 'it', quantity: 3, tradeQuantity: 3 },
    });
    await db.item.update({
      where: { id: second.id },
      data: { cardId: replacementCardId, quantity: 2, tradeQuantity: 2 },
    });
    const items = [
      { itemId: first.id, quantity: 2 },
      { itemId: second.id, quantity: 2 },
    ];
    const { id, items: saved } = (await post({ items }, requesterId).expect(201)).body.data;
    expect(saved).toMatchObject(items);
    const events = (tradeRequestId: string) =>
      db.notification.findMany({
        where: { tradeRequestId },
        select: { type: true, recipientId: true },
      });
    expect(await events(id)).toEqual([{ type: 'TRADE_REQUESTED', recipientId: ownerId }]);
    await post({ itemId: second.id }, requesterId).expect(409);
    const competing = await pending(second.id, otherRequesterId);
    await patch(id, 'ACCEPTED', ownerId).expect(200);
    await patch(competing, 'ACCEPTED', ownerId).expect(409);
    expect((await detail(competing, ownerId)).body.data.itemUnavailable).toBe(true);
    await patch(id, 'COMPLETED', ownerId).expect(200);
    expect(await events(competing)).toHaveLength(1);
    expect(await events(id)).toHaveLength(2);
    // The second lot cannot fit. Even the first lot must stay with its owner.
    const full = await db.item.create({
      data: { collectionId: requesterCollectionId, cardId: replacementCardId, quantity: 9998 },
    });
    await patch(id, 'COMPLETED', requesterId).expect(409);
    expect(await db.item.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({
      quantity: 3,
      tradeQuantity: 3,
    });
    expect(
      await db.item.count({
        where: { collectionId: requesterCollectionId, cardId, language: 'it' },
      }),
    ).toBe(0);
    expect(await events(id)).toHaveLength(2);
    await db.item.update({ where: { id: full.id }, data: { quantity: 9997 } });
    await patch(id, 'COMPLETED', requesterId).expect(200);
    await patch(id, 'COMPLETED', requesterId).expect(200);
    expect(await db.item.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({
      quantity: 1,
      tradeQuantity: 1,
    });
    expect(await db.item.findUniqueOrThrow({ where: { id: second.id } })).toMatchObject({
      archivedAt: expect.any(Date),
      tradeQuantity: 0,
    });
    expect((await events(id)).filter((e) => e.type === 'TRADE_COMPLETED')).toEqual([
      { type: 'TRADE_COMPLETED', recipientId: ownerId },
    ]);
    expect(await db.item.findUniqueOrThrow({ where: { id: full.id } })).toMatchObject({
      quantity: 9999,
    });
    expect(
      await db.item.findFirstOrThrow({
        where: { collectionId: requesterCollectionId, cardId, language: 'it' },
      }),
    ).toMatchObject({ quantity: 2 });
  });
  describe('trade reviews', () => {
    const http = (
      method: 'get' | 'post' | 'delete',
      path: string,
      actor: string,
      expected = actor,
    ) => {
      const call = request(app.getHttpServer())[method]('/api/' + path);
      if (actor) call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: actor }));
      if (expected) call.set('X-Expected-User-Id', expected);
      return call;
    };
    const route = (id: string) => 'trades/requests/' + id + '/reviews';
    const submit = (id: string, actor: string, score: number) =>
      http('post', route(id), actor).send({ score });
    const summary = async () =>
      (await http('get', 'users/me/reviews', ownerId).expect(200)).body.data;
    async function complete() {
      const id = await pending((await item()).id);
      await patch(id, 'ACCEPTED', ownerId).expect(200);
      await patch(id, 'COMPLETED', requesterId).expect(200);
      await submit(id, requesterId, 4).expect(409);
      await patch(id, 'COMPLETED', ownerId).expect(200);
      return id;
    }
    it('requires a session and both confirmations, validates input and rejects other accounts', async () => {
      const id = await pending((await item()).id);
      await submit(id, '', 5).expect(401);
      await submit(id, requesterId, 5).expect(409);
      await submit(id, otherRequesterId, 5).expect(404);
      await http('get', route(id), otherRequesterId).expect(404);
      await http('post', route(id), requesterId, ownerId).send({ score: 3 }).expect(409);
      await http('post', route(id), requesterId, '').send({ score: 3 }).expect(400);
      for (const body of [
        { score: 0 },
        { score: 6 },
        { score: 2.5 },
        { score: '4' },
        { score: 3, comment: '  ' },
        { score: 4, comment: 'x'.repeat(501) },
        { score: 5, revieweeId: ownerId },
      ]) {
        await http('post', route(id), requesterId).send(body).expect(400);
      }
      await patch(id, 'DECLINED', ownerId).expect(200);
      await submit(id, requesterId, 4).expect(409);
    });
    it('deduplicates simultaneous ratings and updates the average when the author deletes', async () => {
      const first = await complete(),
        second = await complete();
      expect(await summary()).toMatchObject({ average: null, count: 0 });
      const responses = await Promise.all([
        submit(first, requesterId, 5),
        submit(first, requesterId, 5),
      ]);
      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      const id = responses.find((r) => r.status === 201)!.body.data.id;
      const where = {
        tradeRequestId: first,
        type: 'REVIEW_RECEIVED' as const,
        recipientId: ownerId,
      };
      expect(await db.notification.count({ where })).toBe(1);
      const row = (
        await http('post', route(second), requesterId)
          .send({ score: 2, comment: '  Good trade!  ' })
          .expect(201)
      ).body.data;
      expect(row.comment).toBe('Good trade!');
      await submit(first, ownerId, 4).expect(201);
      expect(await summary()).toMatchObject({ average: 3.5, count: 2 });
      expect((await http('get', route(first), ownerId).expect(200)).body.data).toMatchObject({
        mine: { score: 4 },
        received: { score: 5 },
      });
      await http('delete', 'reviews/' + id, otherRequesterId).expect(404);
      await http('delete', 'reviews/' + id, ownerId).expect(404);
      await http('delete', 'reviews/' + id.toUpperCase(), requesterId).expect(204);
      expect(await db.notification.count({ where })).toBe(0);
      expect(await summary()).toMatchObject({ average: 2, count: 1 });
      await http('delete', 'reviews/' + id, requesterId).expect(404);
      await http('delete', 'reviews/' + row.id, requesterId).expect(204);
      expect(await summary()).toMatchObject({ average: null, count: 0 });
    }, 20000);
    it('paginates received reviews without changing the overall average', async () => {
      const rows = [];
      for (let n = 0; n < 11; n++) {
        const lot = await item();
        const now = new Date();
        const trade = await db.tradeRequest.create({
          data: {
            createdAt: now,
            requesterCompletedAt: now,
            ownerCompletedAt: now,
            itemId: lot.id,
            ownerId,
            requesterId,
            status: 'COMPLETED',
            respondedAt: now,
            completedAt: now,
          },
        });
        rows.push({
          tradeId: trade.id,
          reviewerId: requesterId,
          revieweeId: ownerId,
          score: n === 10 ? 1 : 5,
        });
      }
      await db.tradeRating.createMany({ data: rows });
      const first = await summary();
      const second = (await http('get', 'users/me/reviews?page=2', ownerId).expect(200)).body.data;
      expect(first.items).toHaveLength(10);
      expect(second.items).toHaveLength(1);
      expect(first.average).toBeCloseTo(51 / 11);
      expect(second.average).toBe(first.average);
      expect(new Set([...first.items, ...second.items].map((r) => r.id)).size).toBe(11);
      await http('get', 'users/me/reviews?page=0', ownerId).expect(400);
      await db.tradeRating.deleteMany({
        where: { revieweeId: ownerId, tradeId: { in: rows.map((r) => r.tradeId) } },
      });
    });
    it('prevents new reviews during a block but permits author deletion', async () => {
      const id = await complete();
      const row = (await submit(id, requesterId, 3).expect(201)).body.data;
      const pair = { blockerId: ownerId, blockedId: requesterId };
      await db.playerBlock.create({ data: pair });
      try {
        await submit(id, ownerId, 1).expect(409);
        await http('delete', 'reviews/' + row.id, requesterId).expect(204);
        await submit(id, requesterId, 5).expect(409);
        expect(
          await db.notification.count({ where: { tradeRequestId: id, type: 'REVIEW_RECEIVED' } }),
        ).toBe(0);
      } finally {
        await db.playerBlock.deleteMany({ where: pair });
      }
    });
  });
});
