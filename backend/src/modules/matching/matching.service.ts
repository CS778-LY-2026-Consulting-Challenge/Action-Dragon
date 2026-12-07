import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '@/prisma/prisma.service';
import type { MatchQuery } from './matching.controller';

interface Match {
  itemId: string;
  cardId: string;
  cardName: string;
  owner: { id: string; displayName: string; avatarUrl: string | null };
  areaName: string;
  distanceBand: string;
  activeRequestId: string | null;
  tradeQuantity: number;
}

@Injectable()
export class MatchingService {
  constructor(private readonly db: PrismaService) {}

  async list(userId: string, { wishlistItemId, cursor, radiusKm, limit }: MatchQuery) {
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

    // Recheck both consents in the same snapshot as the returned inventory.
    // Spherical distance uses public area centres. Clamp floating-point roundoff before acos.
    const rows = await this.db.$queryRaw<Match[]>`
      WITH candidates AS (
        SELECT i.id AS "itemId", k.id AS "cardId", k.name AS "cardName",
          json_build_object('id', u.id, 'displayName', u.display_name, 'avatarUrl', u.avatar_url) AS owner,
          a.name AS "areaName",
          6371 * acos(least(1, greatest(-1,
            sin(radians(b.latitude))*sin(radians(a.latitude)) +
            cos(radians(b.latitude))*cos(radians(a.latitude))*cos(radians(a.longitude-b.longitude))
          ))) AS km,
          i.trade_quantity - (SELECT count(*)::int FROM trade_requests t
            WHERE t.item_id=i.id AND t.status='ACCEPTED') AS "tradeQuantity"
        FROM users me
        JOIN areas b ON b.id=me.area_id
        JOIN users u ON u.id<>me.id AND u.location_opt_in
        JOIN areas a ON a.id=u.area_id
        JOIN collections c ON c.user_id=u.id AND c.archived_at IS NULL
        JOIN items i ON i.collection_id=c.id AND i.archived_at IS NULL AND i.trade_quantity>0
        JOIN card_catalog k ON k.id=i.card_id
        WHERE me.id=${userId}::uuid AND me.location_opt_in
          AND (${cursor ?? null}::uuid IS NULL OR i.id>${cursor ?? null}::uuid)
          AND EXISTS (
            SELECT 1 FROM wishlist_items w WHERE w.user_id=me.id AND w.oracle_id=k.oracle_id
              AND (w.card_id IS NULL OR w.card_id=k.id)
              AND (${wishlistItemId ?? null}::uuid IS NULL OR w.id=${wishlistItemId ?? null}::uuid)
          )
      )
      SELECT "itemId", "cardId", "cardName", owner, "areaName", "tradeQuantity",
        (SELECT t.id FROM trade_requests t
         WHERE t.requester_id=${userId}::uuid AND t.item_id=candidates."itemId"
           AND t.status IN ('PENDING', 'ACCEPTED')) AS "activeRequestId",
        CASE WHEN km<=5 THEN '0–5 km' WHEN km<=25 THEN '5–25 km'
          ELSE '25–100 km' END AS "distanceBand"
      FROM candidates WHERE km<=${radiusKm} AND "tradeQuantity">0
      ORDER BY "itemId" LIMIT ${limit + 1}
    `;
    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items[limit - 1].itemId : null };
  }
}
