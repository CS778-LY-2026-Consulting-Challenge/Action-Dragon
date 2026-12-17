import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';
import { InboxDto } from './inbox.dto';
import { requireViewer } from './viewer';

@Injectable()
export class NotificationsService {
  constructor(private readonly db: PrismaService) {}

  list(viewerId: string, { limit, cursor, unreadOnly }: InboxDto) {
    const only = unreadOnly === 'true';
    const encode = (id: string) => Buffer.from(id + '/' + Number(only)).toString('base64url');
    return this.db.$transaction(
      async (tx) => {
        await requireViewer(tx, viewerId);
        let boundary: { id: string; createdAt: Date } | null = null;
        if (cursor !== undefined) {
          const [id] = Buffer.from(cursor, 'base64url').toString().split('/');
          if (!isUUID(id) || encode(id) !== cursor) throw new BadRequestException('Invalid cursor');
          boundary = await tx.notification.findFirst({
            where: { id, recipientId: viewerId },
            select: { id: true, createdAt: true },
          });
          if (!boundary) throw new BadRequestException('Invalid cursor');
        }
        const unread = { recipientId: viewerId, readAt: null };
        const rows = await tx.notification.findMany({
          where: {
            recipientId: viewerId,
            ...(only ? { readAt: null } : {}),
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
            type: true,
            tradeRequestId: true,
            messageId: true,
            createdAt: true,
            readAt: true,
            actor: { select: { displayName: true } },
            tradeRequest: { select: { cardName: true } },
          },
        });
        return {
          viewerId,
          items: rows.slice(0, limit),
          nextCursor: rows.length > limit ? encode(rows[limit - 1].id) : null,
          unreadTotal: await tx.notification.count({ where: unread }),
          unreadTradeEvents: await tx.notification.count({
            where: { ...unread, type: { not: 'MESSAGE_RECEIVED' } },
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  mark(recipientId: string, id?: string) {
    return this.db.$transaction(async (tx) => {
      await requireViewer(tx, recipientId);
      const result = await tx.notification.updateMany({
        where: { recipientId, ...(id ? { id } : {}), readAt: null },
        data: { readAt: new Date() },
      });
      if (!id) return { updatedCount: result.count };
      const row = await tx.notification.findFirst({
        where: { recipientId, id },
        select: { id: true, readAt: true },
      });
      if (!row) throw new NotFoundException('Notification not found');
      return row;
    });
  }
}
