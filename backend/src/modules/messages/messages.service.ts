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
        const [trade] = await tx.$queryRaw<{ status: TradeStatus; partner: string }[]>`
        SELECT status::text AS status, CASE WHEN requester_id=${userId}::uuid THEN owner_id ELSE requester_id END AS partner FROM trade_requests
        WHERE id = ${tradeRequestId}::uuid
          AND (${userId}::uuid IN (requester_id, owner_id))
        FOR SHARE
      `;
        if (!trade) throw new NotFoundException('Trade request not found');
        checkSendStatus(trade.status);
        await requirePlayerContact(tx, userId, trade.partner);
        return tx.message.create({
          data: { tradeRequestId, senderId: userId, content },
          select: {
            id: true,
            tradeRequestId: true,
            senderId: true,
            content: true,
            createdAt: true,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async history(userId: string, tradeRequestId: string, { before, limit = 50 }: HistoryDto) {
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
      select: { id: true, tradeRequestId: true, senderId: true, content: true, createdAt: true },
    });
    const items = rows.slice(0, limit).reverse();
    return {
      items,
      nextCursor: rows.length > limit ? Buffer.from(items[0].id).toString('base64url') : null,
    };
  }
}
