import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/prisma/prisma.service';
import type { ParsedDeckLine } from './decklist-parser';

/**
 * What one decklist line resolves to: a card, or a reason it could not be
 * matched. cardId null means any printing; then setCode, setName and
 * collectorNumber are null and imageUrl comes from a representative printing
 * (the same one the wishlist shows).
 */
export type CardMatch =
  | {
      found: true;
      oracleId: string;
      cardId: string | null;
      name: string;
      setCode: string | null;
      setName: string | null;
      collectorNumber: string | null;
      imageUrl: string | null;
    }
  | { found: false; reason: string };

interface Printing {
  id: string;
  oracleId: string;
  name: string;
  setCode: string;
  collectorNumber: string;
  setName: string | null;
  imageUrl: string | null;
  layout: string | null;
}

const PRINTING_FIELDS = {
  id: true,
  oracleId: true,
  name: true,
  setCode: true,
  collectorNumber: true,
  setName: true,
  imageUrl: true,
  layout: true,
} as const;

/**
 * Scryfall objects that can share a name with a real card but never go in a
 * deck. They are only used when nothing else has the name.
 */
const NOT_DECK_CARDS = new Set([
  'token',
  'double_faced_token',
  'emblem',
  'art_series',
  'vanguard',
  'scheme',
  'planar',
]);

const FACE_SEPARATOR = ' // ';

/**
 * Matches parsed decklist lines against card_catalog with two queries for the
 * whole list, whatever its length:
 *  1. every printing whose name equals a line's name, ignoring case;
 *  2. for names with no exact match, printings whose front face has that name,
 *     because Arena and most deck sites write only the front face of
 *     adventure, split and double-faced cards ("Bonecrusher Giant" for
 *     "Bonecrusher Giant // Stomp").
 * An exact match always wins, so "Lightning Bolt" is the instant, not the back
 * face of "Emeritus of Conflict // Lightning Bolt".
 *
 * A line without a set code matches any printing (cardId null). A line with a
 * set code, and optionally a collector number, matches that printing; when the
 * set has several printings of the card and no number is given, the lowest
 * collector number is used, as Arena does.
 */
@Injectable()
export class CardResolver {
  constructor(private readonly db: PrismaService) {}

  /** Returns one match per line, in the same order. */
  async resolve(lines: ParsedDeckLine[]): Promise<CardMatch[]> {
    if (lines.length === 0) return [];

    const names = unique(lines.map((l) => l.name));
    const byName = new Map<string, Printing[]>();

    const exact = await this.db.cardCatalog.findMany({
      where: { name: { in: names, mode: 'insensitive' } },
      select: PRINTING_FIELDS,
    });
    for (const printing of exact) push(byName, printing.name.toLowerCase(), printing);

    const missing = names.filter((n) => !byName.has(n.toLowerCase()));
    if (missing.length > 0) {
      const wanted = new Set(missing.map((n) => n.toLowerCase()));
      const faces = await this.db.cardCatalog.findMany({
        where: {
          OR: missing.map((n) => ({
            name: { startsWith: n + FACE_SEPARATOR, mode: 'insensitive' as const },
          })),
        },
        select: PRINTING_FIELDS,
      });
      for (const printing of faces) {
        const front = printing.name.split(FACE_SEPARATOR)[0].toLowerCase();
        if (wanted.has(front)) push(byName, front, printing);
      }
    }

    return lines.map((line) => matchLine(line, byName.get(line.name.toLowerCase()) ?? []));
  }
}

function matchLine(line: ParsedDeckLine, printings: Printing[]): CardMatch {
  if (printings.length === 0) {
    return { found: false, reason: `No card named "${line.name}"` };
  }

  const deckCards = printings.filter((p) => !NOT_DECK_CARDS.has(p.layout ?? ''));
  const pool = deckCards.length > 0 ? deckCards : printings;

  if (line.setCode) {
    const set = line.setCode;
    const number = line.collectorNumber?.toLowerCase() ?? null;
    const inSet = pool
      .filter((p) => p.setCode.toLowerCase() === set)
      .filter((p) => number === null || p.collectorNumber.toLowerCase() === number)
      .sort((a, b) => a.collectorNumber.localeCompare(b.collectorNumber, 'en', { numeric: true }));
    if (inSet.length === 0) {
      const where = set.toUpperCase() + (line.collectorNumber ? ` #${line.collectorNumber}` : '');
      return { found: false, reason: `No printing of "${pool[0].name}" in ${where}` };
    }
    const chosen = inSet[0];
    return {
      found: true,
      oracleId: chosen.oracleId,
      cardId: chosen.id,
      name: chosen.name,
      setCode: chosen.setCode,
      setName: chosen.setName,
      collectorNumber: chosen.collectorNumber,
      imageUrl: chosen.imageUrl,
    };
  }

  const oracleIds = unique(pool.map((p) => p.oracleId));
  if (oracleIds.length > 1) {
    return {
      found: false,
      reason: `Several different cards are named "${pool[0].name}"; add a set code`,
    };
  }
  // The wishlist's representative printing: lowest set code, then collector number.
  const [representative] = [...pool].sort(
    (a, b) =>
      a.setCode.localeCompare(b.setCode, 'en') ||
      a.collectorNumber.localeCompare(b.collectorNumber, 'en'),
  );
  return {
    found: true,
    oracleId: oracleIds[0],
    cardId: null,
    name: representative.name,
    setCode: null,
    setName: null,
    collectorNumber: null,
    imageUrl: representative.imageUrl,
  };
}

function push(map: Map<string, Printing[]>, key: string, printing: Printing) {
  const list = map.get(key);
  if (list) list.push(printing);
  else map.set(key, [printing]);
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}
