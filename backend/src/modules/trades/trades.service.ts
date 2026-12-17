import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { eventFor, notify } from '../notifications/events';
import { Prisma, TradeStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ListTradeRequestsDto } from './dto/list-trade-requests.dto';
import { assertRequestedCard, transferTradeItems } from './transfer-trade-copy';
import { offerReviewKey } from './offer-review';
import { lockPlayerPair, playerSafety, requirePlayerContact } from './player-safety';
import type { ReportReason } from '@prisma/client';

import type { CreateTradeRequestDto, RequestedLotDto } from './dto/create-trade-request.dto';
import type { UpdateTradeRequestDto } from './dto/update-trade-request.dto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const publicUser = { id: true, displayName: true, avatarUrl: true } as const;
const inventorySelect = {
  id: true,
  cardId: true,
  finish: true,
  condition: true,
  language: true,
  archivedAt: true,
  inDeck: true,
  tradeQuantity: true,
  collection: { select: { userId: true, archivedAt: true } },
  tradeLines: { where: { trade: { status: 'ACCEPTED' } }, select: { quantity: true } },
} satisfies Prisma.ItemSelect;

function remaining(item: Prisma.ItemGetPayload<{ select: typeof inventorySelect }>) {
  return item.tradeQuantity - item.tradeLines.reduce((sum, line) => sum + line.quantity, 0);
}

const tradeSelect = {
  id: true,
  requester: { select: publicUser },
  owner: { select: publicUser },
  itemId: true,
  cardName: true,
  quantity: true,
  lines: { orderBy: { position: 'asc' }, include: { item: { select: inventorySelect } } },
  status: true,
  venue: { select: { id: true, name: true, address: true } },
  createdAt: true,
  respondedAt: true,
  completedAt: true,
  requesterCompletedAt: true,
  ownerCompletedAt: true,
  ownerNoShow: true,
  requesterNoShow: true,
  requesterReviewedRevision: true,
  ownerReviewedRevision: true,
} satisfies Prisma.TradeRequestSelect;

type TradeRow = Prisma.TradeRequestGetPayload<{ select: typeof tradeSelect }>;

// Request lines are fixed after creation. Every subsequent printing change
// increments one line, so this sum identifies the exact revision shown.
function printingReview(
  lines: { printingRevision: number }[],
  ownerRevision: number,
  requesterRevision: number,
) {
  const revision = lines.reduce((total, line) => total + line.printingRevision, 0);
  return revision
    ? {
        revision,
        ownerReviewed: ownerRevision === revision,
        requesterReviewed: requesterRevision === revision,
      }
    : null;
}

function tradeView(
  {
    lines,
    requesterCompletedAt,
    ownerCompletedAt,
    ownerNoShow,
    requesterNoShow,
    requesterReviewedRevision,
    ownerReviewedRevision,
    ...trade
  }: TradeRow,
  userId: string,
) {
  const confirmation = userId === trade.owner.id ? ownerCompletedAt : requesterCompletedAt;
  const viewerCompletedAt = confirmation ?? trade.completedAt;
  const beforeReceipt = trade.status === 'ACCEPTED' && !ownerCompletedAt && !requesterCompletedAt;
  return {
    ...trade,
    noShowReportedByYou: userId === trade.owner.id ? requesterNoShow : ownerNoShow,
    printingReview:
      trade.status === 'PENDING'
        ? printingReview(lines, ownerReviewedRevision, requesterReviewedRevision)
        : null,
    items: lines.map((line) => ({
      itemId: line.itemId,
      cardId: line.cardId,
      cardName: line.cardName,
      finish: line.finish,
      condition: line.condition,
      language: line.language,
      quantity: line.quantity,
      setCode: line.setCode,
      setName: line.setName,
      collectorNumber: line.collectorNumber,
      catalogLanguage: line.catalogLanguage,
      printingConfirmed: line.revisedPrintingConfirmed ?? line.printingConfirmed,
      printingChanged: line.printingRevision > 0,
      unitPriceUsd:
        line.revisedPrintingConfirmed === false ? null : (line.unitPriceUsd?.toFixed(2) ?? null),
      priceObservedAt: line.revisedPrintingConfirmed === false ? null : line.priceObservedAt,
    })),
    itemUnavailable:
      trade.status === 'PENDING' &&
      lines.some(
        ({ item, ...line }) =>
          item.inDeck ||
          item.archivedAt !== null ||
          item.collection.archivedAt !== null ||
          item.collection.userId !== trade.owner.id ||
          remaining(item) < line.quantity ||
          item.cardId !== line.cardId ||
          item.finish !== line.finish ||
          item.condition !== line.condition ||
          item.language !== line.language,
      ),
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
    const partner = id === trade.requester.id ? trade.owner.id : trade.requester.id;
    return { ...tradeView(trade, id), safety: await playerSafety(this.db, id, partner) };
  }

  private async partnerId(db: Prisma.TransactionClient, userId: string, tradeId: string) {
    requireAccountId(userId);
    const trade = await db.tradeRequest.findFirst({
      where: { id: tradeId, OR: [{ requesterId: userId }, { ownerId: userId }] },
      select: { requesterId: true, ownerId: true },
    });
    if (!trade) throw new NotFoundException('Trade request not found');
    return trade.ownerId === userId ? trade.requesterId : trade.ownerId;
  }

  async report(userId: string, tradeId: string, reason: ReportReason) {
    const reportedId = await this.partnerId(this.db, userId, tradeId);
    await this.db.tradeReport.createMany({
      data: [{ tradeId, reporterId: userId, reportedId, reason }],
      skipDuplicates: true,
    });
    return { submitted: true };
  }

  async setBlocked(userId: string, tradeId: string, blocked: boolean) {
    return this.db.$transaction(async (tx) => {
      const blockedId = await this.partnerId(tx, userId, tradeId);
      await lockPlayerPair(tx, userId, blockedId);
      const pair = { blockerId: userId, blockedId };
      if (blocked) await tx.playerBlock.createMany({ data: [pair], skipDuplicates: true });
      else await tx.playerBlock.deleteMany({ where: pair });
      return playerSafety(tx, userId, blockedId);
    });
  }

  private async availableItems(
    tx: Prisma.TransactionClient,
    lines: RequestedLotDto[],
    requesterId: string,
    ownerId?: string,
  ) {
    const ids = lines.map((line) => line.itemId);
    // Lock overlapping baskets in a stable order. Read reservations in the next
    // statement so it sees transactions that committed while waiting for a lock.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT i.id FROM items i JOIN collections c ON c.id = i.collection_id
      WHERE i.id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND NOT i.in_deck AND i.archived_at IS NULL AND c.archived_at IS NULL
      ORDER BY i.id FOR NO KEY UPDATE OF i FOR SHARE OF c
    `;
    if (locked.length !== ids.length) {
      if (ownerId) throw new ConflictException('The requested card is no longer available');
      throw new NotFoundException('Item not found');
    }
    const rows = await tx.item.findMany({
      where: { id: { in: ids } },
      select: { ...inventorySelect, card: { select: { name: true } } },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const owner = rows[0].collection.userId;
    if (ownerId && owner !== ownerId) throw new ConflictException('Item owner has changed');
    if (owner === requesterId) throw new BadRequestException('Cannot request your own item');
    const snapshots = lines.map(({ itemId, quantity }, position) => {
      const item = byId.get(itemId)!;
      if (item.collection.userId !== owner)
        throw new BadRequestException('Select cards from one owner');
      const available = remaining(item);
      if (available < quantity)
        throw new ConflictException(
          available > 0 ? 'Not enough copies available to trade' : 'No copies available to trade',
        );
      return {
        itemId,
        quantity,
        position,
        cardId: item.cardId,
        cardName: item.card.name,
        finish: item.finish,
        condition: item.condition,
        language: item.language,
      };
    });
    return { ownerId: owner, snapshots };
  }

  async update(
    userId: string,
    tradeId: string,
    { status, venueId, reviewRevision, noShow }: UpdateTradeRequestDto,
  ) {
    requireAccountId(userId);
    if (
      [status, venueId, reviewRevision, noShow].filter((value) => value !== undefined).length !== 1
    )
      throw new BadRequestException('Send one of status, venueId, reviewRevision or noShow');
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
            ownerRevision: number;
            requesterRevision: number;
            ownerCompletedAt: Date | null;
            requesterCompletedAt: Date | null;
          }[]
        >`
          SELECT requester_id AS "requesterId", owner_id AS "ownerId", item_id AS "itemId",
                 owner_reviewed_revision AS "ownerRevision", requester_reviewed_revision AS "requesterRevision",
                 status, owner_completed_at AS "ownerCompletedAt", requester_completed_at AS "requesterCompletedAt"
          FROM trade_requests WHERE id = ${tradeId}::uuid AND ${id}::uuid IN (requester_id, owner_id)
          FOR NO KEY UPDATE
        `;
        if (!trade) throw new NotFoundException('Trade request not found');
        const now = new Date();
        let data: Prisma.TradeRequestUpdateInput | undefined;
        if (noShow) {
          if (trade.status !== 'ACCEPTED')
            throw new ConflictException('Only accepted trades can be marked as a no-show');
          data = id === trade.ownerId ? { requesterNoShow: true } : { ownerNoShow: true };
        } else if (reviewRevision !== undefined) {
          if (trade.status !== 'PENDING')
            throw new ConflictException('Only pending requests can be reviewed');
          const lines = await tx.tradeLine.findMany({
            where: { tradeId },
            select: { printingRevision: true },
          });
          const review = printingReview(lines, trade.ownerRevision, trade.requesterRevision);
          if (review?.revision !== reviewRevision)
            throw new ConflictException('The printing has changed. Review the latest summary.');
          data =
            id === trade.ownerId
              ? { ownerReviewedRevision: reviewRevision }
              : { requesterReviewedRevision: reviewRevision };
        } else if (venueId !== undefined) {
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
              await transferTradeItems(tx, tradeId, trade);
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
            const lines = await tx.tradeLine.findMany({ where: { tradeId } });
            await this.availableItems(tx, lines, trade.requesterId, id);
            // Re-read after locking every source lot, including edits that committed while waiting.
            const currentLines = await tx.tradeLine.findMany({
              where: { tradeId },
              select: { printingRevision: true },
            });
            const review = printingReview(
              currentLines,
              trade.ownerRevision,
              trade.requesterRevision,
            );
            if (review && !(review.ownerReviewed && review.requesterReviewed))
              throw new ConflictException(
                'Both players must review the updated printing before acceptance',
              );
            await assertRequestedCard(tx, tradeId);
          }
          data = { status, respondedAt: status === 'CANCELLED' ? null : now };
        }
        const args = { where: { id: tradeId }, select: tradeSelect };
        const row = data
          ? await tx.tradeRequest.update({ ...args, data })
          : await tx.tradeRequest.findUniqueOrThrow(args);
        const type = eventFor(trade.status, row.status);
        if (type) await notify(tx, trade, row.id, id, { type });
        return tradeView(row, id);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async create(userId: string, dto: CreateTradeRequestDto) {
    requireAccountId(userId);
    if ((dto.itemId === undefined) === (dto.items === undefined))
      throw new BadRequestException('Send either itemId or items');
    const lines: RequestedLotDto[] = (dto.items ?? [{ itemId: dto.itemId!, quantity: 1 }]).map(
      (line) => ({
        ...line,
        itemId: line.itemId.toLowerCase(),
      }),
    );
    const ids = lines.map((line) => line.itemId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('Duplicate item in request');
    try {
      return await this.db.$transaction(async (tx) => {
        const requester = await this.databaseUser(tx, userId);

        const {
          ownerId,
          snapshots: [first, ...rest],
        } = await this.availableItems(tx, lines, requester.id);
        await requirePlayerContact(tx, requester.id, ownerId);
        const active = await tx.tradeLine.findFirst({
          where: {
            itemId: { in: ids },
            trade: { requesterId: requester.id, status: { in: ['PENDING', 'ACCEPTED'] } },
          },
          select: { itemId: true },
        });
        if (active) throw new ConflictException('An active request already exists');
        const { id: tradeId } = await tx.tradeRequest.create({
          data: {
            requesterId: requester.id,
            ownerId,
            itemId: first.itemId,
            quantity: first.quantity,
          },
          select: { id: true },
        });
        if (rest.length)
          await tx.tradeLine.createMany({
            data: rest.map((line) => ({ ...line, tradeId })),
          });
        const trade = await tx.tradeRequest.findUniqueOrThrow({
          where: { id: tradeId },
          select: tradeSelect,
        });
        const view = tradeView(trade, requester.id);
        for (const [index, card] of view.items.entries()) {
          const key = lines[index].reviewKey;
          if (
            key &&
            key !==
              offerReviewKey(ownerId, { ...card, language: card.language ?? card.catalogLanguage })
          ) {
            throw new ConflictException('This offer changed. Review the latest cards and prices.');
          }
        }
        await notify(tx, { requesterId: requester.id, ownerId }, tradeId, requester.id, {
          type: 'TRADE_REQUESTED',
        });
        return view;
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
