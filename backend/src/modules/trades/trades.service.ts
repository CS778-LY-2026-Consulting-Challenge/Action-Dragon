import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ListTradeRequestsDto } from './dto/list-trade-requests.dto';

import type { UpdateTradeRequestDto } from './dto/update-trade-request.dto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const publicUser = { id: true, displayName: true, avatarUrl: true } as const;
const tradeSelect = {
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
} satisfies Prisma.TradeRequestSelect;

type TradeRow = Prisma.TradeRequestGetPayload<{ select: typeof tradeSelect }>;

function tradeView({ item, ...trade }: TradeRow) {
  return { ...trade, cardName: item.card.name };
}

function requireAccountId(userId: string) {
  if (!uuid.test(userId)) throw new UnauthorizedException('A database account is required');
}

function olderThan(cursor: string): Prisma.TradeRequestWhereInput {
  const [timestamp, id, ...extra] = Buffer.from(cursor, 'base64url').toString('utf8').split('/');
  const createdAt = new Date(timestamp);
  if (
    extra.length ||
    !uuid.test(id ?? '') ||
    !Number.isFinite(createdAt.getTime()) ||
    createdAt.toISOString() !== timestamp
  ) {
    throw new BadRequestException('Invalid cursor');
  }
  return { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] };
}

@Injectable()
export class TradesService {
  constructor(private readonly db: PrismaService) {}

  private async databaseUser(db: Prisma.TransactionClient, userId: string) {
    const user = await db.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new UnauthorizedException('Account not found');
    return user;
  }

  async list(userId: string, query: ListTradeRequestsDto) {
    requireAccountId(userId);
    const { id } = await this.databaseUser(this.db, userId);
    let participant: Prisma.TradeRequestWhereInput = { OR: [{ ownerId: id }, { requesterId: id }] };
    if (query.direction === 'incoming') participant = { ownerId: id };
    if (query.direction === 'outgoing') participant = { requesterId: id };

    const limit = query.limit ?? 50;
    const rows = await this.db.tradeRequest.findMany({
      where: {
        ...participant,
        status: query.status,
        AND: query.cursor ? olderThan(query.cursor) : undefined,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: tradeSelect,
    });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const nextCursor =
      rows.length > limit
        ? Buffer.from(last.createdAt.toISOString() + '/' + last.id).toString('base64url')
        : null;
    return { items: page.map(tradeView), nextCursor };
  }

  async detail(userId: string, tradeId: string) {
    requireAccountId(userId);
    const { id } = await this.databaseUser(this.db, userId);
    const trade = await this.db.tradeRequest.findFirst({
      where: { id: tradeId, OR: [{ requesterId: id }, { ownerId: id }] },
      select: tradeSelect,
    });
    if (!trade) throw new NotFoundException('Trade request not found');
    return tradeView(trade);
  }

  private async availableItem(
    tx: Prisma.TransactionClient,
    itemId: string,
    requesterId: string,
    ownerId?: string,
  ) {
    // Serialize competing acceptances before counting committed copies.
    const [item] = await tx.$queryRaw<{ ownerId: string; tradeQuantity: number }[]>`
          SELECT c.user_id AS "ownerId", i.trade_quantity AS "tradeQuantity"
          FROM items i JOIN collections c ON c.id = i.collection_id
          WHERE i.id = ${itemId}::uuid AND i.archived_at IS NULL AND c.archived_at IS NULL
          ${ownerId ? Prisma.sql`FOR NO KEY UPDATE OF i` : Prisma.sql`FOR SHARE OF i`} FOR SHARE OF c
        `;
    if (!item) throw new NotFoundException('Item not found');
    if (ownerId && item.ownerId !== ownerId) throw new ConflictException('Item owner has changed');
    if (item.ownerId === requesterId) throw new BadRequestException('Cannot request your own item');

    // Each accepted trade commits one copy. Pending requests do not reserve stock.
    const committed = await tx.tradeRequest.count({ where: { itemId, status: 'ACCEPTED' } });
    if (committed >= item.tradeQuantity)
      throw new ConflictException('No copies available to trade');

    return item;
  }

  async update(userId: string, tradeId: string, status: UpdateTradeRequestDto['status']) {
    requireAccountId(userId);
    return this.db.$transaction(
      async (tx) => {
        const { id } = await this.databaseUser(tx, userId);
        const trade = await tx.tradeRequest.findFirst({
          where: { id: tradeId, OR: [{ requesterId: id }, { ownerId: id }] },
        });
        if (!trade) throw new NotFoundException('Trade request not found');
        const actor = status === 'CANCELLED' ? trade.requesterId : trade.ownerId;
        if (id !== actor) throw new ForbiddenException('You cannot perform this action');
        if (trade.status !== 'PENDING') throw new ConflictException('Request is no longer pending');
        if (status === 'ACCEPTED')
          await this.availableItem(tx, trade.itemId, trade.requesterId, id);

        // A competing response or cancellation must never overwrite the first decision.
        const { count } = await tx.tradeRequest.updateMany({
          where: { id: tradeId, status: 'PENDING' },
          data: { status, respondedAt: status === 'CANCELLED' ? null : new Date() },
        });
        if (!count) throw new ConflictException('Request is no longer pending');
        return tradeView(
          await tx.tradeRequest.findUniqueOrThrow({
            where: { id: tradeId },
            select: tradeSelect,
          }),
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async create(userId: string, itemId: string) {
    requireAccountId(userId);
    try {
      return await this.db.$transaction(async (tx) => {
        const requester = await this.databaseUser(tx, userId);

        const item = await this.availableItem(tx, itemId, requester.id);
        const trade = await tx.tradeRequest.create({
          data: { requesterId: requester.id, ownerId: item.ownerId, itemId },
          select: tradeSelect,
        });
        return tradeView(trade);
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
