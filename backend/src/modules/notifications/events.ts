import type { Prisma, TradeStatus } from '@prisma/client';

type Parties = { ownerId: string; requesterId: string };

export function otherParty(trade: Parties, actor: string) {
  if (actor === trade.ownerId) return trade.requesterId;
  if (actor === trade.requesterId) return trade.ownerId;
  throw new Error('Actor must participate in the trade');
}

export function eventFor(before: TradeStatus | null, after: TradeStatus) {
  if (before === after) return null;
  if (before === null && after === 'PENDING') return 'TRADE_REQUESTED';
  if (before === 'PENDING' && after === 'ACCEPTED') return 'TRADE_ACCEPTED';
  if (before === 'PENDING' && after === 'DECLINED') return 'TRADE_DECLINED';
  if ((before === 'PENDING' || before === 'ACCEPTED') && after === 'CANCELLED')
    return 'TRADE_CANCELLED';
  if (before === 'ACCEPTED' && after === 'COMPLETED') return 'TRADE_COMPLETED';
  throw new Error('Unexpected trade transition');
}

type Event =
  | { type: NonNullable<ReturnType<typeof eventFor>>; messageId?: never }
  | { type: 'MESSAGE_RECEIVED'; messageId: string };

export async function notify(
  tx: Prisma.TransactionClient,
  trade: Parties,
  tradeId: string,
  actor: string,
  event: Event,
) {
  const recipient = otherParty(trade, actor);
  const key = event.messageId
    ? 'message/' + event.messageId
    : 'trade/' + tradeId + '/' + event.type;
  // Do not swallow unrelated integrity errors or write outside the business transaction.
  await tx.$executeRaw`
    INSERT INTO notifications (recipient_id, actor_id, trade_request_id, message_id, type, event_key)
    VALUES (${recipient}::uuid, ${actor}::uuid, ${tradeId}::uuid, ${event.messageId ?? null}::uuid,
            ${event.type}::"NotificationType", ${key})
    ON CONFLICT (recipient_id, event_key) DO NOTHING
  `;
}
