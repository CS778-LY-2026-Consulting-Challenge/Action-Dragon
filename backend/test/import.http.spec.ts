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

describe('POST /api/import/decklist', () => {
  // Names no real card has, so the test only sees its own rows.
  const run = randomUUID().slice(0, 8);
  const name = `Zz Import Test ${run}`;
  const front = `Zz Import Front ${run}`;
  const userId = randomUUID();
  const oracleId = randomUUID();
  const faceOracleId = randomUUID();
  const anyPrintingId = randomUUID();
  const setPrintingId = randomUUID();
  const facePrintingId = randomUUID();
  const cardIds = [anyPrintingId, setPrintingId, facePrintingId];
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;

  const post = (body: object, signedIn = true) => {
    const call = request(app.getHttpServer()).post('/api/import/decklist');
    if (signedIn) call.set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId }));
    return call.send(body);
  };
  const wishlist = () =>
    db.wishlistItem.findMany({
      where: { userId },
      orderBy: [{ quantity: 'desc' }, { cardId: { sort: 'asc', nulls: 'first' } }],
      select: { oracleId: true, cardId: true, quantity: true },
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
    db = app.get(PrismaService);
    jwt = app.get(JwtService);

    await db.$transaction([
      db.user.create({
        data: {
          id: userId,
          displayName: 'Import test',
          email: `zz-import-${run}@example.invalid`,
          passwordHash: 'unused',
        },
      }),
      db.cardCatalog.createMany({
        data: [
          { id: anyPrintingId, oracleId, name, setCode: 'zi1', collectorNumber: '3' },
          { id: setPrintingId, oracleId, name, setCode: 'zi2', collectorNumber: '7' },
          {
            id: facePrintingId,
            oracleId: faceOracleId,
            name: `${front} // Zz Import Back ${run}`,
            setCode: 'zi1',
            collectorNumber: '4',
            layout: 'transform',
          },
        ],
      }),
    ]);
  });

  afterAll(async () => {
    try {
      if (db)
        await db.$transaction([
          db.wishlistItem.deleteMany({ where: { userId } }),
          db.cardCatalog.deleteMany({ where: { id: { in: cardIds } } }),
          db.user.deleteMany({ where: { id: userId } }),
        ]);
    } finally {
      await app?.close();
    }
  });

  it('needs a signed-in user', async () => {
    await post({ text: `1 ${name}` }, false).expect(401);
  });

  it('refuses a blank decklist and unknown fields', async () => {
    await post({ text: ' \n ' }).expect(400);
    await post({}).expect(400);
    await post({ text: `1 ${name}`, target: 'collection' }).expect(400);
  });

  it('previews each line with its match and saves nothing', async () => {
    const text = [`4 ${name.toLowerCase()}`, `1 ${name} (ZI2) 7`, `2 ${front}`, '0 Nope'].join(
      String.fromCharCode(10),
    );

    const res = await request(app.getHttpServer())
      .post('/api/import/decklist/preview')
      .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId }))
      .send({ text })
      .expect(200);

    expect(res.body.data.lines).toEqual([
      expect.objectContaining({ line: 1, quantity: 4, name, oracleId, cardId: null, reason: null }),
      expect.objectContaining({
        line: 2,
        cardId: setPrintingId,
        setCode: 'zi2',
        collectorNumber: '7',
        reason: null,
      }),
      expect.objectContaining({
        line: 3,
        name: `${front} // Zz Import Back ${run}`,
        oracleId: faceOracleId,
      }),
      expect.objectContaining({
        line: 4,
        quantity: null,
        name: null,
        reason: 'Quantity must be between 1 and 99',
      }),
    ]);
    expect(await wishlist()).toEqual([]);
    await request(app.getHttpServer())
      .post('/api/import/decklist/preview')
      .send({ text })
      .expect(401);
  });

  it('suggests a card for a misspelt name or a printing that does not exist', async () => {
    const misspelt = name.replace('Test', 'Tset');
    const text = [`4 ${misspelt}`, `1 ${name} (ZI9)`].join(String.fromCharCode(10));

    const res = await request(app.getHttpServer())
      .post('/api/import/decklist/preview')
      .set('Cookie', AUTH_COOKIE_NAME + '=' + jwt.sign({ sub: userId }))
      .send({ text })
      .expect(200);

    expect(res.body.data.lines).toEqual([
      expect.objectContaining({
        line: 1,
        name: misspelt,
        reason: `No card named "${misspelt}"`,
        suggestion: name,
      }),
      expect.objectContaining({ line: 2, oracleId: null, suggestion: name }),
    ]);
  });

  it('imports matched lines into the wishlist and lists the rest by line number', async () => {
    const text = [
      `4 ${name.toLowerCase()}`,
      `1 ${name} (ZI2) 7`,
      `2 ${front}`,
      `1 Zz Nope ${run}`,
      'Sideboard',
      `2x ${name}`,
      `1 ${name} (ZZZ)`,
    ].join('\n');

    const res = await post({ text }).expect(200);

    expect(res.body).toEqual({
      data: {
        addedCount: 9,
        rows: [
          {
            oracleId,
            cardId: null,
            name,
            status: 'new',
            lines: [1, 6],
            added: 6,
            quantity: 6,
          },
          {
            oracleId,
            cardId: setPrintingId,
            name,
            status: 'new',
            lines: [2],
            added: 1,
            quantity: 1,
          },
          {
            oracleId: faceOracleId,
            cardId: null,
            name: `${front} // Zz Import Back ${run}`,
            status: 'new',
            lines: [3],
            added: 2,
            quantity: 2,
          },
        ],
        skipped: [
          { line: 4, reason: `No card named "Zz Nope ${run}"` },
          { line: 7, reason: `No printing of "${name}" in ZZZ` },
        ],
      },
      message: 'ok',
    });
    expect(await wishlist()).toEqual([
      { oracleId, cardId: null, quantity: 6 },
      { oracleId: faceOracleId, cardId: null, quantity: 2 },
      { oracleId, cardId: setPrintingId, quantity: 1 },
    ]);
  });

  it('adds to existing rows on a second import and keeps every row at 99 or fewer', async () => {
    const res = await post({ text: `1 ${name}\n95 ${name}\n1 ${name} (ZI2) 7` }).expect(200);

    expect(res.body.data).toEqual({
      addedCount: 2,
      rows: [
        { oracleId, cardId: null, name, status: 'merged', lines: [1], added: 1, quantity: 7 },
        {
          oracleId,
          cardId: setPrintingId,
          name,
          status: 'merged',
          lines: [3],
          added: 1,
          quantity: 2,
        },
      ],
      skipped: [{ line: 2, reason: `Your wishlist can hold at most 99 copies of "${name}"` }],
    });
    expect(await wishlist()).toEqual([
      { oracleId, cardId: null, quantity: 7 },
      { oracleId: faceOracleId, cardId: null, quantity: 2 },
      { oracleId, cardId: setPrintingId, quantity: 2 },
    ]);
  });
});
