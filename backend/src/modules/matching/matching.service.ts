import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma, type Condition, type Finish } from '@prisma/client';
import { isUUID } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';
import type { MatchCountQuery, MatchQuery } from './matching.controller';
import { offerReviewKey } from '../trades/offer-review';

interface Match {
  itemId: string;
  cardId: string;
  cardName: string;
  setCode: string;
  setName: string | null;
  collectorNumber: string;
  finish: Finish;
  condition: Condition;
  language: string | null;
  printingConfirmed: boolean;
  unitPriceUsd: string | null;
  priceObservedAt: Date | null;
  owner: { id: string; displayName: string; avatarUrl: string | null };
  areaName: string;
  distanceBand: string;
  activeRequestId: string | null;
  tradeQuantity: number;
}

/**
 * Other opted-in users' available lots, with their distance from the caller's
 * area. Matches and counts share this so a wishlist badge never disagrees with
 * the list it opens. Rechecks both consents in the same snapshot as the
 * inventory. Spherical distance uses public area centres; roundoff is clamped
 * before acos.
 */
const nearbyLots = (userId: string) => Prisma.sql`
  SELECT i.id AS "itemId", k.id AS "cardId", k.oracle_id AS "oracleId", k.name AS "cardName",
    k.set_code AS "setCode", k.set_name AS "setName", k.collector_number AS "collectorNumber", i.finish, i.condition,
    coalesce(i.language,k.lang) AS language, i.printing_confirmed AS "printingConfirmed",
    CASE WHEN i.printing_confirmed AND (i.language IS NULL OR k.lang IS NULL OR lower(i.language)=lower(k.lang))
      THEN CASE i.finish WHEN 'NONFOIL' THEN k.price_usd WHEN 'FOIL' THEN k.price_usd_foil END
    END::text AS "unitPriceUsd", k.price_updated_at AS "priceObservedAt",
    json_build_object('id', u.id, 'displayName', u.display_name, 'avatarUrl', u.avatar_url) AS owner,
    a.name AS "areaName",
    6371 * acos(least(1, greatest(-1,
      sin(radians(b.latitude))*sin(radians(a.latitude)) +
      cos(radians(b.latitude))*cos(radians(a.latitude))*cos(radians(a.longitude-b.longitude))
    ))) AS km,
    i.trade_quantity - (SELECT coalesce(sum(l.quantity), 0)::int FROM trade_lines l JOIN trade_requests t ON t.id=l.trade_id
      WHERE l.item_id=i.id AND t.status='ACCEPTED') AS "tradeQuantity"
  FROM users me
  JOIN areas b ON b.id=me.area_id
  JOIN users u ON u.id<>me.id AND u.location_opt_in
  JOIN areas a ON a.id=u.area_id
  JOIN collections c ON c.user_id=u.id AND c.archived_at IS NULL
  JOIN items i ON i.collection_id=c.id AND i.archived_at IS NULL AND NOT i.in_deck AND i.trade_quantity>0
  JOIN card_catalog k ON k.id=i.card_id
  WHERE me.id=${userId}::uuid AND me.location_opt_in
    AND NOT EXISTS (SELECT 1 FROM player_blocks pb
      WHERE (pb.blocker_id=me.id AND pb.blocked_id=u.id) OR (pb.blocker_id=u.id AND pb.blocked_id=me.id))
`;

/** Wishlist row w wants the candidate lot: a specific printing compares cardId, any printing oracleId. */
const WANTS = Prisma.sql`
  w.oracle_id=candidates."oracleId" AND (w.card_id IS NULL OR w.card_id=candidates."cardId")
`;

@Injectable()
export class MatchingService {
  constructor(private readonly db: PrismaService) {}

  async list(userId: string, { wishlistItemId, cursor, radiusKm, limit }: MatchQuery) {
    await this.assertCanMatch(userId);
    const rows = await this.db.$queryRaw<Match[]>`
      WITH candidates AS (${nearbyLots(userId)})
      SELECT "itemId", "cardId", "cardName", "setCode", "setName", "collectorNumber", finish, condition, language, "printingConfirmed", owner, "areaName", "tradeQuantity",
        "unitPriceUsd", CASE WHEN "unitPriceUsd" IS NOT NULL THEN "priceObservedAt" END AS "priceObservedAt",
        (SELECT t.id FROM trade_lines l JOIN trade_requests t ON t.id=l.trade_id
         WHERE t.requester_id=${userId}::uuid AND l.item_id=candidates."itemId"
           AND t.status IN ('PENDING', 'ACCEPTED')) AS "activeRequestId",
        CASE WHEN km<0.5 THEN 'under 500 m' WHEN km<=2 THEN '500 m – 2 km'
          WHEN km<=5 THEN '2–5 km' WHEN km<=10 THEN '5–10 km'
          WHEN km<=25 THEN '10–25 km' ELSE 'over 25 km' END AS "distanceBand"
      FROM candidates
      WHERE km<=${radiusKm} AND "tradeQuantity">0
        AND (${cursor ?? null}::uuid IS NULL OR "itemId">${cursor ?? null}::uuid)
        AND EXISTS (
          SELECT 1 FROM wishlist_items w
          WHERE w.user_id=${userId}::uuid AND ${WANTS}
            AND (${wishlistItemId ?? null}::uuid IS NULL OR w.id=${wishlistItemId ?? null}::uuid)
        )
      ORDER BY "itemId" LIMIT ${limit + 1}
    `;
    const items = rows.slice(0, limit).map((row) => ({
      ...row,
      reviewKey: offerReviewKey(row.owner.id, row),
    }));
    return { items, nextCursor: rows.length > limit ? items[limit - 1].itemId : null };
  }

  /**
   * How many matches each of the caller's wishlist items has: the number of
   * rows `list` returns with that wishlistItemId. Items with none are left out.
   */
  async counts(userId: string, { radiusKm }: MatchCountQuery) {
    await this.assertCanMatch(userId);
    const rows = await this.db.$queryRaw<{ wishlistItemId: string; count: number }[]>`
      WITH candidates AS (${nearbyLots(userId)})
      SELECT w.id AS "wishlistItemId", count(*)::int AS count
      FROM wishlist_items w
      JOIN candidates ON ${WANTS}
      WHERE w.user_id=${userId}::uuid AND km<=${radiusKm} AND "tradeQuantity">0
      GROUP BY w.id
    `;
    return {
      radiusKm,
      counts: Object.fromEntries(rows.map((r) => [r.wishlistItemId, r.count])),
    };
  }

  private async assertCanMatch(userId: string) {
    if (!isUUID(userId)) throw new UnauthorizedException();
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { locationOptIn: true, areaId: true },
    });
    if (!user) throw new UnauthorizedException();
    if (!user.locationOptIn || !user.areaId)
      throw new ForbiddenException(
        'Nearby matching requires an area and location sharing consent.',
      );
  }
}
