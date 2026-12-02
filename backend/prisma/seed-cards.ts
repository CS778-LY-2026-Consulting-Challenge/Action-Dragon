import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { localDatabaseUrl } from '../scripts/local-db.cjs';
import { devCards } from './dev-cards';

/**
 * Loads a small card catalogue for local development (npm run db:seed:cards).
 * Safe to run again: rows are matched on scryfall_id and updated in place.
 */
async function seedCards(db: PrismaClient) {
  localDatabaseUrl();
  for (const card of devCards) {
    await db.cardCatalog.upsert({
      where: { scryfallId: card.scryfallId },
      update: {
        oracleId: card.oracleId,
        name: card.name,
        setCode: card.setCode,
        collectorNumber: card.collectorNumber,
        imageUrl: card.imageUrl,
      },
      create: card,
    });
  }
  return devCards.length;
}

const db = new PrismaClient();
seedCards(db)
  .then((count) => console.log(`card_catalog: ${count} development printings available.`))
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
