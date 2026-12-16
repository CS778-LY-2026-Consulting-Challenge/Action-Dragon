import { BadRequestException } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, isUUID } from 'class-validator';
import { Prisma } from '@prisma/client';

export class ActivityDto {
  @IsOptional() @IsString() @MaxLength(1849) tradeIds?: string;
}

export function parseTrades(query?: string) {
  if (query === undefined) return [];
  const ids = query.toLowerCase().split(',');
  if (ids.length > 50 || new Set(ids).size !== ids.length || ids.some((id) => !isUUID(id)))
    throw new BadRequestException('Expected 1–50 distinct trade IDs');
  return ids;
}

export function counts(db: Prisma.TransactionClient, id: string) {
  // One snapshot, independent of the conversation page and of the number of trade lines.
  return db.$queryRaw<
    {
      incomingPendingRequests: number;
      outgoingPendingRequests: number;
      unreadMessages: number;
      unreadTradeEvents: number;
    }[]
  >`
    SELECT
      (SELECT count(*)::int FROM trade_requests WHERE owner_id = ${id}::uuid
        AND status = 'PENDING') AS "incomingPendingRequests",
      (SELECT count(*)::int FROM trade_requests WHERE requester_id = ${id}::uuid
        AND status = 'PENDING') AS "outgoingPendingRequests",
      (SELECT count(*)::int FROM messages m JOIN trade_requests t ON t.id = m.trade_request_id
        WHERE m.read_at IS NULL AND (
          (t.owner_id = ${id}::uuid AND m.sender_id = t.requester_id) OR
          (t.requester_id = ${id}::uuid AND m.sender_id = t.owner_id)
        )) AS "unreadMessages",
      (SELECT count(*)::int FROM notifications WHERE recipient_id = ${id}::uuid
        AND read_at IS NULL AND type <> 'MESSAGE_RECEIVED') AS "unreadTradeEvents"
  `;
}

export async function conversations(db: Prisma.TransactionClient, id: string, ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.$queryRaw<
    {
      tradeRequestId: string;
      unreadCount: number;
      firstUnreadMessageId: string | null;
    }[]
  >`
    SELECT t.id AS "tradeRequestId", count(m.id)::int AS "unreadCount",
      (array_agg(m.id ORDER BY m.created_at, m.id))[1] AS "firstUnreadMessageId"
    FROM trade_requests t
    LEFT JOIN messages m ON m.trade_request_id = t.id AND m.read_at IS NULL
      AND m.sender_id = CASE WHEN t.owner_id = ${id}::uuid THEN t.requester_id ELSE t.owner_id END
    WHERE ${id}::uuid IN (t.owner_id, t.requester_id)
      AND t.id IN (${Prisma.join(ids.map((value) => Prisma.sql`${value}::uuid`))})
    GROUP BY t.id
  `;
  return rows;
}
