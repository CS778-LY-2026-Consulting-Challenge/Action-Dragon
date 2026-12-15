import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '@/app.module';
import { ResponseInterceptor } from '@/common/interceptors/response.interceptor';
import { PrismaService } from '@/prisma/prisma.service';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

describe('GET /api/cards/search', () => {
  // A name no real card has, so the test only sees its own rows.
  const name = `Zz Http Test ${randomUUID().slice(0, 8)}`;
  const oracleId = randomUUID();
  const otherOracleId = randomUUID();
  const scryfallIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  let app: INestApplication;
  let db: PrismaService;

  const search = (query: Record<string, string>) =>
    request(app.getHttpServer()).get('/api/cards/search').query(query);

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

    const printing = (i: number, released: string | null, card = oracleId) => ({
      scryfallId: scryfallIds[i],
      oracleId: card,
      name: card === oracleId ? name : `${name} Helper`,
      setCode: `zt${i}`,
      collectorNumber: String(100 + i),
      setName: `Test Set ${i}`,
      typeLine: 'Instant',
      manaCost: '{R}',
      oracleText: 'Deals 3 damage to any target.',
      rarity: 'common',
      finishes: ['nonfoil', 'foil'],
      releasedAt: released ? new Date(released) : null,
    });
    await db.cardCatalog.createMany({
      data: [
        printing(0, '2020-01-10'),
        printing(1, '2024-06-01'),
        printing(2, null),
        printing(3, '2023-03-03', otherOracleId),
      ],
    });
  });

  afterAll(async () => {
    await db.cardCatalog.deleteMany({ where: { scryfallId: { in: scryfallIds } } });
    await app.close();
  });

  it('is public and finds printings by name with display fields', async () => {
    const res = await search({ q: name.toLowerCase() }).expect(200);

    expect(res.body.data.items).toHaveLength(4);
    expect(res.body.data.items[0]).toMatchObject({
      oracleId,
      name,
      setName: expect.any(String),
      typeLine: 'Instant',
      manaCost: '{R}',
      oracleText: 'Deals 3 damage to any target.',
      rarity: 'common',
      finishes: ['nonfoil', 'foil'],
    });
    expect(res.body.data.nextCursor).toBeNull();
  });

  it('lists one card’s printings newest first, unknown dates last', async () => {
    const res = await search({ oracleId }).expect(200);

    expect(res.body.data.items.map((c: { setCode: string }) => c.setCode)).toEqual([
      'zt1',
      'zt0',
      'zt2',
    ]);
  });

  it('pages through printings with the cursor without repeats', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string> = { oracleId, limit: '1' };
      if (cursor) query.cursor = cursor;
      const res = await search(query).expect(200);
      seen.push(...res.body.data.items.map((c: { setCode: string }) => c.setCode));
      cursor = res.body.data.nextCursor;
    } while (cursor);

    expect(seen).toEqual(['zt1', 'zt0', 'zt2']);
  });

  it('rejects requests without q or oracleId, and bad cursors', async () => {
    await search({}).expect(400);
    await search({ oracleId: 'not-a-uuid' }).expect(400);
    await search({ q: name, cursor: 'nope' }).expect(400);
  });

  it('rejects a name query shorter than 3 characters', async () => {
    const res = await search({ q: 'Zz' }).expect(400);
    expect(JSON.stringify(res.body.message)).toContain('q must be 3 to 100 characters');
    await search({ q: 'Zz ' }).expect(400);
  });
});
