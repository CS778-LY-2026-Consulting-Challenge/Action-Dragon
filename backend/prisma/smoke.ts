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
    'google_sub',
    'email_verified_at',
    'age_confirmed_at',
  ],
  email_verifications: [
    'id',
    'email',
    'code_hash',
    'attempts',
    'expires_at',
    'consumed_at',
    'created_at',
    'purpose',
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
    'lang',
    'set_name',
    'rarity',
    'released_at',
    'image_uris',
    'artist',
    'finishes',
    'layout',
    'mana_cost',
    'type_line',
    'oracle_text',
    'prices',
    'price_usd',
    'price_usd_foil',
    'price_updated_at',
    'digital',
    'card_faces',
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
    'in_deck',
    'printing_confirmed',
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
    'requester_completed_at',
    'owner_completed_at',
    'requested_card_id',
    'requested_card_name',
    'requested_finish',
    'requested_condition',
    'requested_language',
    'owner_reviewed_revision',
    'requester_reviewed_revision',
    'owner_no_show',
    'requester_no_show',
  ],
  trade_lines: [
    'trade_id',
    'item_id',
    'position',
    'quantity',
    'card_id',
    'card_name',
    'finish',
    'condition',
    'language',
    'set_code',
    'set_name',
    'collector_number',
    'catalog_language',
    'printing_confirmed',
    'unit_price_usd',
    'price_observed_at',
    'printing_revision',
    'revised_printing_confirmed',
  ],
  messages: ['id', 'trade_request_id', 'sender_id', 'content', 'created_at', 'read_at'],
  notifications: [
    'id',
    'recipient_id',
    'actor_id',
    'trade_request_id',
    'message_id',
    'type',
    'event_key',
    'created_at',
    'read_at',
  ],
  player_blocks: ['blocker_id', 'blocked_id', 'created_at'],
  trade_reports: ['trade_id', 'reporter_id', 'reported_id', 'reason', 'created_at'],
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
  assert.equal(constraints.find((c) => c.kind === 'f')?.count, 24);
  assert.equal(constraints.find((c) => c.kind === 'p')?.count, 14);
  assert.equal(constraints.find((c) => c.kind === 'c')?.count, 15);
  const partial = await db.$queryRaw<
    { name: string }[]
  >`SELECT indexrelid::regclass::text AS name FROM pg_index WHERE indpred IS NOT NULL AND indisunique AND indrelid IN ('wishlist_items'::regclass,'trade_requests'::regclass,'items'::regclass) ORDER BY 1`;
  for (const name of [
    'wishlist_any_printing',
    'wishlist_specific_printing',
    'trades_one_active_request',
    'items_one_live_row',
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
async function rejected(
  db: PrismaClient,
  label: string,
  code: string,
  sql: Prisma.Sql,
  message?: string,
) {
  await assert.rejects(
    db.$transaction(async (tx) => {
      await tx.$executeRaw(sql);
      throw new Error('Unexpectedly accepted: ' + label);
    }),
    (e) =>
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2010' &&
      e.meta?.code === code &&
      (!message || String(e.meta?.message).includes(message)),
  );
  console.log('Rejected:', label);
}

async function verifyTradeRequests(db: PrismaClient, reader: PrismaClient) {
  const requesterId = id(10);
  const ownerId = id(11);
  // Use a separate inventory item so concurrent runs cannot affect each other's requests.
  const item = await db.item.create({
    data: {
      collection: { connect: { id: id(31) } },
      card: {
        create: {
          name: 'Lightning Bolt',
          oracleId: '4457ed35-7c10-48c8-9776-456485fdf070',
          setCode: 'sld',
          collectorNumber: '901',
        },
      },
      quantity: 1,
      tradeQuantity: 1,
    },
  });
  const itemId = item.id;
  const data = { requesterId, ownerId, itemId };
  async function readBothSides() {
    const [sent, received] = await Promise.all([
      db.tradeRequest.findMany({ where: { requesterId, itemId } }),
      reader.tradeRequest.findMany({ where: { ownerId, itemId } }),
    ]);
    assert.deepEqual(sent, received);
    assert.equal(sent.length, 1);
    return sent[0];
  }
  try {
    // Issue the same request on two independent connections to exercise the unique index.
    const attempts = await Promise.allSettled([
      db.tradeRequest.create({ data }),
      reader.tradeRequest.create({ data }),
    ]);
    const failures = attempts.filter((r) => r.status === 'rejected');
    assert.equal(failures.length, 1);
    const error = failures[0].reason;
    assert(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002');
    const trade = await readBothSides();
    assert.equal(trade.status, 'PENDING');
    assert.equal(trade.quantity, 1);
    assert.equal(trade.venueId, null);
    assert.equal(trade.ownerNoShow, false);
    assert.equal(trade.requesterNoShow, false);
    console.log('Concurrent requests produced one pending trade visible to both participants.');

    const tradeId = trade.id;
    await rejected(
      db,
      'request for own item',
      '23514',
      Prisma.sql`INSERT INTO trade_requests(requester_id,owner_id,item_id) VALUES(${ownerId}::uuid,${ownerId}::uuid,${itemId}::uuid)`,
    );
    await rejected(
      db,
      'change the quantity of an existing request',
      '23514',
      Prisma.sql`UPDATE trade_requests SET quantity=2 WHERE id=${tradeId}::uuid`,
    );
    for (const change of [
      Prisma.sql`requester_id=${id(12)}::uuid`,
      Prisma.sql`owner_id=${id(12)}::uuid`,
      Prisma.sql`item_id=${id(41)}::uuid`,
    ]) {
      await rejected(
        db,
        'change trade identity',
        '23514',
        Prisma.sql`UPDATE trade_requests SET ${change} WHERE id=${tradeId}::uuid`,
        'Trade participants and item are immutable',
      );
    }
    await rejected(
      db,
      'accept without response time',
      '23514',
      Prisma.sql`UPDATE trade_requests SET status='ACCEPTED' WHERE id=${tradeId}::uuid`,
    );
    assert.deepEqual(await readBothSides(), trade);
    const respondedAt = new Date(trade.createdAt.getTime() + 1000);
    await db.tradeRequest.update({
      where: { id: tradeId },
      data: { status: 'ACCEPTED', respondedAt },
    });
    await rejected(
      db,
      'duplicate accepted trade',
      '23505',
      Prisma.sql`INSERT INTO trade_requests(requester_id,owner_id,item_id) VALUES(${requesterId}::uuid,${ownerId}::uuid,${itemId}::uuid)`,
    );
    await rejected(
      db,
      'completion before response',
      '23514',
      Prisma.sql`UPDATE trade_requests SET status='COMPLETED', completed_at=responded_at - interval '1 second' WHERE id=${tradeId}::uuid`,
    );
    await db.tradeRequest.update({
      where: { id: tradeId },
      data: { status: 'COMPLETED', completedAt: respondedAt },
    });
    assert.equal((await readBothSides()).status, 'COMPLETED');

    const next = await db.tradeRequest.create({ data });
    await db.tradeRequest.update({
      where: { id: next.id },
      data: { status: 'DECLINED', respondedAt: next.createdAt },
    });
    const retry = await reader.tradeRequest.create({ data });
    assert.notEqual(retry.id, next.id);
    assert.equal(retry.status, 'PENDING');
    console.log('Verified completion, decline and a fresh request after decline.');
  } finally {
    await db.$transaction([
      db.tradeRequest.deleteMany({ where: { itemId } }),
      db.item.delete({ where: { id: itemId } }),
      db.cardCatalog.delete({ where: { id: item.cardId } }),
    ]);
  }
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
    await verifyTradeRequests(db, reader);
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
