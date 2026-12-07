import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/prisma/prisma.service';
import type { CardMatch, CardResolver } from './card-resolver';
import type { ParsedDeckLine } from './decklist-parser';
import { ImportService, MAX_CARD_LINES } from './import.service';

const USER = 'ad000001-0000-4000-8000-000000000010';
const BOLT = 'a1000000-0000-4000-8000-000000000001';
const OPT = 'a1000000-0000-4000-8000-000000000002';
const BOLT_M10 = 'c1000000-0000-4000-8000-000000000001';
const ROW = 'b1000000-0000-4000-8000-000000000001';

const anyPrinting = (oracleId: string, name: string): CardMatch => ({
  found: true,
  oracleId,
  cardId: null,
  name,
  setCode: null,
  setName: null,
  collectorNumber: null,
  imageUrl: `https://cards.example/${name}.jpg`,
});

const cards: Record<string, CardMatch> = {
  'lightning bolt': anyPrinting(BOLT, 'Lightning Bolt'),
  opt: anyPrinting(OPT, 'Opt'),
};

/** Resolves by name from the table above; a set code picks the M10 Bolt. */
function makeResolver() {
  return {
    resolve: jest.fn(async (lines: ParsedDeckLine[]) =>
      lines.map((l): CardMatch => {
        if (l.setCode === 'm10') {
          return {
            found: true,
            oracleId: BOLT,
            cardId: BOLT_M10,
            name: 'Lightning Bolt',
            setCode: 'm10',
            setName: 'Magic 2010',
            collectorNumber: '146',
            imageUrl: null,
          };
        }
        return cards[l.name.toLowerCase()] ?? { found: false, reason: `No card named "${l.name}"` };
      }),
    ),
  };
}

function makeDb() {
  const db = {
    wishlistItem: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
    },
    $transaction: jest.fn(),
  };
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  return db;
}

describe('ImportService', () => {
  let db: ReturnType<typeof makeDb>;
  let resolver: ReturnType<typeof makeResolver>;
  let service: ImportService;

  beforeEach(() => {
    db = makeDb();
    resolver = makeResolver();
    service = new ImportService(
      db as unknown as PrismaService,
      resolver as unknown as CardResolver,
    );
  });

  it('adds new cards as any-printing rows and counts copies', async () => {
    const result = await service.importToWishlist(USER, '4 Lightning Bolt\n2 Opt');

    expect(result).toEqual({ addedCount: 6, skipped: [] });
    expect(db.wishlistItem.createMany).toHaveBeenCalledWith({
      data: [
        { userId: USER, oracleId: BOLT, cardId: null, quantity: 4 },
        { userId: USER, oracleId: OPT, cardId: null, quantity: 2 },
      ],
    });
    expect(db.wishlistItem.update).not.toHaveBeenCalled();
  });

  it('adds a line with a set code as that printing, separate from any printing', async () => {
    await service.importToWishlist(USER, '1 Lightning Bolt (M10) 146\n1 Lightning Bolt');

    expect(db.wishlistItem.createMany).toHaveBeenCalledWith({
      data: [
        { userId: USER, oracleId: BOLT, cardId: BOLT_M10, quantity: 1 },
        { userId: USER, oracleId: BOLT, cardId: null, quantity: 1 },
      ],
    });
  });

  it('merges repeated lines and raises the quantity of a row already on the wishlist', async () => {
    db.wishlistItem.findMany.mockResolvedValue([
      { id: ROW, oracleId: BOLT, cardId: null, quantity: 3 },
    ]);

    const result = await service.importToWishlist(USER, '2 Lightning Bolt\nSB: 1 Lightning Bolt');

    expect(result.addedCount).toBe(3);
    expect(db.wishlistItem.update).toHaveBeenCalledWith({
      where: { id: ROW },
      data: { quantity: 6 },
    });
    expect(db.wishlistItem.createMany).not.toHaveBeenCalled();
    expect(db.wishlistItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER, oracleId: { in: [BOLT] } } }),
    );
  });

  it('skips a line that would take a row above 99 copies and imports the rest', async () => {
    db.wishlistItem.findMany.mockResolvedValue([
      { id: ROW, oracleId: BOLT, cardId: null, quantity: 97 },
    ]);

    const result = await service.importToWishlist(
      USER,
      '2 Lightning Bolt\n4 Lightning Bolt\n1 Opt',
    );

    expect(result).toEqual({
      addedCount: 3,
      skipped: [
        { line: 2, reason: 'Your wishlist can hold at most 99 copies of "Lightning Bolt"' },
      ],
    });
    expect(db.wishlistItem.update).toHaveBeenCalledWith({
      where: { id: ROW },
      data: { quantity: 99 },
    });
  });

  it('lists unreadable and unknown lines in line order without writing them', async () => {
    const result = await service.importToWishlist(USER, 'Nope Card\n0 Opt\n1 Opt');

    expect(result).toEqual({
      addedCount: 1,
      skipped: [
        { line: 1, reason: 'No card named "Nope Card"' },
        { line: 2, reason: 'Quantity must be between 1 and 99' },
      ],
    });
    expect(db.wishlistItem.createMany).toHaveBeenCalledWith({
      data: [{ userId: USER, oracleId: OPT, cardId: null, quantity: 1 }],
    });
  });

  it('writes nothing when no line can be imported', async () => {
    const result = await service.importToWishlist(USER, 'Nope Card\n// just a comment');

    expect(result).toEqual({
      addedCount: 0,
      skipped: [{ line: 1, reason: 'No card named "Nope Card"' }],
    });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it(`refuses more than ${MAX_CARD_LINES} card lines before touching the database`, async () => {
    const text = Array.from({ length: MAX_CARD_LINES + 1 }, () => '1 Opt').join('\n');

    await expect(service.importToWishlist(USER, text)).rejects.toBeInstanceOf(BadRequestException);
    expect(resolver.resolve).not.toHaveBeenCalled();
  });

  it('refuses sessions that do not name a database user', async () => {
    await expect(service.importToWishlist('user-a', '1 Opt')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(resolver.resolve).not.toHaveBeenCalled();
  });

  it('answers 401 when the session user no longer exists', async () => {
    db.wishlistItem.createMany.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Foreign key constraint failed', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );

    await expect(service.importToWishlist(USER, '1 Opt')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  describe('preview', () => {
    it('describes every card line in order without writing anything', async () => {
      const text = [
        'Deck',
        '4 lightning bolt',
        '1 Lightning Bolt (M10) 146',
        '0 Opt',
        '',
        'Sideboard',
        '2 Nope',
      ].join(String.fromCharCode(10));

      const { lines } = await service.preview(USER, text);

      expect(lines).toEqual([
        {
          line: 2,
          quantity: 4,
          name: 'Lightning Bolt',
          section: 'main',
          oracleId: BOLT,
          cardId: null,
          setCode: null,
          setName: null,
          collectorNumber: null,
          imageUrl: 'https://cards.example/Lightning Bolt.jpg',
          reason: null,
        },
        {
          line: 3,
          quantity: 1,
          name: 'Lightning Bolt',
          section: 'main',
          oracleId: BOLT,
          cardId: BOLT_M10,
          setCode: 'm10',
          setName: 'Magic 2010',
          collectorNumber: '146',
          imageUrl: null,
          reason: null,
        },
        {
          line: 4,
          quantity: null,
          name: null,
          section: null,
          oracleId: null,
          cardId: null,
          setCode: null,
          setName: null,
          collectorNumber: null,
          imageUrl: null,
          reason: 'Quantity must be between 1 and 99',
        },
        {
          line: 7,
          quantity: 2,
          name: 'Nope',
          section: 'sideboard',
          oracleId: null,
          cardId: null,
          setCode: null,
          setName: null,
          collectorNumber: null,
          imageUrl: null,
          reason: 'No card named "Nope"',
        },
      ]);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.wishlistItem.findMany).not.toHaveBeenCalled();
    });

    it('applies the same line limit and sign-in check as the import', async () => {
      const text = Array.from({ length: MAX_CARD_LINES + 1 }, () => '1 Opt').join(
        String.fromCharCode(10),
      );
      await expect(service.preview(USER, text)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.preview('user-a', '1 Opt')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(resolver.resolve).not.toHaveBeenCalled();
    });
  });
});
