import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { PrismaService } from '@/prisma/prisma.service';
import { WishlistService, encodeCursor } from './wishlist.service';

const USER = 'ad000001-0000-4000-8000-000000000010';
const ORACLE = '4457ed35-7c10-48c8-9776-456485fdf070';
const CARD = 'f7738b26-2e70-4678-9c82-30c0ba3bb735';
const ITEM = 'b2d6a0f4-4c1e-4c51-9a77-1f2b3c4d5e6f';
const now = new Date('2026-12-02T00:00:00.000Z');

function makeDb() {
  const db = {
    cardCatalog: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    wishlistItem: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  // Run the transaction callback against the same mocks.
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  db.cardCatalog.findMany.mockResolvedValue([]);
  return db;
}

describe('WishlistService', () => {
  let db: ReturnType<typeof makeDb>;
  let service: WishlistService;

  beforeEach(() => {
    db = makeDb();
    service = new WishlistService(db as unknown as PrismaService);
  });

  describe('identity', () => {
    it('refuses the in-memory demo ids until real sign-in exists', async () => {
      await expect(service.list('user-a', {})).rejects.toBeInstanceOf(UnauthorizedException);
      expect(db.wishlistItem.findMany).not.toHaveBeenCalled();
    });
  });

  describe('add', () => {
    it('adds a specific printing and derives oracleId from the card', async () => {
      db.cardCatalog.findUnique.mockResolvedValue({ id: CARD, oracleId: ORACLE });
      db.wishlistItem.findFirst.mockResolvedValue(null);
      db.wishlistItem.create.mockResolvedValue({
        id: ITEM,
        oracleId: ORACLE,
        cardId: CARD,
        quantity: 4,
        createdAt: now,
      });

      const { created, item } = await service.add(USER, { cardId: CARD, quantity: 4 });

      expect(created).toBe(true);
      expect(db.wishlistItem.create).toHaveBeenCalledWith({
        data: { userId: USER, oracleId: ORACLE, cardId: CARD, quantity: 4 },
      });
      expect(item).toMatchObject({ id: ITEM, oracleId: ORACLE, cardId: CARD, quantity: 4 });
    });

    it('adds any printing with cardId null and quantity 1 by default', async () => {
      db.cardCatalog.findFirst.mockResolvedValue({ id: CARD });
      db.wishlistItem.findFirst.mockResolvedValue(null);
      db.wishlistItem.create.mockImplementation(({ data }) => ({
        id: ITEM,
        createdAt: now,
        ...data,
      }));

      await service.add(USER, { oracleId: ORACLE });

      expect(db.wishlistItem.findFirst.mock.calls[0][0].where).toEqual({
        userId: USER,
        oracleId: ORACLE,
        cardId: null,
      });
      expect(db.wishlistItem.create.mock.calls[0][0].data.quantity).toBe(1);
    });

    it('increases the quantity when the same card and printing rule is already wanted', async () => {
      db.cardCatalog.findFirst.mockResolvedValue({ id: CARD });
      db.wishlistItem.findFirst.mockResolvedValue({ id: ITEM, quantity: 2 });
      db.wishlistItem.update.mockResolvedValue({
        id: ITEM,
        oracleId: ORACLE,
        cardId: null,
        quantity: 5,
        createdAt: now,
      });

      const { created, item } = await service.add(USER, { oracleId: ORACLE, quantity: 3 });

      expect(created).toBe(false);
      expect(db.wishlistItem.update).toHaveBeenCalledWith({
        where: { id: ITEM },
        data: { quantity: 5 },
      });
      expect(db.wishlistItem.create).not.toHaveBeenCalled();
      expect(item.quantity).toBe(5);
    });

    it('stops the total going above 99', async () => {
      db.cardCatalog.findFirst.mockResolvedValue({ id: CARD });
      db.wishlistItem.findFirst.mockResolvedValue({ id: ITEM, quantity: 98 });

      await expect(service.add(USER, { oracleId: ORACLE, quantity: 2 })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rejects both oracleId and cardId together', async () => {
      await expect(service.add(USER, { oracleId: ORACLE, cardId: CARD })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('returns 404 for a card that is not in the catalogue', async () => {
      db.cardCatalog.findUnique.mockResolvedValue(null);
      await expect(service.add(USER, { cardId: CARD })).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('list', () => {
    it('pages newest first and adds display data for both printing rules', async () => {
      db.wishlistItem.findMany.mockResolvedValue([
        { id: ITEM, oracleId: ORACLE, cardId: CARD, quantity: 4, createdAt: now },
        {
          id: CARD,
          oracleId: 'aaaa1111-1111-4111-8111-111111111111',
          cardId: null,
          quantity: 1,
          createdAt: now,
        },
        { id: ORACLE, oracleId: ORACLE, cardId: null, quantity: 1, createdAt: now },
      ]);
      db.cardCatalog.findMany
        .mockResolvedValueOnce([
          {
            id: CARD,
            name: 'Lightning Bolt',
            imageUrl: 'b.jpg',
            setCode: '2x2',
            collectorNumber: '117',
          },
        ])
        .mockResolvedValueOnce([
          { oracleId: 'aaaa1111-1111-4111-8111-111111111111', name: 'Sol Ring', imageUrl: 's.jpg' },
        ]);

      const page = await service.list(USER, { limit: 2 });

      expect(db.wishlistItem.findMany.mock.calls[0][0]).toMatchObject({
        where: { userId: USER },
        take: 3,
      });
      expect(page.nextCursor).toBe(encodeCursor(CARD));
      expect(page.items).toHaveLength(2);
      expect(page.items[0].card).toEqual({
        name: 'Lightning Bolt',
        imageUrl: 'b.jpg',
        setCode: '2x2',
        collectorNumber: '117',
      });
      expect(page.items[1].card).toEqual({
        name: 'Sol Ring',
        imageUrl: 's.jpg',
        setCode: null,
        collectorNumber: null,
      });
    });
  });

  describe('remove', () => {
    it('deletes only the signed-in user’s item', async () => {
      db.wishlistItem.deleteMany.mockResolvedValue({ count: 1 });
      await service.remove(USER, ITEM);
      expect(db.wishlistItem.deleteMany).toHaveBeenCalledWith({
        where: { id: ITEM, userId: USER },
      });
    });

    it('answers 404 when the item is missing or belongs to someone else', async () => {
      db.wishlistItem.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.remove(USER, ITEM)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
