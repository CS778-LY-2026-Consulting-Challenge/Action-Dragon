import { changed } from '../activity/client';
import { request } from './client';
import type { Finish, Condition } from './items';
import type { Page } from '../types/api';

export type Direction = 'incoming' | 'outgoing';

export interface RequestedLot {
  itemId: string;
  quantity: number;
  reviewKey?: string;
}

export interface TradeCard extends RequestedLot {
  cardName: string;
  cardId: string;
  finish: Finish;
  condition: Condition;
  setCode: string | null;
  setName: string | null;
  collectorNumber: string | null;
  catalogLanguage: string | null;
  printingConfirmed: boolean;
  printingChanged: boolean;
  unitPriceUsd: string | null;
  priceObservedAt: string | null;
  language: string | null;
}

export function tradeCardNames(trade: {
  cardName: string;
  quantity?: number;
  items?: TradeCard[];
}) {
  return (
    trade.items?.map((line) => line.cardName + ' ×' + line.quantity).join(', ') ??
    trade.cardName + (trade.quantity ? ' ×' + trade.quantity : '')
  );
}

export interface TradeRequest {
  items?: TradeCard[];
  id: string;
  cardName: string;
  quantity: number;
  requester: { displayName: string };
  owner: { displayName: string };
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'COMPLETED' | 'CANCELLED';
  viewerStatus: TradeRequest['status'];
  awaitingYourReceipt: boolean;
  itemUnavailable?: boolean;
  printingReview?: { revision: number; ownerReviewed: boolean; requesterReviewed: boolean } | null;
  createdAt: string;
}

export interface TradeDetails extends TradeRequest {
  noShowReportedByYou: boolean;
  viewerCompletedAt: string | null;
  canSelectVenue: boolean;
  canCancel: boolean;
  owner: { id: string; displayName: string };
  requester: { id: string; displayName: string };
  venue: { id: string; name: string; address: string } | null;
  respondedAt: string | null;
  completedAt: string | null;
}

export function getTradeRequest(id: string, signal: AbortSignal) {
  return request<TradeDetails>('/trades/requests/' + encodeURIComponent(id), { signal });
}

export function listTradeRequests(
  direction: Direction,
  cursor: string | null,
  signal: AbortSignal,
  status?: TradeRequest['status'],
) {
  const query = new URLSearchParams({ direction });
  if (status) query.set('status', status);
  if (cursor) query.set('cursor', cursor);
  return request<Page<TradeRequest>>('/trades/requests?' + query, { signal });
}

export type Decision = 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'COMPLETED';

export type TradeUpdate =
  { status: Decision } | { venueId: string } | { reviewRevision: number } | { noShow: true };

export function updateTrade(id: string, change: TradeUpdate) {
  return request<TradeDetails>('/trades/requests/' + encodeURIComponent(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  }).then((trade) => {
    changed();
    return trade;
  });
}

export interface PublicVenue {
  id: string;
  name: string;
  areaId: string;
  address: string;
}

export async function listPublicVenues(signal: AbortSignal) {
  const venues: PublicVenue[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '100' });
    if (cursor) query.set('cursor', cursor);
    const page: Page<PublicVenue> = await request('/venues?' + query, { signal });
    venues.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return venues.sort((a, b) => a.name.localeCompare(b.name) || a.address.localeCompare(b.address));
}

export function requestTrade(items: RequestedLot[] | string) {
  return request<TradeDetails>('/trades/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(typeof items === 'string' ? { itemId: items } : { items }),
  }).then((trade) => {
    changed();
    return trade;
  });
}

export interface Match {
  itemId: string;
  cardId: string;
  cardName?: string;
  setCode: string;
  setName: string | null;
  collectorNumber: string;
  finish: Finish;
  condition: Condition;
  language: string | null;
  printingConfirmed: boolean;
  reviewKey: string;
  unitPriceUsd: string | null;
  priceObservedAt: string | null;
  owner: TradeDetails['owner'];
  areaName: string;
  distanceBand: string;
  activeRequestId: string | null;
  tradeQuantity: number;
}

/** Matches for the whole wishlist, or for one wishlist item. */
export function listMatches(
  cursor: string | null,
  signal: AbortSignal,
  wishlistItemId?: string | null,
) {
  const query = new URLSearchParams();
  if (cursor) query.set('cursor', cursor);
  if (wishlistItemId) query.set('wishlistItemId', wishlistItemId);
  const search = query.toString();
  return request<Page<Match>>('/trades/matches' + (search ? '?' + search : ''), { signal });
}

export interface MatchCounts {
  radiusKm: number;
  /** Wishlist item ID → number of matches. Items with none are left out. */
  counts: Record<string, number>;
}

export function countMatches(signal: AbortSignal) {
  return request<MatchCounts>('/trades/matches/counts', { signal });
}
