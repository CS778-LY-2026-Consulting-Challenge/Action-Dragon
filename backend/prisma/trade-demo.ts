import { PrismaClient, TradeStatus } from '@prisma/client';
import { hashPassword } from '../src/modules/auth/passwords';
import { localDatabaseUrl } from '../scripts/local-db.cjs';
import { devCards } from './dev-cards';
import { fixtureId } from './fixtures';

// Keep these IDs stable even if the order in the UI or document changes.
const examples = [
  { key: 1, name: 'Counterspell', status: TradeStatus.PENDING },
  { key: 2, name: 'Sol Ring', status: TradeStatus.ACCEPTED },
  { key: 3, name: 'Brainstorm', status: TradeStatus.DECLINED },
  { key: 4, name: 'Lightning Helix', status: TradeStatus.CANCELLED },
  { key: 5, name: 'Path to Exile', status: TradeStatus.COMPLETED },
  { key: 6, name: 'Lightning Bolt', status: null },
];

export async function seedTradeDemo(db: PrismaClient, password: string) {
  localDatabaseUrl();
  if (password.length < 8 || password.length > 128) {
    throw new Error('TRADE_DEMO_PASSWORD must contain 8 to 128 characters');
  }
  const accounts = [
    { displayName: 'Alex (Requester)', email: 'requester@example.invalid' },
    { displayName: 'Jamie (Card owner)', email: 'owner@example.invalid' },
  ];
  const hashes = await Promise.all(accounts.map(() => hashPassword(password)));
  await db.$transaction(
    async (tx) => {
      const binders = [];
      for (const [i, account] of accounts.entries()) {
        const user = await tx.user.upsert({
          where: { email: account.email },
          update: {},
          create: {
            ...account,
            passwordHash: hashes[i],
            areaId: fixtureId(1),
            locationOptIn: true,
          },
        });
        if (user.displayName !== account.displayName) throw new Error('Demo account email in use');
        const name = 'Trade demo';
        binders.push(
          await tx.collection.upsert({
            where: { userId_name: { userId: user.id, name } },
            create: { userId: user.id, name },
            update: {},
          }),
        );
      }
      const [alex, jamie] = binders;
      for (const { key, name, status } of examples) {
        const printing = devCards.find((card) => card.name === name);
        if (!printing) throw new Error('Missing demo printing: ' + name);
        const card = await tx.cardCatalog.upsert({
          where: { scryfallId: printing.scryfallId },
          create: printing,
          update: {},
        });
        const identity = {
          cardId: card.id,
          language: 'en',
          finish: 'FOIL',
          condition: 'NM',
          printingConfirmed: true,
        } as const;
        const item = await tx.item.upsert({
          where: { id: fixtureId(200 + key) },
          create: {
            ...identity,
            id: fixtureId(200 + key),
            collectionId: jamie.id,
            quantity: 1,
            tradeQuantity: status === 'COMPLETED' ? 0 : 1,
          },
          update: {},
        });
        if (item.collectionId !== jamie.id || item.cardId !== card.id)
          throw new Error('Demo item ID collision');
        if (status === null) {
          // Any-printing wishlist entry. Reuse an existing match even if its ID differs.
          await tx.wishlistItem.createMany({
            data: [{ userId: alex.userId, oracleId: card.oracleId }],
            skipDuplicates: true,
          });
          continue;
        }
        const createdAt = new Date(Date.UTC(2026, 11, 8, 9, key));
        const timeAfter = (minutes: number) => new Date(createdAt.getTime() + minutes * 60_000);
        const completed = status === 'COMPLETED';
        const trade = await tx.tradeRequest.upsert({
          where: { id: fixtureId(300 + key) },
          update: {},
          create: {
            id: fixtureId(300 + key),
            requesterId: alex.userId,
            ownerId: jamie.userId,
            itemId: item.id,
            status,
            createdAt,
            venueId: status === 'ACCEPTED' || completed ? fixtureId(2) : null,
            respondedAt: status === 'PENDING' || status === 'CANCELLED' ? null : timeAfter(1),
            ownerCompletedAt: completed ? timeAfter(2) : null,
            requesterCompletedAt: completed ? timeAfter(3) : null,
            completedAt: completed ? timeAfter(3) : null,
          },
        });
        if (
          trade.ownerId !== jamie.userId ||
          trade.requesterId !== alex.userId ||
          trade.itemId !== item.id
        ) {
          throw new Error('Demo trade ID collision');
        }
        if (completed) {
          // The completed example starts after settlement, with the received copy off the market.
          await tx.item.upsert({
            where: { id: fixtureId(400 + key) },
            create: {
              ...identity,
              id: fixtureId(400 + key),
              collectionId: alex.id,
              quantity: 1,
              tradeQuantity: 0,
            },
            update: {},
          });
        }
      }
    },
    { timeout: 30_000 },
  );
}
