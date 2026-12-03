export interface HealthResponse {
  status: 'ok';
  database: 'connected';
}
export interface ApiErrorBody {
  statusCode: number;
  message: string | string[];
}

export interface ApiResponse<T> {
  data: T;
  message: string;
}

/** Cursor page used by every list endpoint (see docs/api-contract.md). */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * One printing from GET /api/cards/search. The display fields after imageUrl
 * come from the Scryfall import and can be null (or missing on an older API).
 */
export interface CardPrinting {
  id: string;
  oracleId: string;
  name: string;
  setCode: string;
  collectorNumber: string;
  imageUrl: string | null;
  setName?: string | null;
  typeLine?: string | null;
  manaCost?: string | null;
  oracleText?: string | null;
  rarity?: string | null;
  finishes?: string[];
  releasedAt?: string | null;
}

/** One row of GET /api/wishlist, or the result of POST /api/wishlist. */
export interface WishlistItem {
  id: string;
  oracleId: string;
  /** null means any printing of the card. */
  cardId: string | null;
  quantity: number;
  createdAt: string;
  card: {
    name: string;
    imageUrl: string | null;
    setCode: string | null;
    collectorNumber: string | null;
  };
}
