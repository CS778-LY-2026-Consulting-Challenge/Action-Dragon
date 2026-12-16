import { counts, conversations } from './activity';
import { requireViewer } from '../notifications/viewer';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly db: PrismaService) {}

  activity(viewerId: string, ids: string[]) {
    return this.db.$transaction(
      async (tx) => {
        await requireViewer(tx, viewerId);
        const [activity] = await counts(tx, viewerId);
        const openRequests = await tx.tradeRequest.count({
          where: {
            OR: [{ requesterId: viewerId }, { ownerId: viewerId }],
            status: { in: ['PENDING', 'ACCEPTED'] },
          },
        });
        return {
          viewerId,
          ...activity,
          openRequests,
          conversations: await conversations(tx, viewerId, ids),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async summary(userId: string) {
    const active = { archivedAt: null, collection: { userId, archivedAt: null } };
    const [user, totals, recent, openRequests, activity] = await this.db.$transaction(
      [
        this.db.user.findUnique({
          where: { id: userId },
          select: { id: true, displayName: true, avatarUrl: true },
        }),
        this.db.item.aggregate({ where: active, _sum: { quantity: true } }),
        this.db.item.findMany({
          where: active,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 5,
          select: {
            id: true,
            quantity: true,
            createdAt: true,
            card: { select: { name: true, imageUrl: true } },
          },
        }),
        this.db.tradeRequest.count({
          where: {
            OR: [{ requesterId: userId }, { ownerId: userId }],
            status: { in: ['PENDING', 'ACCEPTED'] },
          },
        }),
        counts(this.db, userId),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    if (!user) throw new UnauthorizedException('Account not found');
    return {
      user,
      totalCards: totals._sum.quantity ?? 0,
      recentItems: recent.map(({ card, ...item }) => ({
        ...item,
        cardName: card.name,
        imageUrl: card.imageUrl,
      })),
      openRequests,
      ...activity[0],
    };
  }
}
