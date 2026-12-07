import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/prisma/prisma.service';
import { CreateWishlistItemDto, MAX_WANTED } from './dto/create-wishlist-item.dto';
import { ListWishlistDto } from './dto/list-wishlist.dto';

export const DEFAULT_LIMIT = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A wishlist row as the API returns it. cardId null = any printing.
 * `card` is display data: for a specific printing it is that printing; for
 * any printing it is one representative printing, so setCode and
 * collectorNumber are null.
 */
export interface WishlistItemView {
  id: string;
  oracleId: string;
  cardId: string | null;
  quantity: number;
  createdAt: Date;
  card: {
    name: string;
    imageUrl: string | null;
    setCode: string | null;
    collectorNumber: string | null;
  } | null;
}

export interface WishlistPage {
  items: WishlistItemView[];
  nextCursor: string | null;
}

type WishlistRow = {
  id: string;
  oracleId: string;
  cardId: string | null;
  quantity: number;
  createdAt: Date;
};

export const encodeCursor = (id: string) => Buffer.from(id, 'utf8').toString('base64url');

export function decodeCursor(cursor: string): string {
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!UUID.test(id)) throw new BadRequestException('Invalid cursor');
  return id;
}

@Injectable()
export class WishlistService {
  constructor(private readonly db: PrismaService) {}

  /** GET /api/wishlist: the signed-in user's items, newest first. */
  async list(userId: string, query: ListWishlistDto): Promise<WishlistPage> {
    this.assertDatabaseUser(userId);
    const limit = query.limit ?? DEFAULT_LIMIT;

    const rows = await this.db.wishlistItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: decodeCursor(query.cursor) }, skip: 1 } : {}),
      select: { id: true, oracleId: true, cardId: true, quantity: true, createdAt: true },
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;

    return {
      items: await this.withCards(page),
      nextCursor: hasMore ? encodeCursor(page[page.length - 1].id) : null,
    };
  }

  /**
   * POST /api/wishlist. If the same card with the same printing rule is
   * already on the list, its quantity is increased instead of adding a
   * second row (agreed with Hardian, 2 Dec).
   */
  async add(
    userId: string,
    dto: CreateWishlistItemDto,
  ): Promise<{ item: WishlistItemView; created: boolean }> {
    this.assertDatabaseUser(userId);
    if (dto.oracleId && dto.cardId) {
      throw new BadRequestException(
        'Send either oracleId (any printing) or cardId (specific printing), not both',
      );
    }

    const { oracleId, cardId } = await this.resolveCard(dto);
    const quantity = dto.quantity ?? 1;

    try {
      const result = await this.db.$transaction(async (tx) => {
        const existing = await tx.wishlistItem.findFirst({
          where: { userId, oracleId, cardId },
          select: { id: true, quantity: true },
        });

        if (existing) {
          const total = existing.quantity + quantity;
          if (total > MAX_WANTED) {
            throw new ConflictException(
              `You can want at most ${MAX_WANTED} copies; this card is already at ${existing.quantity}.`,
            );
          }
          const row = await tx.wishlistItem.update({
            where: { id: existing.id },
            data: { quantity: total },
          });
          return { row, created: false };
        }

        const row = await tx.wishlistItem.create({
          data: { userId, oracleId, cardId, quantity },
        });
        return { row, created: true };
      });

      const [item] = await this.withCards([result.row]);
      return { item, created: result.created };
    } catch (e) {
      // The token names a user that is not in the users table.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
        throw new UnauthorizedException('Account not found');
      }
      throw e;
    }
  }

  /** DELETE /api/wishlist/:id. Another user's item looks the same as a missing one (404). */
  async remove(userId: string, id: string): Promise<void> {
    this.assertDatabaseUser(userId);
    const { count } = await this.db.wishlistItem.deleteMany({ where: { id, userId } });
    if (count === 0) {
      throw new NotFoundException('Wishlist item not found');
    }
  }

  /**
   * Until Hardian's real sign-in lands, the demo login issues ids like
   * "user-a" that are not users.id values. Refuse them clearly instead of
   * failing inside the database.
   */
  private assertDatabaseUser(userId: string | undefined): asserts userId is string {
    if (!userId || !UUID.test(userId)) {
      throw new UnauthorizedException('Sign in with a database account to use the wishlist');
    }
  }

  private async resolveCard(
    dto: CreateWishlistItemDto,
  ): Promise<{ oracleId: string; cardId: string | null }> {
    if (dto.cardId) {
      const card = await this.db.cardCatalog.findUnique({
        where: { id: dto.cardId },
        select: { id: true, oracleId: true },
      });
      if (!card) throw new NotFoundException('Card not found');
      return { oracleId: card.oracleId, cardId: card.id };
    }

    const anyPrinting = await this.db.cardCatalog.findFirst({
      where: { oracleId: dto.oracleId },
      select: { id: true },
    });
    if (!anyPrinting) throw new NotFoundException('Card not found');
    return { oracleId: dto.oracleId as string, cardId: null };
  }

  /** Adds name and image: the chosen printing, or a representative one for any printing. */
  private async withCards(rows: WishlistRow[]): Promise<WishlistItemView[]> {
    if (rows.length === 0) return [];

    const cardIds = rows.map((r) => r.cardId).filter((id): id is string => id !== null);
    const anyOracleIds = [...new Set(rows.filter((r) => !r.cardId).map((r) => r.oracleId))];

    const [specific, representative] = await Promise.all([
      cardIds.length
        ? this.db.cardCatalog.findMany({
            where: { id: { in: cardIds } },
            select: { id: true, name: true, imageUrl: true, setCode: true, collectorNumber: true },
          })
        : [],
      anyOracleIds.length
        ? this.db.cardCatalog.findMany({
            where: { oracleId: { in: anyOracleIds } },
            distinct: ['oracleId'],
            orderBy: [{ oracleId: 'asc' }, { setCode: 'asc' }, { collectorNumber: 'asc' }],
            select: { oracleId: true, name: true, imageUrl: true },
          })
        : [],
    ]);

    const byId = new Map(specific.map((c) => [c.id, c]));
    const byOracle = new Map(representative.map((c) => [c.oracleId, c]));

    return rows.map((r) => {
      const printing = r.cardId ? byId.get(r.cardId) : undefined;
      const any = r.cardId ? undefined : byOracle.get(r.oracleId);
      return {
        id: r.id,
        oracleId: r.oracleId,
        cardId: r.cardId,
        quantity: r.quantity,
        createdAt: r.createdAt,
        card: printing
          ? {
              name: printing.name,
              imageUrl: printing.imageUrl,
              setCode: printing.setCode,
              collectorNumber: printing.collectorNumber,
            }
          : any
            ? { name: any.name, imageUrl: any.imageUrl, setCode: null, collectorNumber: null }
            : null,
      };
    });
  }
}
