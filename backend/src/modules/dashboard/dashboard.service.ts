import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly db: PrismaService) {}

  async summary(userId: string) {
    const active = { archivedAt: null, collection: { userId, archivedAt: null } };
    const [user, totals, recent, openRequests] = await this.db.$transaction(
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
    };
  }
}
