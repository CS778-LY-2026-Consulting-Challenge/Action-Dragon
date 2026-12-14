import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, TradeStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ListTradeRequestsDto } from './dto/list-trade-requests.dto';
import { assertRequestedCard, transferTradeCopy } from './transfer-trade-copy';

import type { UpdateTradeRequestDto } from './dto/update-trade-request.dto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const publicUser = { id: true, displayName: true, avatarUrl: true } as const;
const tradeSelect = {
  id: true,
  requester: { select: publicUser },
  owner: { select: publicUser },
  itemId: true,
  requestedCardId: true,
  requestedFinish: true,
  requestedCondition: true,
  requestedLanguage: true,
  item: {
    select: {
      cardId: true,
      finish: true,
      condition: true,
      language: true,
      archivedAt: true,
      tradeQuantity: true,
      collection: { select: { archivedAt: true } },
      _count: { select: { trades: { where: { status: 'ACCEPTED' } } } },
    },
  },
  cardName: true,
  quantity: true,
  status: true,
  venue: { select: { id: true, name: true, address: true } },
  createdAt: true,
  respondedAt: true,
  completedAt: true,
  requesterCompletedAt: true,
  ownerCompletedAt: true,
} satisfies Prisma.TradeRequestSelect;

type TradeRow = Prisma.TradeRequestGetPayload<{ select: typeof tradeSelect }>;

function tradeView(
  {
    item,
    requestedCardId,
    requestedFinish,
    requestedCondition,
    requestedLanguage,
    requesterCompletedAt,
    ownerCompletedAt,
    ...trade
  }: TradeRow,
  userId: string,
) {
  const confirmation = userId === trade.owner.id ? ownerCompletedAt : requesterCompletedAt;
  const viewerCompletedAt = confirmation ?? trade.completedAt;
  const beforeReceipt = trade.status === 'ACCEPTED' && !ownerCompletedAt && !requesterCompletedAt;
  return {
    ...trade,
    itemUnavailable:
      trade.status === 'PENDING' &&
      (item.archivedAt !== null ||
        item.collection.archivedAt !== null ||
        item._count.trades >= item.tradeQuantity ||
        item.cardId !== requestedCardId ||
        item.finish !== requestedFinish ||
        item.condition !== requestedCondition ||
        item.language !== requestedLanguage),
    viewerStatus: viewerCompletedAt ? 'COMPLETED' : trade.status,
    viewerCompletedAt,
    awaitingYourReceipt: trade.status === 'ACCEPTED' && !confirmation && !beforeReceipt,
    canSelectVenue: beforeReceipt,
    canCancel: beforeReceipt || (trade.status === 'PENDING' && userId === trade.requester.id),
  };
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
    return { items: page.map((row) => tradeView(row, id)), nextCursor };
  }

  async detail(userId: string, tradeId: string) {
    requireAccountId(userId);
    const { id } = await this.databaseUser(this.db, userId);
    const trade = await this.db.tradeRequest.findFirst({
      where: { id: tradeId, OR: [{ requesterId: id }, { ownerId: id }] },
      select: tradeSelect,
    });
    if (!trade) throw new NotFoundException('Trade request not found');
    return tradeView(trade, id);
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
    if (!item) {
      if (ownerId) throw new ConflictException('The requested card is no longer available');
      throw new NotFoundException('Item not found');
    }
    if (ownerId && item.ownerId !== ownerId) throw new ConflictException('Item owner has changed');
    if (item.ownerId === requesterId) throw new BadRequestException('Cannot request your own item');

    // Each accepted trade commits one copy. Pending requests do not reserve stock.
    const committed = await tx.tradeRequest.count({ where: { itemId, status: 'ACCEPTED' } });
    if (committed >= item.tradeQuantity)
      throw new ConflictException('No copies available to trade');

    return item;
  }

  async update(userId: string, tradeId: string, { status, venueId }: UpdateTradeRequestDto) {
    requireAccountId(userId);
    if ((status === undefined) === (venueId === undefined))
      throw new BadRequestException('Send either status or venueId');
    return this.db.$transaction(
      async (tx) => {
        const { id } = await this.databaseUser(tx, userId);
        // Serialize both confirmations and cancellation, including concurrent retries.
        const [trade] = await tx.$queryRaw<
          {
            requesterId: string;
            ownerId: string;
            itemId: string;
            status: TradeStatus;
            ownerCompletedAt: Date | null;
            requesterCompletedAt: Date | null;
          }[]
        >`
          SELECT requester_id AS "requesterId", owner_id AS "ownerId", item_id AS "itemId",
                 status, owner_completed_at AS "ownerCompletedAt", requester_completed_at AS "requesterCompletedAt"
          FROM trade_requests WHERE id = ${tradeId}::uuid AND ${id}::uuid IN (requester_id, owner_id)
          FOR NO KEY UPDATE
        `;
        if (!trade) throw new NotFoundException('Trade request not found');
        const now = new Date();
        let data: Prisma.TradeRequestUpdateInput | undefined;
        if (venueId !== undefined) {
          if (trade.status !== 'ACCEPTED' || trade.ownerCompletedAt || trade.requesterCompletedAt)
            throw new ConflictException(
              'Choose a venue after acceptance and before confirming receipt',
            );
          const venues = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM venues WHERE id = ${venueId}::uuid AND is_active FOR SHARE
          `;
          if (!venues.length) throw new NotFoundException('Public venue is unavailable');
          data = { venue: { connect: { id: venueId } } };
        } else if (status === 'COMPLETED') {
          const owner = id === trade.ownerId;
          if (trade.status !== 'ACCEPTED' && trade.status !== 'COMPLETED')
            throw new ConflictException('Only accepted trades can be completed');
          if (
            trade.status === 'ACCEPTED' &&
            !(owner ? trade.ownerCompletedAt : trade.requesterCompletedAt)
          ) {
            data = owner ? { ownerCompletedAt: now } : { requesterCompletedAt: now };
            if (owner ? trade.requesterCompletedAt : trade.ownerCompletedAt) {
              await transferTradeCopy(tx, tradeId, trade);
              data.status = 'COMPLETED';
              data.completedAt = now;
            }
          }
        } else if (status === 'CANCELLED' && trade.status === 'ACCEPTED') {
          if (trade.ownerCompletedAt || trade.requesterCompletedAt)
            throw new ConflictException('Completion confirmation has already started');
          data = { status };
        } else {
          if (trade.status !== 'PENDING')
            throw new ConflictException('Request is no longer pending');
          const actor = status === 'CANCELLED' ? trade.requesterId : trade.ownerId;
          if (id !== actor) throw new ForbiddenException('You cannot perform this action');
          if (status === 'ACCEPTED') {
            await this.availableItem(tx, trade.itemId, trade.requesterId, id);
            await assertRequestedCard(tx, tradeId);
          }
          data = { status, respondedAt: status === 'CANCELLED' ? null : now };
        }
        const args = { where: { id: tradeId }, select: tradeSelect };
        const row = data
          ? await tx.tradeRequest.update({ ...args, data })
          : await tx.tradeRequest.findUniqueOrThrow(args);
        return tradeView(row, id);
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
        return tradeView(trade, requester.id);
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
