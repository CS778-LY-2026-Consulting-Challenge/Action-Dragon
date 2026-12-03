import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { AUTH_COOKIE_NAME } from '@/modules/auth/auth.config';
import { PrismaService } from '@/prisma/prisma.service';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

describe('POST /api/trades/requests', () => {
  const requesterId = randomUUID();
  const otherRequesterId = randomUUID();
  const ownerId = randomUUID();
  const collectionId = randomUUID();
  const cardId = randomUUID();
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;

  const post = (body: object, userId?: string) => {
    const call = request(app.getHttpServer()).post('/api/trades/requests');
    if (userId) call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId }));
    return call.send(body);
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
      db.collection.create({ data: { id: collectionId, userId: ownerId, name: 'Trade test' } }),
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
          db.tradeRequest.deleteMany({ where: { item: { collectionId } } }),
          db.item.deleteMany({ where: { collectionId } }),
          db.collection.deleteMany({ where: { id: collectionId } }),
          db.cardCatalog.deleteMany({ where: { id: cardId } }),
          db.user.deleteMany({ where: { id: { in: [requesterId, otherRequesterId, ownerId] } } }),
        ]);
    } finally {
      await app?.close();
    }
  });

  const item = (tradeQuantity = 1, archivedAt: Date | null = null) =>
    db.item.create({ data: { collectionId, cardId, quantity: 1, tradeQuantity, archivedAt } });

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

  it('rejects self requests, missing or archived items and unavailable copies', async () => {
    const itemId = (await item()).id;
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
});
