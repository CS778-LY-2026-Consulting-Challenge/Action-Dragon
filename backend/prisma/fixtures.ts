import { randomBytes, scryptSync } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { localDatabaseUrl } from '../scripts/local-db.cjs';

// Namespaced IDs are reserved for these local fixtures.
export const fixtureId = (n: number) => 'ad000001-0000-4000-8000-' + String(n).padStart(12, '0');
export async function seedFixtures(db: PrismaClient) {
  localDatabaseUrl();
  const id = fixtureId;
  await db.$transaction(async (tx) => {
    await tx.area.upsert({
      where: { id: id(1) },
      update: {},
      create: {
        id: id(1),
        city: 'Fixture City',
        name: 'Library Quarter (fixture)',
        latitude: -36.85,
        longitude: 174.76,
      },
    });
    await tx.venue.upsert({
      where: { id: id(2) },
      update: {},
      create: {
        id: id(2),
        areaId: id(1),
        name: 'Fixture Public Library',
        address: 'Demo civic square (fictional)',
      },
    });
    for (const [i, label] of ['A', 'B', 'C'].entries()) {
      const salt = randomBytes(16).toString('hex');
      const passwordHash =
        'scrypt:' + salt + ':' + scryptSync(randomBytes(32), salt, 64).toString('hex');
      const email = 'fixture-' + label.toLowerCase() + '@example.invalid';
      const user = await tx.user.upsert({
        where: { id: id(10 + i) },
        update: {},
        create: {
          id: id(10 + i),
          displayName: 'Fixture ' + label,
          email,
          passwordHash,
          areaId: i === 2 ? null : id(1),
          locationOptIn: i !== 2,
        },
      });
      if (user.email !== email) throw new Error('Fixture user ID collision');
    }
    for (const [i, setCode] of ['AD1', 'AD2', 'AD1'].entries()) {
      await tx.cardCatalog.upsert({
        where: { id: id(20 + i) },
        update: {},
        create: {
          id: id(20 + i),
          oracleId: id(i === 2 ? 91 : 90),
          setCode,
          collectorNumber: i === 2 ? '2a' : '1',
          name: i === 2 ? 'Fixture Sky Drake' : 'Fixture Ember Drake',
        },
      });
    }
    for (const i of [0, 1]) {
      const collection = await tx.collection.upsert({
        where: { id: id(30 + i) },
        update: {},
        create: {
          id: id(30 + i),
          userId: id(10 + i),
          name: 'Fixture binder ' + (i + 1),
        },
      });
      if (collection.userId !== id(10 + i)) throw new Error('Fixture collection ID collision');
      await tx.item.upsert({
        where: { id: id(40 + i) },
        update: {},
        create: {
          id: id(40 + i),
          collectionId: id(30 + i),
          cardId: id(20 + i),
          quantity: 3,
          tradeQuantity: 2,
          language: 'en',
          condition: 'NM',
          finish: i === 0 ? 'NONFOIL' : 'FOIL',
        },
      });
    }
    for (const i of [0, 1]) {
      await tx.wishlistItem.upsert({
        where: { id: id(50 + i) },
        update: {},
        create: {
          id: id(50 + i),
          userId: id(10),
          oracleId: id(90),
          cardId: i === 1 ? id(21) : null,
        },
      });
    }
    const time = new Date('2026-12-01T00:00:00.000Z');
    const trade = await tx.tradeRequest.upsert({
      where: { id: id(60) },
      update: {},
      create: {
        id: id(60),
        requesterId: id(10),
        ownerId: id(11),
        itemId: id(41),
        venueId: id(2),
        status: 'ACCEPTED',
        createdAt: time,
        respondedAt: time,
      },
    });
    if (trade.requesterId !== id(10) || trade.ownerId !== id(11) || trade.itemId !== id(41))
      throw new Error('Fixture trade ID collision');
    await tx.message.upsert({
      where: { id: id(70) },
      update: {},
      create: {
        id: id(70),
        tradeRequestId: id(60),
        senderId: id(11),
        content: 'Fixture: meet at the public library?',
      },
    });
  });
}
