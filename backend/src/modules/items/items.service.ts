import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Condition, Finish, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { CreateItemDto, MAX_COPIES } from './dto/create-item.dto';

//TODO (auth): login returns userId "user-a", not a UUID, so it cannot match
const DEMO_USERS_ID = 'ad000001-0000-4000-8000-000000000010';

// Name given to the collection created for a player who has none yet.
const DEFAULT_COLLECTION_NAME = 'My collection';
@Injectable()
export class ItemsService {
  constructor(private readonly db: PrismaService) {}

  async list() {
    const items = await this.db.item.findMany({
      where: {
        archivedAt: null,
        collection: { userId: DEMO_USERS_ID, archivedAt: null },
      },
      include: { card: true },
      orderBy: { createdAt: 'desc' },
    });
    return { items, nextCursor: null };
  }

  // POST /api/items. Adding a printing the player already has increases the quantity on that row instead of creating a second one
  // POST /api/items。重复添加已有的印次，是在原来那行上加数量，不会多出一条
  //  "Already has" means the same card in the same finish, condition and language

  async create(dto: CreateItemDto): Promise<{ item: unknown; created: boolean }> {
    const quantity = dto.quantity;
    const tradeQuantity = dto.tradeQuantity ?? 0;

    // The database has the same rule as a CHECK constraint, but a constraint
    // violation reaches the user as a 500. Answer with a 400 that says why.
    if (tradeQuantity > quantity) {
      throw new BadRequestException(
        `You cannot offer ${tradeQuantity} copies of a card you own ${quantity} of`,
      );
    }

    // item_purchase requires both or neither. Same reason: 400, not 500
    const hasPrice = dto.purchasePrice !== undefined;
    const hasCurrency = dto.currency !== undefined;
    if (hasPrice !== hasCurrency) {
      throw new BadRequestException('Send purchasePrice and currency together, or neither');
    }
    // The column only  accepts ^[A-Z]{3}$, so "nzd" would be rejected by Postgres
    const currency = dto.currency?.toUpperCase();

    //Unset finish/condition/language still have to take part in the duplicate check, so give them their stored values up front.
    const finish = dto.finish ?? Finish.UNKNOWN;
    const condition = dto.condition ?? Condition.UNKNOWN;
    const language = dto.language ?? null;

    const collectionId = await this.resolveCollectionId(dto.collectionId);

    // Reject an unknown card here: the foreign key would otherwise fail inside the transaction and surface as a 500.
    const card = await this.db.cardCatalog.findUnique({
      where: { id: dto.cardId },
      select: { id: true },
    });
    if (!card) throw new NotFoundException('Card not found');

    const attempt = () =>
      this.db.$transaction(async (tx) => {
        const existing = await tx.item.findFirst({
          where: {
            collectionId,
            cardId: dto.cardId,
            finish,
            condition,
            language,
            archivedAt: null,
          },
          select: { id: true, quantity: true, tradeQuantity: true, printingConfirmed: true },
        });

        if (existing) {
          const total = existing.quantity + quantity;
          if (total > MAX_COPIES) {
            throw new BadRequestException(
              `You can hold at most ${MAX_COPIES} copies; this printing is already at ${existing.quantity}`,
            );
          }

          const offered = existing.tradeQuantity + tradeQuantity;
          const item = await tx.item.update({
            where: { id: existing.id },
            data: {
              quantity: total,
              // never let the offer outgrow the stock, whatever the sum says.
              // 管加起来是多少，挂出去的数量都不能超过持有量。
              tradeQuantity: Math.min(offered, total),
              // a later add that confirmed once the printing upgrades the row
              // and  downgrades it unconfirmed.
              printingConfirmed: existing.printingConfirmed || (dto.printingConfirmed ?? false),
            },
            include: { card: true },
          });
          return { item, created: false };
        }

        const item = await tx.item.create({
          data: {
            collectionId,
            cardId: dto.cardId,
            quantity,
            tradeQuantity,
            finish,
            condition,
            language,
            printingConfirmed: dto.printingConfirmed ?? false,
            inDeck: dto.inDeck ?? false,
            purchasePrice: dto.purchasePrice ?? null,
            currency: currency ?? null,
          },
          include: { card: true },
        });
        return { item, created: true };
      });

    try {
      return await attempt();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return await attempt();
      }
      throw e;
    }
  }

  //fall back to the player's oldest live collection, or make one(new)
  private async resolveCollectionId(requested?: string): Promise<string> {
    // 指定了收藏夹 or ‘默认第一个’收藏夹
    if (requested) {
      const owned = await this.db.collection.findFirst({
        where: { id: requested, userId: DEMO_USERS_ID, archivedAt: null },
        select: { id: true },
      });

      // someone else's collection must look missing one; 防止id泄漏 enum 挨个试
      if (!owned) throw new NotFoundException('Collection not found');
      return owned.id;
    }

    const active = await this.db.collection.findFirst({
      where: { userId: DEMO_USERS_ID, archivedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (active) return active.id;

    const created = await this.db.collection.create({
      data: { userId: DEMO_USERS_ID, name: DEFAULT_COLLECTION_NAME },
      select: { id: true },
    });
    return created.id;
  }
}
