// Run from backend/. Only migration deploy and fixture writes to a newly created test database.
const { Client } = require('pg');
const { PrismaClient } = require('@prisma/client');
const { randomBytes, createHash } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
require('dotenv').config();
const id = (n) => 'ad000001-0000-4000-8000-' + String(n).padStart(12, '0');

async function prepare() {
  const url = new URL(process.env.DATABASE_URL);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    [...url.searchParams].some(([k, v]) => k !== 'schema' || v !== 'public') ||
    url.pathname !== '/action_dragon'
  )
    throw Error('Configure the local action_dragon connection first');
  const name = 'action_dragon_personal_test_' + randomBytes(6).toString('hex');
  url.pathname = '/postgres';
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE "' + name + '"');
  } finally {
    await admin.end();
  }
  url.pathname = '/' + name;
  // Runtime-only credentials for Bruno's email/password fixture. Never print them.
  const loginPassword = randomBytes(32).toString('hex');
  const { hashPassword } = require('../dist/modules/auth/passwords.js');
  const fixtureHash = await hashPassword(loginPassword);
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    JWT_SECRET: randomBytes(32).toString('hex'),
    DATABASE_URL: url.href,
    BRUNO_LOGIN_EMAIL: 'test10@example.invalid',
    BRUNO_LOGIN_PASSWORD: loginPassword,
  };
  console.log('New local test database:', name);
  if (env.AD_VERIFY_192 === '1') await require('./inbox-upgrade.cjs')(env);
  const migration = spawnSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
    { env, stdio: 'inherit' },
  );
  if (migration.status !== 0) throw Error('Migration failed');
  const db = new PrismaClient({ datasourceUrl: url.href });
  try {
    const applied =
      await db.$queryRaw`SELECT migration_name,checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`;
    const expected = readdirSync(path.join('prisma', 'migrations'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    assert.deepEqual(
      applied.map((row) => row.migration_name),
      expected,
      'Migration history differs from checkout',
    );
    for (const { migration_name, checksum } of applied) {
      const raw = readFileSync(
        path.join('prisma', 'migrations', migration_name, 'migration.sql'),
        'utf8',
      );
      if (
        ![raw, raw.replace(/\r\n/g, '\n')].some(
          (sql) => createHash('sha256').update(sql).digest('hex') === checksum,
        )
      )
        throw Error('Migration checksum mismatch');
    }
    await db.$transaction(async (tx) => {
      await tx.area.create({
        data: { id: id(1), name: 'Test area', city: 'Fixture', latitude: 0, longitude: 0 },
      });
      await tx.venue.create({
        data: { id: id(2), areaId: id(1), name: 'Test venue', address: 'Public library' },
      });
      await tx.user.createMany({
        data: [10, 11, 12].map((n) => ({
          id: id(n),
          displayName: 'Fixture ' + n,
          email: 'test' + n + '@example.invalid',
          passwordHash: n === 10 ? fixtureHash : null,
          emailVerifiedAt: n === 10 ? new Date() : null,
        })),
      });
      await tx.cardCatalog.create({
        data: {
          id: id(20),
          oracleId: id(90),
          name: 'Fixture Ember Drake',
          setCode: 'AD1',
          collectorNumber: '1',
        },
      });
      await tx.collection.createMany({
        data: [30, 31, 32].map((n) => ({
          id: id(n),
          userId: id(n === 31 ? 11 : 10),
          name: 'Binder ' + n,
          archivedAt: n === 32 ? new Date() : null,
        })),
      });
      const recent = new Date('2026-01-01T12:00:00Z');
      await tx.item.createMany({
        data: [
          ...[1, 2, 3, 4, 5, 6].map((n) => ({
            id: id(100 + n),
            quantity: n,
            collectionId: id(30),
            language: ['en', 'de', 'fr', 'ja', 'es', 'pt'][n - 1],
          })),
          { id: id(107), quantity: 100, collectionId: id(30), archivedAt: recent },
          { id: id(108), quantity: 200, collectionId: id(32) },
          { id: id(41), quantity: 3, collectionId: id(31) },
          { id: id(42), quantity: 3, collectionId: id(31), finish: 'FOIL' },
        ].map((row) => ({ ...row, cardId: id(20), tradeQuantity: 1, createdAt: recent })),
      });
      const statuses = ['ACCEPTED', 'PENDING', 'DECLINED', 'CANCELLED', 'COMPLETED'];
      await tx.tradeRequest.createMany({
        data: statuses.map((status, i) => ({
          id: id(60 + i),
          requesterId: id(10),
          ownerId: id(11),
          itemId: id(i === 1 ? 42 : 41),
          status,
          createdAt: recent,
          respondedAt: ['ACCEPTED', 'DECLINED', 'COMPLETED'].includes(status) ? recent : null,
          completedAt: status === 'COMPLETED' ? recent : null,
        })),
      });
      await tx.message.createMany({
        data: [
          {
            id: id(70),
            tradeRequestId: id(60),
            senderId: id(11),
            content: 'First fixture message',
          },
          {
            id: id(71),
            tradeRequestId: id(61),
            senderId: id(10),
            content: 'History from a different trade',
          },
        ],
      });
    });
  } finally {
    await db.$disconnect();
  }
  const test = spawnSync(process.execPath, ['test/mvp-http.cjs'], { env, stdio: 'inherit' });
  if (test.status !== 0) throw Error('HTTP verification failed');
  const suites = spawnSync(
    process.execPath,
    [
      require.resolve('jest/bin/jest'),
      '--roots',
      '../test',
      '--runTestsByPath',
      'test/auth.http.spec.ts',
      'test/cards.http.spec.ts',
      'test/import.http.spec.ts',
      'test/trades.http.spec.ts',
      'test/items.http.spec.ts',
      '--runInBand',
    ],
    { env, stdio: 'inherit' },
  );

  if (env.PLAYWRIGHT_MODULE) {
    const browser = spawnSync(process.execPath, ['test/auth-chat-browser.cjs'], {
      env,
      stdio: 'inherit',
    });
    if (browser.status !== 0) throw Error('Email session and browser chat verification failed');
  }
  if (suites.status !== 0) throw Error('Auth/Cards/Import/Trades/Items HTTP suites failed');
}
prepare().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
