import 'dotenv/config';
import assert from 'node:assert/strict';
import { Prisma, PrismaClient } from '@prisma/client';
import { localDatabaseUrl } from '../scripts/local-db.cjs';
import { fixtureId as id, seedFixtures } from './fixtures';

const tables = {
  areas: ['id', 'name', 'city', 'latitude', 'longitude'],
  users: [
    'id',
    'display_name',
    'email',
    'password_hash',
    'avatar_url',
    'area_id',
    'location_opt_in',
    'created_at',
    'updated_at',
  ],
  venues: ['id', 'area_id', 'name', 'address', 'is_active', 'created_at', 'updated_at'],
  card_catalog: [
    'id',
    'scryfall_id',
    'oracle_id',
    'name',
    'set_code',
    'collector_number',
    'image_url',
  ],
  collections: ['id', 'user_id', 'name', 'description', 'created_at', 'updated_at', 'archived_at'],
  items: [
    'id',
    'collection_id',
    'card_id',
    'finish',
    'language',
    'condition',
    'quantity',
    'trade_quantity',
    'purchase_price',
    'currency',
    'created_at',
    'updated_at',
    'archived_at',
  ],
  wishlist_items: ['id', 'user_id', 'oracle_id', 'card_id', 'quantity', 'created_at', 'updated_at'],
  trade_requests: [
    'id',
    'requester_id',
    'owner_id',
    'item_id',
    'quantity',
    'status',
    'venue_id',
    'created_at',
    'updated_at',
    'responded_at',
    'completed_at',
  ],
  messages: ['id', 'trade_request_id', 'sender_id', 'content', 'created_at'],
} as const;
async function inventory(db: PrismaClient) {
  const columns = await db.$queryRaw<
    { table_name: string; column_name: string }[]
  >`SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' ORDER BY ordinal_position`;
  for (const [table, expected] of Object.entries(tables)) {
    assert.deepEqual(
      columns.filter((c) => c.table_name === table).map((c) => c.column_name),
      [...expected],
    );
  }
  const constraints = await db.$queryRaw<
    { kind: string; count: number }[]
  >`SELECT c.contype::text AS kind,count(*)::int AS count FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid WHERE t.relnamespace='public'::regnamespace AND t.relname=ANY(${Object.keys(tables)}::text[]) GROUP BY 1 ORDER BY 1`;
  assert.equal(constraints.find((c) => c.kind === 'f')?.count, 13);
  assert.equal(constraints.find((c) => c.kind === 'p')?.count, 9);
  assert.equal(constraints.find((c) => c.kind === 'c')?.count, 10);
  const partial = await db.$queryRaw<
    { name: string }[]
  >`SELECT indexrelid::regclass::text AS name FROM pg_index WHERE indpred IS NOT NULL AND indisunique AND indrelid IN ('wishlist_items'::regclass,'trade_requests'::regclass) ORDER BY 1`;
  for (const name of [
    'wishlist_any_printing',
    'wishlist_specific_printing',
    'trades_one_active_request',
  ])
    assert(partial.some((x) => x.name === name));
  console.log('Columns, constraints and partial unique indexes verified.', constraints);
}
async function counts(db: PrismaClient) {
  return Promise.all([
    db.area.count(),
    db.venue.count(),
    db.user.count(),
    db.cardCatalog.count(),
    db.collection.count(),
    db.item.count(),
    db.wishlistItem.count(),
    db.tradeRequest.count(),
    db.message.count(),
  ]);
}
async function rejected(db: PrismaClient, label: string, code: string, sql: Prisma.Sql) {
  await assert.rejects(
    db.$transaction(async (tx) => {
      await tx.$executeRaw(sql);
      throw new Error('Unexpectedly accepted: ' + label);
    }),
    (e) =>
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2010' &&
      e.meta?.code === code,
  );
  console.log('Rejected:', label);
}
async function main() {
  localDatabaseUrl();
  const db = new PrismaClient();
  const reader = new PrismaClient();
  try {
    await inventory(db);
    await seedFixtures(db);
    const first = await counts(db);
    await seedFixtures(db);
    assert.deepEqual(await counts(db), first);
    await rejected(
      db,
      'quantity zero',
      '23514',
      Prisma.sql`UPDATE items SET quantity=0 WHERE id=${id(41)}::uuid`,
    );
    await rejected(
      db,
      'excess available stock',
      '23514',
      Prisma.sql`UPDATE items SET trade_quantity=quantity+1 WHERE id=${id(41)}::uuid`,
    );
    await rejected(
      db,
      'purchase without currency',
      '23514',
      Prisma.sql`UPDATE items SET purchase_price=1,currency=NULL WHERE id=${id(41)}::uuid`,
    );
    await rejected(
      db,
      'opt-in without area',
      '23514',
      Prisma.sql`UPDATE users SET location_opt_in=true,area_id=NULL WHERE id=${id(12)}::uuid`,
    );
    await rejected(
      db,
      'wrong printing/oracle pair',
      '23503',
      Prisma.sql`UPDATE wishlist_items SET oracle_id=${id(91)}::uuid WHERE id=${id(51)}::uuid`,
    );
    for (const n of [50, 51])
      await rejected(
        db,
        'duplicate wishlist ' + n,
        '23505',
        Prisma.sql`INSERT INTO wishlist_items(user_id,oracle_id,card_id) SELECT user_id,oracle_id,card_id FROM wishlist_items WHERE id=${id(n)}::uuid`,
      );
    await rejected(
      db,
      'duplicate active request',
      '23505',
      Prisma.sql`INSERT INTO trade_requests(requester_id,owner_id,item_id) SELECT requester_id,owner_id,item_id FROM trade_requests WHERE id=${id(60)}::uuid`,
    );
    await rejected(
      db,
      'incorrect owner',
      '23514',
      Prisma.sql`INSERT INTO trade_requests(requester_id,owner_id,item_id) VALUES(${id(10)}::uuid,${id(12)}::uuid,${id(41)}::uuid)`,
    );
    await rejected(
      db,
      'unknown trade',
      '23503',
      Prisma.sql`INSERT INTO messages(trade_request_id,sender_id,content) VALUES(gen_random_uuid(),${id(10)}::uuid,'test')`,
    );
    await rejected(
      db,
      'unrelated sender',
      '23514',
      Prisma.sql`INSERT INTO messages(trade_request_id,sender_id,content) VALUES(${id(60)}::uuid,${id(12)}::uuid,'test')`,
    );
    for (const content of [' \t\n', 'x'.repeat(2001)])
      await rejected(
        db,
        'invalid message body',
        '23514',
        Prisma.sql`INSERT INTO messages(trade_request_id,sender_id,content) VALUES(${id(60)}::uuid,${id(10)}::uuid,${content})`,
      );
    const sent = await db.message.create({
      data: {
        tradeRequestId: id(60),
        senderId: id(10),
        content: 'Database reconnect smoke test.',
      },
    });
    try {
      await db.$disconnect();
      const stored = await reader.message.findUniqueOrThrow({
        where: { id: sent.id },
        include: { sender: true, tradeRequest: true },
      });
      assert.equal(stored.sender.id, id(10));
      assert.equal(stored.tradeRequest.id, id(60));
      assert.equal(stored.content, sent.content);
      assert.equal(stored.createdAt.getTime(), sent.createdAt.getTime());
      console.log(
        'Persisted message read by a new client:',
        stored.id,
        'trade',
        stored.tradeRequest.id,
        'sender',
        stored.sender.id,
      );
    } finally {
      await reader.message.delete({ where: { id: sent.id } });
    }
    console.log('Repeated seed and PostgreSQL reconnect passed. Counts:', first);
  } finally {
    await Promise.all([db.$disconnect(), reader.$disconnect()]);
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
