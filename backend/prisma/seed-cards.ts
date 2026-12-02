import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { localDatabaseUrl } from '../scripts/local-db.cjs';
import { devCards } from './dev-cards';

/**
 * --sample imports only the 20 curated printings. The default also makes the
 * team's original development list available without replacing richer rows.
 */
async function seedCards(db: PrismaClient) {
  localDatabaseUrl();
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 1 && args[0] === '--sample')) {
    throw new Error('Usage: db:seed:cards [-- --sample]');
  }
  if (!args.includes('--sample')) {
    await db.cardCatalog.createMany({ data: devCards, skipDuplicates: true });
  }
  execFileSync(
    process.execPath,
    ['scripts/import-card-catalog.cjs', 'prisma/samples/catalog-20.ndjson'],
    {
      stdio: 'inherit',
    },
  );
}
const db = new PrismaClient();
seedCards(db)
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
