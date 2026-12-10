import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedFixtures } from './fixtures';
import { seedTradeDemo } from './trade-demo';
import { seedDemoAreas } from './demo-areas';

const db = new PrismaClient();
async function seed() {
  await seedFixtures(db);
  console.log('Fixtures available in all nine tables.');
  if (process.env.TRADE_DEMO_PASSWORD) {
    await seedTradeDemo(db, process.env.TRADE_DEMO_PASSWORD);
    console.log('Trade demo accounts and requests are ready.');
    await seedDemoAreas(db);
    console.log('demo accounts placed in Mount Eden and Epsom');
  }
}
seed()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
