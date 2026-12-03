import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const publicUser = { id: true, displayName: true, avatarUrl: true } as const;

@Injectable()
export class TradesService {
  constructor(private readonly db: PrismaService) {}

  async create(userId: string, itemId: string) {
    if (!uuid.test(userId)) throw new UnauthorizedException('A database account is required');

    try {
      return await this.db.$transaction(async (tx) => {
        const requester = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
        if (!requester) throw new UnauthorizedException('Account not found');

        // Keep inventory and archive edits from changing eligibility before the insert.
        const [item] = await tx.$queryRaw<{ ownerId: string; tradeQuantity: number }[]>`
          SELECT c.user_id AS "ownerId", i.trade_quantity AS "tradeQuantity"
          FROM items i JOIN collections c ON c.id = i.collection_id
          WHERE i.id = ${itemId}::uuid AND i.archived_at IS NULL AND c.archived_at IS NULL
          FOR SHARE OF i, c
        `;
        if (!item) throw new NotFoundException('Item not found');
        if (item.ownerId === requester.id)
          throw new BadRequestException('Cannot request your own item');

        // Each accepted trade commits one copy. Pending requests do not reserve stock.
        const committed = await tx.tradeRequest.count({ where: { itemId, status: 'ACCEPTED' } });
        if (committed >= item.tradeQuantity)
          throw new ConflictException('No copies available to trade');

        const { item: target, ...trade } = await tx.tradeRequest.create({
          data: { requesterId: requester.id, ownerId: item.ownerId, itemId },
          select: {
            id: true,
            requester: { select: publicUser },
            owner: { select: publicUser },
            itemId: true,
            item: { select: { card: { select: { name: true } } } },
            quantity: true,
            status: true,
            venue: { select: { id: true, name: true } },
            createdAt: true,
            respondedAt: true,
            completedAt: true,
          },
        });
        return { ...trade, cardName: target.card.name };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new ConflictException('An active request already exists');
        // An account can be deleted between authentication and the foreign key check.
        if (error.code === 'P2003') throw new UnauthorizedException('Account not found');
      }
      throw error;
    }
  }
}
