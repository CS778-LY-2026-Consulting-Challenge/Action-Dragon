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

// The card_catalog fields the collection screen actually displays.
export interface CollectionItemCard {
  id: string;
  oracleId: string;
  name: string;
  setCode: string;
  setName: string | null;
  collectorNumber: string;
  imageUrl: string | null;
}

//  One row from GET/api/ items: user's card with data
export interface CollectionItem {
  id: string;
  collectionId: string;
  cardId: string;

  // which version this copy is
  finish: 'NONFOIL' | 'FOIL' | 'OTHER' | 'UNKNOWN';
  language: string | null;
  condition: 'NM' | 'LP' | 'MP' | 'HP' | 'DMG' | 'UNKNOWN';
  quantity: number;
  // How many copies other players may ask for. Defaults to zero
  tradeQuantity: number;
  printingConfirmed: boolean;

  // Cards in a deck never appear in anyone's search
  inDeck: boolean;
  createdAt: string;
  card: CollectionItemCard;
}
