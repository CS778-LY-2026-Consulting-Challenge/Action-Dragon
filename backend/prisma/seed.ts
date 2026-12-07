import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedFixtures } from './fixtures';
const db = new PrismaClient();
seedFixtures(db)
  .then(() => console.log('Fixtures available in all nine tables.'))
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
