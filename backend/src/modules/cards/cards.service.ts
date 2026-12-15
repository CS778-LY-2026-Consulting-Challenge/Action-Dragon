import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '@/prisma/prisma.service';
import { SearchCardsDto } from './dto/search-cards.dto';

export const DEFAULT_LIMIT = 50;

/** One printing from card_catalog, as described in docs/api-contract.md. */
export interface CardSearchItem {
  id: string;
  oracleId: string;
  name: string;
  setCode: string;
  collectorNumber: string;
  imageUrl: string | null;
  setName: string | null;
  typeLine: string | null;
  manaCost: string | null;
  oracleText: string | null;
  rarity: string | null;
  finishes: string[];
  releasedAt: Date | null;
}

export interface CardSearchPage {
  items: CardSearchItem[];
  nextCursor: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cursor is the last row's id, base64url-encoded so clients treat it as opaque. */
export function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): string {
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!UUID.test(id)) {
    throw new BadRequestException('Invalid cursor');
  }
  return id;
}

@Injectable()
export class CardsService {
  constructor(private readonly db: PrismaService) {}

  /**
   * Finds printings by name (q) and/or card (oracleId). Every printing is its
   * own row; the search screen groups rows by oracleId to show one result per
   * card, and Card details asks for one oracleId to list its printings.
   */
  async search(query: SearchCardsDto): Promise<CardSearchPage> {
    const limit = query.limit ?? DEFAULT_LIMIT;

    const where: Prisma.CardCatalogWhereInput = {
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
      ...(query.oracleId ? { oracleId: query.oracleId } : {}),
      ...(query.setCode ? { setCode: { equals: query.setCode, mode: 'insensitive' } } : {}),
    };

    // Name search: alphabetical. One card's printings: newest release first,
    // which is the order Card details shows. id last keeps the cursor stable.
    const orderBy: Prisma.CardCatalogOrderByWithRelationInput[] = query.oracleId
      ? [
          { releasedAt: { sort: 'desc', nulls: 'last' } },
          { setCode: 'asc' },
          { collectorNumber: 'asc' },
          { id: 'asc' },
        ]
      : [{ name: 'asc' }, { setCode: 'asc' }, { collectorNumber: 'asc' }, { id: 'asc' }];

    // Plan the query for this search's own text. Prisma reuses one prepared
    // statement, and after five runs PostgreSQL may switch to a generic plan
    // that always uses the trigram index. One- and two-letter searches have no
    // trigrams, so that plan reads the whole index: about 2 s instead of a few
    // ms on the full catalogue. SET LOCAL lasts only for this transaction.
    const [, rows] = await this.db.$transaction([
      this.db.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`,
      this.db.cardCatalog.findMany({
        where,
        orderBy,
        take: limit + 1,
        ...(query.cursor ? { cursor: { id: decodeCursor(query.cursor) }, skip: 1 } : {}),
        select: {
          id: true,
          oracleId: true,
          name: true,
          setCode: true,
          collectorNumber: true,
          imageUrl: true,
          setName: true,
          typeLine: true,
          manaCost: true,
          oracleText: true,
          rarity: true,
          finishes: true,
          releasedAt: true,
        },
      }),
    ]);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;

    return {
      items,
      nextCursor: hasMore ? encodeCursor(items[items.length - 1].id) : null,
    };
  }
}
