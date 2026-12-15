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
  priceUsd?: string | null;
  priceUsdFoil?: string | null;
  priceUpdatedAt?: string | null;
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

/**
 * One row from GET /api/items: a card a player owns, with its catalogue entry.
 * GET /api/items 返回的一条记录：玩家持有的一张卡，附带卡牌资料。
 */
export interface CollectionItem {
  id: string;
  collectionId: string;
  cardId: string;

  /** Which version this copy is — not which versions exist. */
  /** 我手上这张是哪种，不是这个印次有哪几种。 */
  finish: 'NONFOIL' | 'FOIL' | 'OTHER' | 'UNKNOWN';

  language: string | null;

  /** UNKNOWN is the "Not sure" the add-card form offers. */
  /** UNKNOWN 就是添加界面上那个 Not sure。 */
  condition: 'NM' | 'LP' | 'MP' | 'HP' | 'DMG' | 'UNKNOWN';

  quantity: number;

  /** How many copies other players may ask for. Defaults to zero. */
  /** 别人可以来要几张。默认 0。 */
  tradeQuantity: number;

  printingConfirmed: boolean;

  /** Cards in a deck never appear in anyone else's search. */
  /** 组进牌组的卡永远不出现在别人的搜索结果里。 */
  inDeck: boolean;

  createdAt: string;
  card: CardPrinting;
}

/**
 * One line of POST /api/import/decklist/preview. Matched lines have an
 * oracleId (and a cardId for a specific printing) and reason null. Lines that
 * could not be read have quantity and name null.
 */
export interface DecklistPreviewLine {
  /** 1-based line number in the pasted text. */
  line: number;
  quantity: number | null;
  /** The catalogue name when matched, otherwise the name as written. */
  name: string | null;
  section: 'main' | 'sideboard' | 'commander' | 'companion' | 'maybeboard' | null;
  oracleId: string | null;
  /** null = any printing. */
  cardId: string | null;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  imageUrl: string | null;
  reason: string | null;
  /**
   * For an unmatched line, a card name that would match: the closest name to a
   * misspelt one, or the card itself when its set has no such printing.
   */
  suggestion: string | null;
}

/**
 * POST /api/import/decklist: copies added to the wishlist, the wishlist rows
 * that were created or added to, and the lines left out.
 */
export interface DecklistImportResult {
  addedCount: number;
  /** In order of each row's first line. */
  rows: ImportedRow[];
  skipped: { line: number; reason: string }[];
}

/** A wishlist row an import created (new) or raised (merged). */
export interface ImportedRow {
  oracleId: string;
  /** null = any printing. */
  cardId: string | null;
  name: string;
  status: 'new' | 'merged';
  /** The decklist lines added to this row. */
  lines: number[];
  /** Copies the import added. */
  added: number;
  /** Copies on the row after the import. */
  quantity: number;
}
