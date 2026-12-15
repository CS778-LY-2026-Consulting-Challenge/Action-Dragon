import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '@/prisma/prisma.service';
import { CardsService, DEFAULT_LIMIT, decodeCursor, encodeCursor } from './cards.service';

const card = (n: number) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  oracleId: '4457ed35-7c10-48c8-9776-456485fdf070',
  name: 'Lightning Bolt',
  setCode: '2x2',
  collectorNumber: String(n),
  imageUrl: null,
});

describe('CardsService.search', () => {
  let findMany: jest.Mock;
  let executeRaw: jest.Mock;
  let transaction: jest.Mock;
  let service: CardsService;

  beforeEach(() => {
    findMany = jest.fn();
    executeRaw = jest.fn((sql: TemplateStringsArray) => sql.join(''));
    // A batch transaction runs its queries in order and resolves to their results.
    transaction = jest.fn((queries: unknown[]) => Promise.all(queries));
    service = new CardsService({
      cardCatalog: { findMany },
      $executeRaw: executeRaw,
      $transaction: transaction,
    } as unknown as PrismaService);
  });

  it('plans each search for its own text, inside one transaction', async () => {
    findMany.mockResolvedValue([]);

    await service.search({ q: 'li' });

    expect(transaction).toHaveBeenCalledTimes(1);
    const [setting] = transaction.mock.calls[0][0];
    expect(setting).toBe('SET LOCAL plan_cache_mode = force_custom_plan');
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('searches by name, case-insensitive, with the default page size', async () => {
    findMany.mockResolvedValue([card(1)]);

    const page = await service.search({ q: 'bolt' });

    const args = findMany.mock.calls[0][0];
    expect(args.where).toEqual({ name: { contains: 'bolt', mode: 'insensitive' } });
    expect(args.take).toBe(DEFAULT_LIMIT + 1);
    expect(args.cursor).toBeUndefined();
    expect(page).toEqual({ items: [card(1)], nextCursor: null });
  });

  it('filters by set code when given', async () => {
    findMany.mockResolvedValue([]);

    await service.search({ q: 'bolt', setCode: '2X2' });

    expect(findMany.mock.calls[0][0].where.setCode).toEqual({ equals: '2X2', mode: 'insensitive' });
  });

  it('lists one card’s printings newest first when oracleId is given', async () => {
    findMany.mockResolvedValue([]);

    await service.search({ oracleId: card(1).oracleId });

    const args = findMany.mock.calls[0][0];
    expect(args.where).toEqual({ oracleId: card(1).oracleId });
    expect(args.orderBy[0]).toEqual({ releasedAt: { sort: 'desc', nulls: 'last' } });
  });

  it('returns the display fields Search and Card details need', async () => {
    findMany.mockResolvedValue([]);

    await service.search({ q: 'bolt' });

    expect(findMany.mock.calls[0][0].select).toMatchObject({
      setName: true,
      typeLine: true,
      manaCost: true,
      oracleText: true,
      rarity: true,
      finishes: true,
      releasedAt: true,
    });
  });

  it('returns nextCursor only when there is another page', async () => {
    findMany.mockResolvedValue([card(1), card(2), card(3)]);

    const page = await service.search({ q: 'bolt', limit: 2 });

    expect(page.items).toEqual([card(1), card(2)]);
    expect(page.nextCursor).toBe(encodeCursor(card(2).id));
  });

  it('continues after the cursor row', async () => {
    findMany.mockResolvedValue([]);

    await service.search({ q: 'bolt', cursor: encodeCursor(card(2).id) });

    const args = findMany.mock.calls[0][0];
    expect(args.cursor).toEqual({ id: card(2).id });
    expect(args.skip).toBe(1);
  });

  it('rejects a cursor that was not issued by the API', async () => {
    await expect(service.search({ q: 'bolt', cursor: 'not-a-cursor' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findMany).not.toHaveBeenCalled();
  });
});

describe('cursor encoding', () => {
  it('round-trips a row id', () => {
    expect(decodeCursor(encodeCursor(card(7).id))).toBe(card(7).id);
  });
});
