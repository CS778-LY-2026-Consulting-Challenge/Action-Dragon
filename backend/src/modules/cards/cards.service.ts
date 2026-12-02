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
   * Finds printings whose name contains q. Every printing is its own row;
   * the frontend groups rows by oracleId to show one result per card.
   */
  async search(query: SearchCardsDto): Promise<CardSearchPage> {
    const limit = query.limit ?? DEFAULT_LIMIT;

    const where: Prisma.CardCatalogWhereInput = {
      name: { contains: query.q, mode: 'insensitive' },
      ...(query.setCode ? { setCode: { equals: query.setCode, mode: 'insensitive' } } : {}),
    };

    const rows = await this.db.cardCatalog.findMany({
      where,
      // id last, so the order is stable and the cursor always points to one row
      orderBy: [{ name: 'asc' }, { setCode: 'asc' }, { collectorNumber: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: decodeCursor(query.cursor) }, skip: 1 } : {}),
      select: {
        id: true,
        oracleId: true,
        name: true,
        setCode: true,
        collectorNumber: true,
        imageUrl: true,
      },
    });

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;

    return {
      items,
      nextCursor: hasMore ? encodeCursor(items[items.length - 1].id) : null,
    };
  }
}
