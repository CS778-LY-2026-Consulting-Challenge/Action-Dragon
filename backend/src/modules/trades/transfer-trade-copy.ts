import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { MAX_COPIES } from '@/modules/items/dto/create-item.dto';

type SingleCardTrade = { itemId: string; ownerId: string; requesterId: string };

async function receivingCollection(tx: Prisma.TransactionClient, userId: string) {
  const [active] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM collections WHERE user_id = ${userId}::uuid AND archived_at IS NULL
    ORDER BY created_at, id LIMIT 1 FOR SHARE
  `;
  if (active) return active.id;

  // Archived collection names are still unique for this user.
  const archived = await tx.collection.findMany({ where: { userId }, select: { name: true } });
  const names = new Set(archived.map((collection) => collection.name));
  let name = 'My collection';
  for (let n = 2; names.has(name); n++) name = `My collection (${n})`;
  const created = await tx.collection.create({ data: { userId, name }, select: { id: true } });
  return created.id;
}

// Both callers already hold the source item lock until their transaction commits.
export async function assertRequestedCard(tx: Prisma.TransactionClient, tradeId: string) {
  const matches = await tx.$queryRaw<{ id: string }[]>`
    SELECT t.id FROM trade_requests t JOIN items i ON i.id = t.item_id
    WHERE t.id = ${tradeId}::uuid AND (i.card_id, i.finish, i.condition, i.language)
      IS NOT DISTINCT FROM (t.requested_card_id, t.requested_finish, t.requested_condition, t.requested_language)
  `;
  if (!matches.length)
    throw new ConflictException('The offered card has changed since this request was created');
}

export async function transferTradeCopy(
  tx: Prisma.TransactionClient,
  tradeId: string,
  trade: SingleCardTrade,
) {
  // Reciprocal trades must take inventory locks in the same order. This also
  // serializes the first collection creation for a player receiving two cards.
  await tx.$queryRaw`
    SELECT id FROM users WHERE id IN (${trade.ownerId}::uuid, ${trade.requesterId}::uuid)
    ORDER BY id FOR NO KEY UPDATE
  `;
  const [source] = await tx.$queryRaw<{ quantity: number }[]>`
    SELECT i.quantity FROM items i JOIN collections c ON c.id = i.collection_id
    WHERE i.id = ${trade.itemId}::uuid AND c.user_id = ${trade.ownerId}::uuid
      AND i.archived_at IS NULL AND c.archived_at IS NULL AND i.trade_quantity > 0
    FOR NO KEY UPDATE OF i FOR SHARE OF c
  `;
  if (!source) throw new ConflictException('The offered copy is no longer available');
  await assertRequestedCard(tx, tradeId);
  const collectionId = await receivingCollection(tx, trade.requesterId);
  const credited = await tx.$executeRaw`
    INSERT INTO items (collection_id, card_id, finish, condition, language, printing_confirmed, quantity)
    SELECT ${collectionId}::uuid, card_id, finish, condition, language, printing_confirmed, 1
    FROM items WHERE id = ${trade.itemId}::uuid
    ON CONFLICT (collection_id, card_id, finish, condition, language) WHERE archived_at IS NULL
    DO UPDATE SET quantity = items.quantity + 1,
                  printing_confirmed = items.printing_confirmed OR EXCLUDED.printing_confirmed,
                  updated_at = CURRENT_TIMESTAMP
    WHERE items.quantity < ${MAX_COPIES}
  `;
  if (!credited) throw new ConflictException('The receiving collection is at its copy limit');
  // Keep the historical item for trade details. Only live lots count as owned.
  await tx.item.update({
    where: { id: trade.itemId },
    data:
      source.quantity === 1
        ? { archivedAt: new Date(), tradeQuantity: 0 }
        : { quantity: { decrement: 1 }, tradeQuantity: { decrement: 1 } },
  });
}
