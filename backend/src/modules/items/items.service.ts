import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Condition, Finish, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { decodeCursor, encodeCursor } from '@/modules/wishlist/wishlist.service';
import { CreateItemDto, MAX_COPIES } from './dto/create-item.dto';
import { DEFAULT_LIMIT, ListItemsDto } from './dto/list-items.dto';
import { UpdateItemDto } from './dto/update-item.dto';

// Name given to the collection created for a player who has none yet.
// 给还没有收藏夹的玩家自动建一个，就叫这个名字。
const DEFAULT_COLLECTION_NAME = 'My collection';

// One row as the API returns it: the item plus its catalogue entry.
// 接口返回的一条记录：物品本身 + 它的卡牌资料。
export type ItemView = Prisma.ItemGetPayload<{ include: { card: true } }>;

export interface ItemPage {
  items: ItemView[];
  nextCursor: string | null;
}

@Injectable()
export class ItemsService {
  constructor(private readonly db: PrismaService) {}

  /**
   * GET /api/items. Newest first, cursor paged. The four optional filters are
   * the chips on the collection screen.
   * GET /api/items。最新的排前面，游标分页。四个可选筛选就是收藏界面上那四个 chip。
   */
  async list(userId: string, query: ListItemsDto): Promise<ItemPage> {
    const limit = query.limit ?? DEFAULT_LIMIT;

    const where: Prisma.ItemWhereInput = {
      archivedAt: null,
      collection: { userId, archivedAt: null },
      ...(query.tradeableOnly ? { tradeQuantity: { gt: 0 } } : {}),
      // Set codes are stored lower case ('tdm', 'bro'); the query accepts either case.
      // 数据库里的系列代码是小写（'tdm'、'bro'），查询时大小写都接受。
      ...(query.setCode ? { card: { setCode: query.setCode.toLowerCase() } } : {}),
      ...(query.finish ? { finish: query.finish } : {}),
      ...(query.condition ? { condition: query.condition } : {}),
    };

    const rows = await this.db.item.findMany({
      where,
      // createdAt alone can repeat; id breaks ties so paging never skips or repeats a row.
      // createdAt 可能重复；加上 id 才能保证翻页不漏行、不重复。
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: decodeCursor(query.cursor) }, skip: 1 } : {}),
      include: { card: true },
    });

    // One extra row was fetched only to learn whether another page exists.
    // 多取的那一行只是用来判断还有没有下一页。
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    return { items, nextCursor: hasMore ? encodeCursor(items[items.length - 1].id) : null };
  }

  /**
   * GET /api/items/:id. Someone else's row and an archived one both look missing,
   * the same rule as PATCH and DELETE.
   * GET /api/items/:id。别人的、已归档的都和「不存在」一样，规则和 PATCH、DELETE 一致。
   */
  async get(userId: string, id: string): Promise<ItemView> {
    const item = await this.db.item.findFirst({
      where: { id, archivedAt: null, collection: { userId, archivedAt: null } },
      include: { card: true },
    });
    if (!item) throw new NotFoundException('Item not found');
    return item;
  }

  // POST /api/items. Adding a printing the player already has increases the quantity on that row instead of creating a second one
  // POST /api/items。重复添加已有的印次，是在原来那行上加数量，不会多出一条
  //  "Already has" means the same card in the same finish, condition and language
  async create(userId: string, dto: CreateItemDto): Promise<{ item: ItemView; created: boolean }> {
    const quantity = dto.quantity;
    const tradeQuantity = dto.tradeQuantity ?? 0;

    // The database has the same rule as a CHECK constraint, but a constraint
    // violation reaches the user as a 500. Answer with a 400 that says why.
    if (tradeQuantity > quantity) {
      throw new BadRequestException(
        `You cannot offer ${tradeQuantity} copies of a card you own ${quantity} of`,
      );
    }

    // items_purchase requires both or neither. Same reason: 400, not 500.
    // != null catches both null and undefined; @IsOptional() lets null through.
    // != null 同时拦住 null 和 undefined；@IsOptional() 会放行 null。
    const hasPrice = dto.purchasePrice != null;
    const hasCurrency = dto.currency != null;
    if (hasPrice !== hasCurrency) {
      throw new BadRequestException('Send purchasePrice and currency together, or neither');
    }
    // The column only accepts ^[A-Z]{3}$, so "nzd" would be rejected by Postgres
    const currency = dto.currency?.toUpperCase();

    // Unset finish/condition/language still have to take part in the duplicate check, so give them their stored values up front.
    const finish = dto.finish ?? Finish.UNKNOWN;
    const condition = dto.condition ?? Condition.UNKNOWN;
    const language = dto.language ?? null;

    const collectionId = await this.resolveCollectionId(userId, dto.collectionId);

    // Reject an unknown card here: the foreign key would otherwise fail inside the transaction and surface as a 500.
    const card = await this.db.cardCatalog.findUnique({
      where: { id: dto.cardId },
      select: { id: true },
    });
    if (!card) throw new NotFoundException('Card not found');

    const attempt = () =>
      this.db.$transaction(async (tx) => {
        // Lock before reading the totals: a trade may be crediting or debiting this lot.
        const [existing] = await tx.$queryRaw<
          Pick<ItemView, 'id' | 'quantity' | 'tradeQuantity' | 'printingConfirmed'>[]
        >`
          SELECT id, quantity, trade_quantity AS "tradeQuantity", printing_confirmed AS "printingConfirmed"
          FROM items
          WHERE collection_id = ${collectionId}::uuid AND card_id = ${dto.cardId}::uuid
            AND finish = ${finish}::"Finish" AND condition = ${condition}::"Condition"
            AND language IS NOT DISTINCT FROM ${language}::varchar AND archived_at IS NULL
          FOR NO KEY UPDATE
        `;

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
              // Never let the offer outgrow the stock, whatever the sum says.
              // 不管加起来是多少，挂出去的数量都不能超过持有量。
              tradeQuantity: Math.min(offered, total),
              // A later add that confirms the printing upgrades the row;
              // an unconfirmed one never downgrades it.
              // 后来一次确认了印次就升级这一行；没确认的不会把已确认的降回去。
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

    // items_one_live_row rejects the insert when another request for the same
    // printing lands between the lookup and the write. Postgres aborts the whole
    // transaction once a statement fails, so the retry runs outside it; the
    // second attempt finds the row and merges into it.
    // 查询和写入之间如果有另一个请求插了同一个印次，唯一索引会拒绝写入。
    // Postgres 一旦有语句失败就作废整个事务，所以重试在事务外面做；第二次一定能查到那一行，走累加。
    try {
      return await attempt();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return await attempt();
      }
      throw e;
    }
  }

  /**
   * PATCH /api/items/:id. Only the fields sent change; null clears language,
   * purchasePrice and currency. Every rule is checked against the values the
   * row will END UP with, not only against what this request sends.
   *
   * PATCH /api/items/:id。只改传过来的字段；language、purchasePrice、currency 传 null 表示清空。
   * 每条规则都用「改完之后」的值检查，不只看这次请求传了什么。
   */
  async update(userId: string, id: string, dto: UpdateItemDto): Promise<ItemView> {
    // An empty body would change nothing but updated_at.
    // 空 body 除了刷新 updated_at 什么都不会改，直接告诉调用方。
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException('Send at least one field to change');
    }

    // Same reason as in create(): an unknown card would surface as a 500.
    // 和 create() 同理：卡不存在的话，外键报错会变成 500。
    if (dto.cardId !== undefined) {
      const card = await this.db.cardCatalog.findUnique({
        where: { id: dto.cardId },
        select: { id: true },
      });
      if (!card) throw new NotFoundException('Card not found');
    }

    try {
      return await this.db.$transaction(async (tx) => {
        const current = await this.lockOwnedItem(tx, userId, id);

        const reserved = await tx.tradeLine.aggregate({
          where: { itemId: id, trade: { status: 'ACCEPTED' } },
          _sum: { quantity: true },
        });
        const committed = reserved._sum.quantity ?? 0;

        // Someone was promised THIS card. It must not quietly become another one.
        // 对方答应换的是「这一张」，不能悄悄变成另一张。
        const changesIdentity =
          (dto.cardId !== undefined && dto.cardId !== current.cardId) ||
          (dto.finish !== undefined && dto.finish !== current.finish) ||
          (dto.condition !== undefined && dto.condition !== current.condition) ||
          (dto.language !== undefined && dto.language !== current.language);
        if (committed > 0 && changesIdentity) {
          throw new ConflictException(
            'This card is promised in an accepted trade. Finish or cancel the trade before changing which card it is',
          );
        }

        const quantity = dto.quantity ?? current.quantity;
        // Lowering only the quantity pulls the offer down with it, as create() does when merging.
        // 只把数量改小时，挂出去的数量跟着降，和 create() 累加时的做法一致。
        const tradeQuantity = dto.tradeQuantity ?? Math.min(current.tradeQuantity, quantity);

        if (tradeQuantity > quantity) {
          throw new BadRequestException(
            `You cannot offer ${tradeQuantity} copies of a card you own ${quantity} of`,
          );
        }
        if (tradeQuantity < committed) {
          throw new ConflictException(
            `${committed} copies are promised in accepted trades, so you cannot offer fewer than that`,
          );
        }

        // undefined = keep, null = clear. Check the pair the row will end up with.
        // undefined = 不变，null = 清空。检查的是改完之后的那一对。
        const purchasePrice =
          dto.purchasePrice !== undefined ? dto.purchasePrice : current.purchasePrice;
        const currency =
          dto.currency !== undefined ? (dto.currency?.toUpperCase() ?? null) : current.currency;
        if ((purchasePrice === null) !== (currency === null)) {
          throw new BadRequestException('Send purchasePrice and currency together, or neither');
        }

        // Prisma skips a field whose value is undefined, so unsent fields stay as they are.
        // Prisma 遇到值是 undefined 的字段会跳过，所以没传的字段保持原样。
        return tx.item.update({
          where: { id },
          data: {
            cardId: dto.cardId,
            quantity,
            tradeQuantity,
            finish: dto.finish,
            condition: dto.condition,
            language: dto.language,
            printingConfirmed: dto.printingConfirmed,
            inDeck: dto.inDeck,
            purchasePrice,
            currency,
          },
          include: { card: true },
        });
      });
    } catch (e) {
      // Editing this row into a printing the player already holds would make two
      // identical live rows; items_one_live_row refuses it. Say so, do not merge.
      // 改成玩家已经有的那个印次，会出现两行一模一样的记录，唯一索引拒绝了。明确告诉用户，不悄悄合并。
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(
          'That printing is already in your collection. Edit that row instead',
        );
      }
      throw e;
    }
  }

  /**
   * DELETE /api/items/:id. Archived, not deleted: trade requests point at items,
   * so the row has to stay. The partial unique index ignores archived rows, so
   * the same card can be added again later.
   * Refused while an accepted trade promises this card. Pending requests are left
   * alone; accepting one later gets "Item not found" from the trades module.
   *
   * DELETE /api/items/:id。归档不是真删：交易请求指向 items，这一行必须留着。
   * partial 唯一索引不管已归档的行，所以之后还能再加同一张卡。
   * 有已接受的交易时拒绝。待处理的请求不动；之后去接受它时，trades 会返回 Item not found。
   */
  async remove(userId: string, id: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await this.lockOwnedItem(tx, userId, id);

      const reserved = await tx.tradeLine.aggregate({
        where: { itemId: id, trade: { status: 'ACCEPTED' } },
        _sum: { quantity: true },
      });
      const committed = reserved._sum.quantity ?? 0;
      if (committed > 0) {
        throw new ConflictException(
          'This card is promised in an accepted trade. Finish or cancel the trade first',
        );
      }

      await tx.item.update({ where: { id }, data: { archivedAt: new Date() } });
    });
  }

  /**
   * Locks the row the same way trades does when accepting (FOR NO KEY UPDATE),
   * so an edit and an acceptance of the same item wait for each other instead
   * of interleaving. Someone else's item and an archived one both look missing.
   *
   * 和 trades 接受交易时用同一种锁（FOR NO KEY UPDATE）锁住这一行：
   * 编辑和接受同一张卡会排队，不会交错。别人的、已归档的，看起来都和「不存在」一样。
   */
  private async lockOwnedItem(tx: Prisma.TransactionClient, userId: string, id: string) {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT i.id FROM items i JOIN collections c ON c.id = i.collection_id
      WHERE i.id = ${id}::uuid AND c.user_id = ${userId}::uuid
        AND i.archived_at IS NULL AND c.archived_at IS NULL
      FOR NO KEY UPDATE OF i`;
    if (!row) throw new NotFoundException('Item not found');

    return tx.item.findUniqueOrThrow({
      where: { id },
      select: {
        cardId: true,
        quantity: true,
        tradeQuantity: true,
        finish: true,
        condition: true,
        language: true,
        purchasePrice: true,
        currency: true,
      },
    });
  }

  // Fall back to the player's oldest live collection, or make one (new).
  // 没指定收藏夹时，用玩家最早的那个未归档收藏夹；一个都没有就建一个。
  private async resolveCollectionId(userId: string, requested?: string): Promise<string> {
    if (requested) {
      const owned = await this.db.collection.findFirst({
        where: { id: requested, userId, archivedAt: null },
        select: { id: true },
      });

      // Someone else's collection must look exactly like a missing one, so ids cannot be probed one by one.
      // 别人的收藏夹必须看起来和「不存在」一样，防止有人挨个试 id。
      if (!owned) throw new NotFoundException('Collection not found');
      return owned.id;
    }

    const active = await this.db.collection.findFirst({
      where: { userId, archivedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (active) return active.id;

    try {
      const created = await this.db.collection.create({
        data: { userId, name: DEFAULT_COLLECTION_NAME },
        select: { id: true },
      });
      return created.id;
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      const winner = await this.db.collection.findFirst({
        where: { userId, archivedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (winner) return winner.id;
      throw new ConflictException('Your default collection is archived');
    }
  }
}
