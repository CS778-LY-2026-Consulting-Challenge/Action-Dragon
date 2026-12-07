import type { Page, WishlistItem } from '../types/api';
import { request } from './client';

export type NewWishlistItem =
  { oracleId: string; quantity: number } | { cardId: string; quantity: number };

/** GET /api/wishlist (the signed-in user's own items, newest first). */
export function listWishlist(cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '100' });
  if (cursor) query.set('cursor', cursor);
  return request<Page<WishlistItem>>('/wishlist?' + query.toString(), { signal });
}

/**
 * POST /api/wishlist. Adding the same card and printing choice again adds to
 * the existing quantity (more than 99 in total is refused with 409).
 */
export function addToWishlist(item: NewWishlistItem) {
  return request<WishlistItem>('/wishlist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  });
}

/** DELETE /api/wishlist/:id (204; 404 when it is not the user's or already gone). */
export function removeWishlistItem(id: string) {
  return request<void>('/wishlist/' + encodeURIComponent(id), { method: 'DELETE' });
}

/** The same card and printing choice as an existing row, for re-adding it (Undo). */
export function wishlistInput(item: WishlistItem): NewWishlistItem {
  return item.cardId
    ? { cardId: item.cardId, quantity: item.quantity }
    : { oracleId: item.oracleId, quantity: item.quantity };
}

/**
 * The wishlist row for this card and printing choice (cardId null = any
 * printing), if there is one. Looks through at most five pages.
 */
export async function findWishlistItem(oracleId: string, cardId: string | null) {
  let cursor: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    const result = await listWishlist(cursor);
    const match = result.items.find((item) => item.oracleId === oracleId && item.cardId === cardId);
    if (match) return match;
    if (!result.nextCursor) return null;
    cursor = result.nextCursor;
  }
  return null;
}
