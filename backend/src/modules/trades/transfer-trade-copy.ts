import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { MAX_COPIES } from '@/modules/items/dto/create-item.dto';

type Participants = { ownerId: string; requesterId: string };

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

// Both callers already hold all source item locks until their transaction commits.
export async function assertRequestedCard(tx: Prisma.TransactionClient, tradeId: string) {
  const changed = await tx.$queryRaw<{ id: string }[]>`
    SELECT i.id FROM trade_lines t JOIN items i ON i.id = t.item_id
    WHERE t.trade_id = ${tradeId}::uuid AND (i.card_id, i.finish, i.condition, i.language)
      IS DISTINCT FROM (t.card_id, t.finish, t.condition, t.language)
  `;
  if (changed.length)
    throw new ConflictException('The offered card has changed since this request was created');
}

export async function transferTradeItems(
  tx: Prisma.TransactionClient,
  tradeId: string,
  trade: Participants,
) {
  // Reciprocal trades must take inventory locks in the same order. This also
  // serializes the first collection creation for a player receiving two cards.
  await tx.$queryRaw`
    SELECT id FROM users WHERE id IN (${trade.ownerId}::uuid, ${trade.requesterId}::uuid)
    ORDER BY id FOR NO KEY UPDATE
  `;
  const sources = await tx.$queryRaw<
    { id: string; quantity: number; copies: number; available: boolean }[]
  >`
    SELECT i.id, i.quantity, l.quantity AS copies,
      (i.archived_at IS NULL AND c.archived_at IS NULL AND c.user_id = ${trade.ownerId}::uuid
        AND i.trade_quantity >= l.quantity AND i.quantity >= l.quantity) AS available
    FROM trade_lines l JOIN items i ON i.id = l.item_id JOIN collections c ON c.id = i.collection_id
    WHERE l.trade_id = ${tradeId}::uuid ORDER BY i.id FOR NO KEY UPDATE OF i FOR SHARE OF c
  `;
  if (!sources.length || sources.some((source) => !source.available))
    throw new ConflictException('A requested card is no longer available');
  await assertRequestedCard(tx, tradeId);
  const collectionId = await receivingCollection(tx, trade.requesterId);
  for (const source of sources) {
    const credited = await tx.$executeRaw`
    INSERT INTO items (collection_id, card_id, finish, condition, language, printing_confirmed, quantity)
    SELECT ${collectionId}::uuid, card_id, finish, condition, language, printing_confirmed, ${source.copies}::integer
    FROM items WHERE id = ${source.id}::uuid
    ON CONFLICT (collection_id, card_id, finish, condition, language) WHERE archived_at IS NULL
    DO UPDATE SET quantity = items.quantity + EXCLUDED.quantity,
                  printing_confirmed = items.printing_confirmed OR EXCLUDED.printing_confirmed,
                  updated_at = CURRENT_TIMESTAMP
    WHERE items.quantity + EXCLUDED.quantity <= ${MAX_COPIES}
  `;
    if (!credited) throw new ConflictException('The receiving collection is at its copy limit');
    // Keep the historical item for trade details. Only live lots count as owned.
    await tx.item.update({
      where: { id: source.id },
      data:
        source.quantity === source.copies
          ? { archivedAt: new Date(), tradeQuantity: 0 }
          : { quantity: { decrement: source.copies }, tradeQuantity: { decrement: source.copies } },
    });
  }
}
