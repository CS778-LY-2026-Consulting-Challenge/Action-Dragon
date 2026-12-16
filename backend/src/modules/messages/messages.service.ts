import { notify, otherParty } from '../notifications/events';
import { requireViewer } from '../notifications/viewer';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, TradeStatus } from '@prisma/client';
import { checkSendStatus } from './message-policy';
import { isUUID } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';
import { HistoryDto } from './history.dto';
import { requirePlayerContact } from '../trades/player-safety';

@Injectable()
export class MessagesService {
  constructor(private readonly db: PrismaService) {}
  async send(userId: string, tradeRequestId: string, content: string) {
    return this.db.$transaction(
      async (tx) => {
        // A status update must wait until this message commits. Concurrent readers may share the lock.
        const [trade] = await tx.$queryRaw<
          { status: TradeStatus; requesterId: string; ownerId: string }[]
        >`
        SELECT status::text AS status, requester_id AS "requesterId", owner_id AS "ownerId" FROM trade_requests
        WHERE id = ${tradeRequestId}::uuid
          AND (${userId}::uuid IN (requester_id, owner_id))
        FOR SHARE
      `;
        if (!trade) throw new NotFoundException('Trade request not found');
        checkSendStatus(trade.status);
        await requirePlayerContact(tx, userId, otherParty(trade, userId));
        const message = await tx.message.create({
          data: { tradeRequestId, senderId: userId, content },
          select: {
            id: true,
            tradeRequestId: true,
            senderId: true,
            content: true,
            createdAt: true,
          },
        });
        await notify(tx, trade, message.tradeRequestId, userId, {
          type: 'MESSAGE_RECEIVED',
          messageId: message.id,
        });
        return message;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  read(userId: string, tradeRequestId: string, ids: string[]) {
    const messageIds = [...new Set(ids.map((id) => id.toLowerCase()))].sort();
    if (messageIds.length !== ids.length) throw new BadRequestException('Duplicate message');
    return this.db.$transaction(async (tx) => {
      await requireViewer(tx, userId);
      const trade = await tx.tradeRequest.findFirst({
        where: { id: tradeRequestId, OR: [{ requesterId: userId }, { ownerId: userId }] },
        select: { requesterId: true, ownerId: true },
      });
      if (!trade) throw new NotFoundException('Trade request not found');
      const sender = otherParty(trade, userId);
      // Lock in the same order even for overlapping batches. Validate before writing.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM messages WHERE trade_request_id = ${tradeRequestId}::uuid
          AND sender_id = ${sender}::uuid
          AND id IN (${Prisma.join(messageIds.map((id) => Prisma.sql`${id}::uuid`))})
        ORDER BY id FOR UPDATE
      `;
      if (rows.length !== messageIds.length) throw new NotFoundException('Message not found');
      const updatedCount = await tx.$executeRaw`
        UPDATE messages SET read_at = statement_timestamp()
        WHERE id IN (${Prisma.join(messageIds.map((id) => Prisma.sql`${id}::uuid`))})
          AND trade_request_id = ${tradeRequestId}::uuid AND sender_id = ${sender}::uuid
          AND read_at IS NULL
      `;
      await tx.notification.updateMany({
        where: {
          recipientId: userId,
          tradeRequestId,
          type: 'MESSAGE_RECEIVED',
          messageId: { in: messageIds },
          readAt: null,
        },
        data: { readAt: new Date() },
      });
      return { tradeRequestId, updatedCount };
    });
  }

  async history(
    userId: string,
    tradeRequestId: string,
    { before, limit = 50, includeReadState, unreadOnly }: HistoryDto,
  ) {
    const trade = await this.db.tradeRequest.findFirst({
      where: { id: tradeRequestId, OR: [{ requesterId: userId }, { ownerId: userId }] },
      select: { id: true },
    });
    if (!trade) throw new NotFoundException('Trade request not found');
    let boundary: { createdAt: Date; id: string } | null = null;
    if (before !== undefined) {
      const id = Buffer.from(before, 'base64url').toString('utf8');
      if (!isUUID(id) || Buffer.from(id).toString('base64url') !== before)
        throw new BadRequestException('Invalid history cursor');
      boundary = await this.db.message.findFirst({
        where: { id, tradeRequestId },
        select: { id: true, createdAt: true },
      });
      if (!boundary) throw new BadRequestException('Invalid history cursor');
    }
    const rows = await this.db.message.findMany({
      where: {
        tradeRequestId,
        ...(unreadOnly === 'true' ? { senderId: { not: userId }, readAt: null } : {}),
        ...(boundary
          ? {
              OR: [
                { createdAt: { lt: boundary.createdAt } },
                { createdAt: boundary.createdAt, id: { lt: boundary.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        tradeRequestId: true,
        senderId: true,
        content: true,
        createdAt: true,
        readAt: true,
      },
    });
    const items = rows
      .slice(0, limit)
      .reverse()
      .map(({ readAt, ...item }) =>
        includeReadState === 'true' || unreadOnly === 'true'
          ? { ...item, unread: item.senderId !== userId && readAt === null }
          : item,
      );
    return {
      items,
      nextCursor: rows.length > limit ? Buffer.from(items[0].id).toString('base64url') : null,
    };
  }
}
