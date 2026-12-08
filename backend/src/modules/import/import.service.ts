import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { databaseUserId } from '@/common/database-user';
import { PrismaService } from '@/prisma/prisma.service';
import { MAX_WANTED } from '@/modules/wishlist/dto/create-wishlist-item.dto';
import { CardResolver, type CardMatch } from './card-resolver';
import {
  parseDecklist,
  type DeckSection,
  type ParsedDeckLine,
  type SkippedDeckLine,
} from './decklist-parser';

/** A Commander deck is 100 cards and a constructed deck with sideboard 75 lines at most. */
export const MAX_CARD_LINES = 250;

/** POST /api/import/decklist response, as in docs/api-contract.md. */
export interface ImportResult {
  /** Copies added to the wishlist, across all imported lines. */
  addedCount: number;
  /**
   * The wishlist rows the import created or added to, in order of their first
   * line. A card named on several lines (main deck and sideboard) is one row.
   */
  rows: ImportedRow[];
  /** Lines that were not imported, by 1-based line number, in line order. */
  skipped: SkippedDeckLine[];
}

/** One wishlist row an import created or added to. */
export interface ImportedRow {
  oracleId: string;
  /** The printing, or null for any printing. */
  cardId: string | null;
  /** The catalogue name. */
  name: string;
  /**
   * new: the card was not on the wishlist with this printing rule, so a row
   * was created. merged: it was, and that row's quantity went up.
   */
  status: 'new' | 'merged';
  /** The decklist lines added to this row, in line order. */
  lines: number[];
  /** Copies this import added to the row. */
  added: number;
  /** Copies on the row after the import. */
  quantity: number;
}

/**
 * One line of POST /api/import/decklist/preview. Matched lines have an oracleId
 * (and a cardId for a specific printing) and reason null. Lines that could not
 * be read have quantity and name null; lines that were read but not matched
 * keep the parsed quantity and name. Blank lines, comments and section headers
 * are left out.
 */
export interface PreviewLine {
  line: number;
  quantity: number | null;
  /** The catalogue name when matched, otherwise the name as written. */
  name: string | null;
  section: DeckSection | null;
  oracleId: string | null;
  cardId: string | null;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  imageUrl: string | null;
  reason: string | null;
  /**
   * For an unmatched line, a card name that would match: the closest name to a
   * misspelt one, or the card itself when its set has no such printing.
   * Writing "quantity name" with it imports the line as any printing.
   */
  suggestion: string | null;
}

export interface DecklistPreview {
  lines: PreviewLine[];
}

interface WishlistTotal {
  id: string | null;
  oracleId: string;
  cardId: string | null;
  before: number;
  after: number;
  /** The catalogue name, from the lines added to this row. */
  name: string;
  lines: number[];
}

const rowKey = (oracleId: string, cardId: string | null) => `${oracleId}:${cardId ?? 'any'}`;

/** The rows a line was added to, in order of their first line. */
function summarize(totals: WishlistTotal[]): ImportedRow[] {
  return totals
    .filter((t) => t.lines.length > 0)
    .sort((a, b) => a.lines[0] - b.lines[0])
    .map((t) => ({
      oracleId: t.oracleId,
      cardId: t.cardId,
      name: t.name,
      status: t.id === null ? 'new' : 'merged',
      lines: t.lines,
      added: t.after - t.before,
      quantity: t.after,
    }));
}

@Injectable()
export class ImportService {
  constructor(
    private readonly db: PrismaService,
    private readonly resolver: CardResolver,
  ) {}

  /**
   * Adds every line of a pasted decklist to the signed-in user's wishlist.
   * Lines without a set code become "any printing" rows; lines with one become
   * rows for that printing. The wishlist rules apply as for POST /api/wishlist:
   * a card already on the list (same printing rule) has its quantity raised
   * instead of getting a second row, and no row goes above 99 copies. A line
   * that would break that limit is skipped; the rest are still imported.
   * All writes happen in one transaction.
   */
  async importToWishlist(subject: string, text: string): Promise<ImportResult> {
    const userId = databaseUserId(subject);
    const { parsed, matches } = await this.match(text);
    const skipped = [...parsed.skipped];

    const wanted = parsed.cards.flatMap((card, i) => {
      const match = matches[i];
      if (!match.found) {
        skipped.push({ line: card.line, reason: match.reason });
        return [];
      }
      return [{ ...match, line: card.line, quantity: card.quantity }];
    });

    let addedCount = 0;
    let imported: ImportedRow[] = [];
    if (wanted.length > 0) {
      try {
        ({ addedCount, imported } = await this.db.$transaction(async (tx) => {
          const existing = await tx.wishlistItem.findMany({
            where: { userId, oracleId: { in: [...new Set(wanted.map((w) => w.oracleId))] } },
            orderBy: { createdAt: 'asc' },
            select: { id: true, oracleId: true, cardId: true, quantity: true },
          });

          const totals = new Map<string, WishlistTotal>();
          for (const row of existing) {
            const key = rowKey(row.oracleId, row.cardId);
            if (!totals.has(key)) {
              totals.set(key, {
                ...row,
                before: row.quantity,
                after: row.quantity,
                name: '',
                lines: [],
              });
            }
          }

          let added = 0;
          for (const w of wanted) {
            const key = rowKey(w.oracleId, w.cardId);
            const total = totals.get(key) ?? {
              id: null,
              oracleId: w.oracleId,
              cardId: w.cardId,
              before: 0,
              after: 0,
              name: '',
              lines: [],
            };
            if (total.after + w.quantity > MAX_WANTED) {
              skipped.push({
                line: w.line,
                reason: `Your wishlist can hold at most ${MAX_WANTED} copies of "${w.name}"`,
              });
              continue;
            }
            total.after += w.quantity;
            total.name = w.name;
            total.lines.push(w.line);
            totals.set(key, total);
            added += w.quantity;
          }

          const rows = [...totals.values()];
          const created = rows.filter((r) => r.id === null);
          if (created.length > 0) {
            await tx.wishlistItem.createMany({
              data: created.map((r) => ({
                userId,
                oracleId: r.oracleId,
                cardId: r.cardId,
                quantity: r.after,
              })),
            });
          }
          for (const r of rows) {
            if (r.id !== null && r.after !== r.before) {
              await tx.wishlistItem.update({ where: { id: r.id }, data: { quantity: r.after } });
            }
          }
          return { addedCount: added, imported: summarize(rows) };
        }));
      } catch (e) {
        // The session names a user that is not in the users table.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
          throw new UnauthorizedException('Account not found');
        }
        throw e;
      }
    }

    skipped.sort((a, b) => a.line - b.line);
    return { addedCount, rows: imported, skipped };
  }

  /**
   * POST /api/import/decklist/preview: how each line would be imported, without
   * saving anything. Uses the same parser and matching as the import, so a
   * line matched here is matched the same way when imported. Only the 99-copy
   * wishlist limit is left to the import, because it depends on the wishlist
   * at that moment. Unmatched lines get a suggestion when a card is close.
   */
  async preview(subject: string, text: string): Promise<DecklistPreview> {
    databaseUserId(subject);
    const { parsed, matches } = await this.match(text);

    const unknown = parsed.cards.filter((_, i) => {
      const match = matches[i];
      return !match.found && match.unknownName;
    });
    const suggestions =
      unknown.length > 0
        ? await this.resolver.suggest(unknown.map((card) => card.name))
        : new Map<string, string>();

    const lines: PreviewLine[] = [
      ...parsed.skipped.map((s) => ({ ...EMPTY_LINE, line: s.line, reason: s.reason })),
      ...parsed.cards.map((card, i) => previewLine(card, matches[i], suggestions)),
    ];
    lines.sort((a, b) => a.line - b.line);
    return { lines };
  }

  private async match(text: string) {
    const parsed = parseDecklist(text);
    if (parsed.cards.length > MAX_CARD_LINES) {
      throw new BadRequestException(`A decklist can have at most ${MAX_CARD_LINES} card lines`);
    }
    const matches = await this.resolver.resolve(parsed.cards);
    return { parsed, matches };
  }
}

const EMPTY_LINE: PreviewLine = {
  line: 0,
  quantity: null,
  name: null,
  section: null,
  oracleId: null,
  cardId: null,
  setCode: null,
  setName: null,
  collectorNumber: null,
  imageUrl: null,
  reason: null,
  suggestion: null,
};

function previewLine(
  card: ParsedDeckLine,
  match: CardMatch,
  suggestions: Map<string, string>,
): PreviewLine {
  const read = { line: card.line, quantity: card.quantity, section: card.section };
  if (!match.found) {
    return {
      ...EMPTY_LINE,
      ...read,
      name: card.name,
      reason: match.reason,
      suggestion: match.suggestion ?? suggestions.get(card.name.toLowerCase()) ?? null,
    };
  }
  return {
    ...read,
    name: match.name,
    oracleId: match.oracleId,
    cardId: match.cardId,
    setCode: match.setCode,
    setName: match.setName,
    collectorNumber: match.collectorNumber,
    imageUrl: match.imageUrl,
    reason: null,
    suggestion: null,
  };
}
